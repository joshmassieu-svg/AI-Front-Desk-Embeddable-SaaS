import crypto from 'crypto';

/**
 * Reddit Conversions API v3 helper (server-side only).
 *
 * Sends conversion events directly from your server to Reddit Ads
 * (`POST https://ads-api.reddit.com/api/v3/pixels/{pixel_id}/conversion_events`).
 *
 * It NEVER throws: if the token is missing or Reddit is unreachable, it only
 * logs a warning so sign-up and Stripe billing flows are never interrupted.
 *
 * Required env var: REDDIT_CONVERSIONS_API_TOKEN
 * Optional env vars:
 *   REDDIT_PIXEL_ID     (defaults to 'a2_jj29lia5773v')
 *   REDDIT_CAPI_TEST_ID (if set, events appear in Reddit Events Manager > Test Events)
 */

const DEFAULT_PIXEL_ID = 'a2_jj29lia5773v';
const REDDIT_CAPI_BASE = 'https://ads-api.reddit.com/api/v3/pixels';

export type RedditTrackingType =
  | 'PAGE_VISIT'
  | 'VIEW_CONTENT'
  | 'SEARCH'
  | 'ADD_TO_CART'
  | 'ADD_TO_WISHLIST'
  | 'PURCHASE'
  | 'LEAD'
  | 'SIGN_UP'
  | 'CUSTOM';

export interface RedditConversionInput {
  trackingType: RedditTrackingType;
  customEventName?: string;
  /** Unique ID shared with the browser Reddit Pixel so Reddit deduplicates the pair. */
  conversionId?: string;
  /** Unix epoch time in ms (defaults to Date.now()). */
  eventAtMs?: number;
  eventSourceUrl?: string;
  /** Reddit click ID captured from `?rdt_cid=...` URL parameter. */
  clickId?: string | null;
  user?: {
    /** Raw email address — will be canonicalized & SHA-256 hashed per Reddit rules. */
    email?: string | null;
    /** Your internal user ID (e.g. Firebase UID) — will be SHA-256 hashed. */
    externalId?: string | null;
    /** Raw client IP address. */
    ipAddress?: string | null;
    /** Raw browser User-Agent header. */
    userAgent?: string | null;
    /** Value of the first-party `_rdt_uuid` cookie set by Reddit Pixel. */
    uuid?: string | null;
    screenWidth?: number;
    screenHeight?: number;
  };
  metadata?: {
    value?: number;
    currency?: string;
    itemCount?: number;
    orderId?: string;
  };
}

function getToken(): string | null {
  const t = process.env.REDDIT_CONVERSIONS_API_TOKEN;
  return t && t.trim() ? t.trim() : null;
}

function getPixelId(): string {
  const p = process.env.REDDIT_PIXEL_ID;
  return p && p.trim() ? p.trim() : DEFAULT_PIXEL_ID;
}

function getTestId(): string | null {
  const t = process.env.REDDIT_CAPI_TEST_ID;
  return t && t.trim() ? t.trim() : null;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

/**
 * Canonicalize an email per Reddit's official specification before SHA-256 hashing:
 * 1. Trim and lowercase.
 * 2. Strip `+alias` and all `.` characters from the local part (before `@`).
 * 3. SHA-256 hash as a 64-character lowercase hex string.
 */
export function hashRedditEmail(rawEmail: string): string | undefined {
  const trimmed = rawEmail.trim().toLowerCase();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0 || atIndex === trimmed.length - 1) return undefined;

  let local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);

  const plusIndex = local.indexOf('+');
  if (plusIndex !== -1) {
    local = local.slice(0, plusIndex);
  }
  local = local.replace(/\./g, '');

  if (!local) return undefined;
  return sha256Hex(`${local}@${domain}`);
}

export function hashRedditExternalId(rawId: string): string | undefined {
  const trimmed = rawId.trim();
  if (!trimmed) return undefined;
  return sha256Hex(trimmed);
}

/**
 * Send a single conversion event to Reddit Conversions API v3.
 * Returns true if Reddit accepted the event (2xx), false otherwise.
 */
export async function sendRedditConversionEvent(input: RedditConversionInput): Promise<boolean> {
  const token = getToken();
  if (!token) {
    console.warn('[reddit-capi] REDDIT_CONVERSIONS_API_TOKEN not set — skipping CAPI event');
    return false;
  }

  const pixelId = getPixelId();
  const url = `${REDDIT_CAPI_BASE}/${encodeURIComponent(pixelId)}/conversion_events`;

  // Build user match keys object
  const user: Record<string, unknown> = {};
  if (input.user?.email) {
    const hashed = hashRedditEmail(input.user.email);
    if (hashed) user.email = hashed;
  }
  if (input.user?.externalId) {
    const hashed = hashRedditExternalId(input.user.externalId);
    if (hashed) user.external_id = hashed;
  }
  if (input.user?.ipAddress) {
    user.ip_address = input.user.ipAddress.trim();
  }
  if (input.user?.userAgent) {
    user.user_agent = input.user.userAgent.trim();
  }
  if (input.user?.uuid) {
    user.uuid = input.user.uuid.trim();
  }
  if (input.user?.screenWidth && input.user?.screenHeight) {
    user.screen_dimensions = {
      width: Math.round(input.user.screenWidth),
      height: Math.round(input.user.screenHeight),
    };
  }

  // Build metadata object
  const metadata: Record<string, unknown> = {};
  if (input.conversionId) {
    metadata.conversion_id = input.conversionId;
  }
  if (typeof input.metadata?.value === 'number' && Number.isFinite(input.metadata.value)) {
    metadata.value = Number(input.metadata.value.toFixed(2));
  }
  if (input.metadata?.currency) {
    metadata.currency = input.metadata.currency.trim().toUpperCase();
  }
  if (typeof input.metadata?.itemCount === 'number' && input.metadata.itemCount > 0) {
    metadata.item_count = Math.round(input.metadata.itemCount);
  }
  if (input.metadata?.orderId) {
    metadata.order_id = input.metadata.orderId;
  }

  // Build event type object
  const typeObj: Record<string, string> = {
    tracking_type: input.trackingType,
  };
  if (input.trackingType === 'CUSTOM' && input.customEventName) {
    typeObj.custom_event_name = input.customEventName;
  }

  const event: Record<string, unknown> = {
    event_at: input.eventAtMs ?? Date.now(),
    action_source: 'WEBSITE',
    type: typeObj,
  };

  if (input.clickId && input.clickId.trim()) {
    event.click_id = input.clickId.trim();
  }
  if (input.eventSourceUrl && input.eventSourceUrl.trim()) {
    event.event_source_url = input.eventSourceUrl.trim();
  }
  if (Object.keys(user).length > 0) {
    event.user = user;
  }
  if (Object.keys(metadata).length > 0) {
    event.metadata = metadata;
  }

  const dataPayload: Record<string, unknown> = {
    events: [event],
  };
  const testId = getTestId();
  if (testId) {
    dataPayload.test_id = testId;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ data: dataPayload }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const bodyText = await res.text().catch(() => '');
      console.warn(
        `[reddit-capi] ${input.trackingType} rejected (${res.status}): ${bodyText.slice(0, 300)}`
      );
      return false;
    }

    console.log(
      `[reddit-capi] Sent ${input.trackingType} event (conversionId=${input.conversionId || 'none'})`
    );
    return true;
  } catch (err) {
    console.warn(`[reddit-capi] Failed to send ${input.trackingType} event:`, err);
    return false;
  } finally {
    clearTimeout(timeout);
  }
}
