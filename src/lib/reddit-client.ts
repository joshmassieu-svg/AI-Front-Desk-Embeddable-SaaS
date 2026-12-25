'use client';

import type { User } from 'firebase/auth';

const CLICK_ID_STORAGE_KEY = 'flowdexx_rdt_cid';
const CLICK_ID_COOKIE_NAME = 'rdt_cid';
const CLICK_ID_TTL_DAYS = 30;

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

function writeCookie(name: string, value: string, days: number) {
  if (typeof document === 'undefined') return;
  const maxAge = days * 24 * 60 * 60;
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; SameSite=Lax${secure}`;
}

/**
 * Capture `?rdt_cid=...` from the URL when a visitor arrives from a Reddit ad
 * and persist it so sign-ups and paid upgrades can be matched back to the ad.
 */
export function captureRedditClickId(): void {
  if (typeof window === 'undefined') return;
  try {
    const params = new URLSearchParams(window.location.search);
    const cid = params.get('rdt_cid')?.trim();
    if (cid) {
      localStorage.setItem(CLICK_ID_STORAGE_KEY, cid);
      writeCookie(CLICK_ID_COOKIE_NAME, cid, CLICK_ID_TTL_DAYS);
    }
  } catch {
    // Ignore storage errors (e.g. strict privacy mode)
  }
}

export function getRedditAttribution(): {
  clickId: string | null;
  uuid: string | null;
  screenWidth?: number;
  screenHeight?: number;
  eventSourceUrl?: string;
} {
  if (typeof window === 'undefined') {
    return { clickId: null, uuid: null };
  }

  let clickId: string | null = null;
  try {
    const urlCid = new URLSearchParams(window.location.search).get('rdt_cid')?.trim();
    clickId =
      urlCid ||
      localStorage.getItem(CLICK_ID_STORAGE_KEY) ||
      readCookie(CLICK_ID_COOKIE_NAME) ||
      null;
  } catch {
    clickId = readCookie(CLICK_ID_COOKIE_NAME);
  }

  const uuid = readCookie('_rdt_uuid');

  return {
    clickId,
    uuid,
    screenWidth: window.screen?.width,
    screenHeight: window.screen?.height,
    eventSourceUrl: window.location.href,
  };
}

/**
 * Fire the browser Reddit Pixel event if loaded.
 */
export function fireRedditPixelEvent(
  eventName: 'SignUp' | 'Purchase' | 'Lead',
  metadata?: {
    conversionId?: string;
    value?: number;
    currency?: string;
    itemCount?: number;
  }
): void {
  if (typeof window === 'undefined') return;
  try {
    const rdt = (window as unknown as { rdt?: (...args: unknown[]) => void }).rdt;
    if (typeof rdt !== 'function') return;

    const cleanMeta: Record<string, unknown> = {};
    if (metadata?.conversionId) cleanMeta.conversionId = metadata.conversionId;
    if (typeof metadata?.value === 'number') cleanMeta.value = metadata.value;
    if (metadata?.currency) cleanMeta.currency = metadata.currency;
    if (typeof metadata?.itemCount === 'number') cleanMeta.itemCount = metadata.itemCount;

    if (Object.keys(cleanMeta).length > 0) {
      rdt('track', eventName, cleanMeta);
    } else {
      rdt('track', eventName);
    }
  } catch {
    // Non-fatal
  }
}

/**
 * Track a new account SignUp with BOTH the browser Reddit Pixel and server-side
 * Conversions API using the exact same `conversionId` so Reddit deduplicates them.
 * Never throws or blocks navigation.
 */
export async function trackRedditSignUp(user: User): Promise<void> {
  const conversionId = `signup_${user.uid}`;

  // 1. Browser Pixel (instant)
  fireRedditPixelEvent('SignUp', { conversionId });

  // 2. Server-side Conversions API (keepalive survives immediate redirect to /onboarding)
  try {
    const idToken = await user.getIdToken();
    const attr = getRedditAttribution();
    await fetch('/api/reddit/conversion', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        idToken,
        event: 'SIGN_UP',
        conversionId,
        clickId: attr.clickId,
        uuid: attr.uuid,
        eventSourceUrl: attr.eventSourceUrl,
        screenWidth: attr.screenWidth,
        screenHeight: attr.screenHeight,
      }),
    });
  } catch (err) {
    console.warn('[reddit] SignUp CAPI call failed (non-fatal):', err);
  }
}
