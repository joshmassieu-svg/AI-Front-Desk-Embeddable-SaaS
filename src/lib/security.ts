import { NextRequest, NextResponse } from 'next/server';
import { db } from './db';
import { userCanAccessWebsite, verifyFirebaseIdToken } from './chatgpt-oauth';
import { WebsiteConfig } from './types';
import { PlanLimits } from './plans';

// ---------------------------------------------------------------------------
// 1. Sliding-Window Rate Limiter (protects chat & lead routes from spam)
// ---------------------------------------------------------------------------
interface RateWindow {
  timestamps: number[];
}

const rateWindows = new Map<string, RateWindow>();
const WINDOW_MS = 60_000; // 1 minute

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  const realIp = req.headers.get('x-real-ip');
  if (realIp) return realIp.trim();
  return 'unknown';
}

export function checkRateLimit(
  bucketKey: string,
  maxPerMinute: number
): { allowed: boolean; remaining: number; retryAfterSec: number } {
  const limit = Math.max(5, Math.min(maxPerMinute || 60, 600));
  const now = Date.now();
  const cutoff = now - WINDOW_MS;

  let entry = rateWindows.get(bucketKey);
  if (!entry) {
    entry = { timestamps: [] };
    rateWindows.set(bucketKey, entry);
  }

  entry.timestamps = entry.timestamps.filter((t) => t > cutoff);

  if (entry.timestamps.length >= limit) {
    const oldest = entry.timestamps[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + WINDOW_MS - now) / 1000));
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  entry.timestamps.push(now);

  // Prevent unbounded growth on long-lived servers
  if (rateWindows.size > 10_000) {
    const firstKey = rateWindows.keys().next().value;
    if (firstKey) rateWindows.delete(firstKey);
  }

  return {
    allowed: true,
    remaining: Math.max(0, limit - entry.timestamps.length),
    retryAfterSec: 0,
  };
}

// ---------------------------------------------------------------------------
// 2. Domain Origin Check (stops unauthorized websites stealing a customer's bot)
// ---------------------------------------------------------------------------
const ALWAYS_ALLOWED_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  'app.flowdexx.com',
  'demo.flowdexx.com',
  'flowdexx.com',
  'www.flowdexx.com',
]);

function extractHostname(urlOrHost: string): string | null {
  const trimmed = urlOrHost.trim().toLowerCase();
  if (!trimmed) return null;
  try {
    const parsed = trimmed.includes('://')
      ? new URL(trimmed)
      : new URL(`https://${trimmed}`);
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

export function isOriginAllowedForWebsite(
  req: NextRequest,
  website: WebsiteConfig,
  reportedUrl?: string
): boolean {
  const allowedList = (website.allowedDomains || [])
    .map((d) => extractHostname(d))
    .filter((d): d is string => !!d);

  // If the customer hasn't configured domain restrictions, allow everywhere
  if (allowedList.length === 0) return true;

  // Include the platform's own deployment host so dashboard previews & iframes always work
  const appUrlHost = process.env.NEXT_PUBLIC_APP_URL
    ? extractHostname(process.env.NEXT_PUBLIC_APP_URL)
    : null;
  const reqHost = extractHostname(req.headers.get('host') || '');

  const checkHost = (candidateUrl: string | null | undefined): boolean | null => {
    if (!candidateUrl) return null;
    const host = extractHostname(candidateUrl);
    if (!host) return null;
    if (ALWAYS_ALLOWED_HOSTS.has(host) || host === appUrlHost || host === reqHost) {
      return true;
    }
    if (host.endsWith('.vercel.app') && appUrlHost && host === appUrlHost) {
      return true;
    }
    // Match exact domain or subdomain (e.g. shop.example.com matches example.com)
    return allowedList.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
  };

  // Prefer the parent page URL reported by the widget iframe if present,
  // otherwise check Origin / Referer headers.
  const reportedCheck = checkHost(reportedUrl);
  if (reportedCheck !== null) return reportedCheck;

  const originCheck = checkHost(req.headers.get('origin'));
  if (originCheck !== null) return originCheck;

  const refererCheck = checkHost(req.headers.get('referer'));
  if (refererCheck !== null) return refererCheck;

  // No browser origin/referer provided (e.g. server-to-server call)
  return true;
}

// ---------------------------------------------------------------------------
// 3. Dashboard & API Ownership Auth
// ---------------------------------------------------------------------------
export interface DashboardAuthResult {
  authorized: true;
  website: WebsiteConfig;
  uid?: string;
  email?: string;
}

export interface DashboardAuthFailure {
  authorized: false;
  response: NextResponse;
}

/**
 * Verifies that the caller is an authenticated owner/member of `websiteId`
 * (via HttpOnly `__session` cookie or `Authorization: Bearer <idToken | apiKey>`).
 */
export async function requireWebsiteAccess(
  req: NextRequest,
  websiteId: string | null | undefined
): Promise<DashboardAuthResult | DashboardAuthFailure> {
  if (!websiteId) {
    return {
      authorized: false,
      response: NextResponse.json({ error: 'websiteId is required.' }, { status: 400 }),
    };
  }

  // Check credentials FIRST before touching Firestore (prevents ID probing & saves DB reads)
  const authHeader = req.headers.get('authorization')?.trim() || '';
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  const apiKeyHeader = req.headers.get('x-api-key')?.trim() || '';
  const candidateKey = bearerToken.startsWith('pk_live_') ? bearerToken : apiKeyHeader;
  const idToken =
    (bearerToken && !bearerToken.startsWith('pk_live_') ? bearerToken : '') ||
    req.cookies.get('__session')?.value ||
    '';

  if (!candidateKey && !idToken) {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: 'Authentication required. Please sign in.' },
        { status: 401 }
      ),
    };
  }

  const website = await db.getWebsiteAsync(websiteId);
  if (!website) {
    return {
      authorized: false,
      response: NextResponse.json({ error: 'Website not found.' }, { status: 404 }),
    };
  }

  // 1. Check API key header (supports programmatic integrations)
  if (candidateKey && website.apiKey && candidateKey === website.apiKey) {
    return { authorized: true, website };
  }

  if (!idToken) {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: 'Invalid API key or missing session.' },
        { status: 401 }
      ),
    };
  }

  // 2. Verify Firebase ID token from Authorization header OR HttpOnly __session cookie
  const verifiedUser = await verifyFirebaseIdToken(idToken);
  if (!verifiedUser) {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: 'Session expired or invalid. Please sign in again.' },
        { status: 401 }
      ),
    };
  }

  const allowed = await userCanAccessWebsite(verifiedUser.uid, verifiedUser.email, website);
  if (!allowed) {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: 'You do not have permission to access this website.' },
        { status: 403 }
      ),
    };
  }

  return {
    authorized: true,
    website,
    uid: verifiedUser.uid,
    email: verifiedUser.email,
  };
}

// ---------------------------------------------------------------------------
// 4. Safe Public Widget Config (strips ALL private keys & internal secrets!)
// ---------------------------------------------------------------------------
export interface PublicWidgetConfig {
  id: string;
  name: string;
  domain: string;
  theme: WebsiteConfig['theme'];
  primaryColor: string;
  textColor: string;
  backgroundColor: string;
  position: WebsiteConfig['position'];
  welcomeMessage: string;
  botName: string;
  botAvatar: string;
  launcherIcon: WebsiteConfig['launcherIcon'];
  launcherStyle?: WebsiteConfig['launcherStyle'];
  launcherText?: string;
  launcherPlaceholder?: string;
  launcherPlaceholders?: string[];
  placeholderEffect?: WebsiteConfig['placeholderEffect'];
  placeholderSpeed?: number;
  launcherAnimation?: WebsiteConfig['launcherAnimation'];
  launcherTheme?: WebsiteConfig['launcherTheme'];
  enableParticleTrail?: boolean;
  enableLoadingWaves?: boolean;
  borderRadius: number;
  fontFamily: string;
  customCss?: string;
  onlineStatus: WebsiteConfig['onlineStatus'];
  offlineMessage?: string;
  leadFormEnabled: boolean;
  leadFormTitle: string;
  leadFields: WebsiteConfig['leadFields'];
  suggestedQuestions: string[];
  handoffEnabled: boolean;
  hideBranding: boolean;
}

export function sanitizePublicWebsiteConfig(
  website: WebsiteConfig,
  planLimits: PlanLimits
): PublicWidgetConfig {
  return {
    id: website.id,
    name: website.name,
    domain: website.domain,
    theme: website.theme,
    primaryColor: website.primaryColor,
    textColor: website.textColor,
    backgroundColor: website.backgroundColor,
    position: website.position,
    welcomeMessage: website.welcomeMessage,
    botName: website.botName,
    botAvatar: website.botAvatar,
    launcherIcon: website.launcherIcon,
    launcherStyle: website.launcherStyle,
    launcherText: website.launcherText,
    launcherPlaceholder: website.launcherPlaceholder,
    launcherPlaceholders: website.launcherPlaceholders,
    placeholderEffect: website.placeholderEffect,
    placeholderSpeed: website.placeholderSpeed,
    launcherAnimation: website.launcherAnimation,
    launcherTheme: website.launcherTheme,
    enableParticleTrail: website.enableParticleTrail,
    enableLoadingWaves: website.enableLoadingWaves,
    borderRadius: website.borderRadius,
    fontFamily: website.fontFamily,
    customCss: website.customCss,
    onlineStatus: website.onlineStatus,
    offlineMessage: website.offlineMessage,
    leadFormEnabled: website.leadFormEnabled,
    leadFormTitle: website.leadFormTitle,
    leadFields: website.leadFields,
    suggestedQuestions: website.suggestedQuestions || [],
    handoffEnabled: website.handoffEnabled,
    hideBranding: planLimits.removeBranding,
  };
}

/**
 * Safely escape CSV cells to prevent Excel/Sheets formula injection (=, +, -, @).
 */
export function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}
