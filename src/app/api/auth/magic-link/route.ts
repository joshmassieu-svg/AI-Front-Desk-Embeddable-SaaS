import { NextRequest, NextResponse } from 'next/server';
import { firebaseAuth, firebaseDb } from '@/lib/firebase-admin';
import { checkRateLimit, getClientIp } from '@/lib/security';
import {
  MAGIC_LINK_COOLDOWN_MS,
  MAGIC_LINK_TTL_MS,
  generateMagicToken,
  isValidEmail,
  normalizeEmail,
  resolveAppOrigin,
  sanitizeRedirectPath,
  sendMagicLinkEmail,
} from '@/lib/magic-link';

// Per-email send cooldown (in-memory fast guard to prevent double-click / inbox spam)
const lastSentByEmail = new Map<string, number>();

/**
 * POST /api/auth/magic-link
 * Body: { email: string, mode?: 'login' | 'signup', redirect?: string }
 *
 * Generates a single-use, 15-minute magic link token, stores its SHA-256 hash
 * in Firestore, and sends a branded Flowdexx email via Resend.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const ipLimit = checkRateLimit(`magic-link-send:${ip}`, 10);
    if (!ipLimit.allowed) {
      return NextResponse.json(
        {
          error: `Too many requests. Please wait ${ipLimit.retryAfterSec} seconds and try again.`,
        },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const rawEmail = typeof body?.email === 'string' ? body.email : '';
    const mode: 'login' | 'signup' = body?.mode === 'signup' ? 'signup' : 'login';
    const redirect = sanitizeRedirectPath(body?.redirect);

    if (!rawEmail || !isValidEmail(rawEmail)) {
      return NextResponse.json(
        { error: 'Please enter a valid email address.' },
        { status: 400 }
      );
    }

    const email = normalizeEmail(rawEmail);

    // Cooldown check per email
    const now = Date.now();
    const lastSent = lastSentByEmail.get(email);
    if (lastSent && now - lastSent < MAGIC_LINK_COOLDOWN_MS) {
      const waitSec = Math.ceil((MAGIC_LINK_COOLDOWN_MS - (now - lastSent)) / 1000);
      return NextResponse.json(
        {
          error: `We just sent a link to this email. Please wait ${waitSec}s before requesting another.`,
        },
        { status: 429 }
      );
    }

    if (!firebaseAuth || !firebaseDb) {
      console.error('[magic-link] Firebase Admin SDK is not initialized.');
      return NextResponse.json(
        {
          error:
            'Magic link sign-in is not configured on this server yet. Please use Google or Email & Password.',
        },
        { status: 503 }
      );
    }

    const { rawToken, tokenHash } = generateMagicToken();
    const expiresAt = now + MAGIC_LINK_TTL_MS;

    const origin = resolveAppOrigin(req.nextUrl.origin);
    const magicUrl = `${origin}/auth/magic-link?token=${encodeURIComponent(rawToken)}`;

    // Store hashed token first so it is valid the instant the email arrives
    const docRef = firebaseDb.collection('magicLinks').doc(tokenHash);
    await docRef.set({
      email,
      mode,
      redirect: redirect || null,
      createdAt: now,
      expiresAt,
      used: false,
    });

    const emailResult = await sendMagicLinkEmail({
      to: email,
      magicUrl,
      mode,
    });

    if (!emailResult.ok) {
      // Clean up unused token if email delivery failed
      await docRef.delete().catch(() => {});
      return NextResponse.json(
        {
          error:
            emailResult.code === 'MISSING_CONFIG'
              ? 'Magic link email is not configured yet. Please use Google or Email & Password.'
              : emailResult.error || 'Failed to send magic link email.',
        },
        { status: emailResult.code === 'MISSING_CONFIG' ? 503 : 502 }
      );
    }

    lastSentByEmail.set(email, now);
    if (lastSentByEmail.size > 5_000) {
      const oldestKey = lastSentByEmail.keys().next().value;
      if (oldestKey) lastSentByEmail.delete(oldestKey);
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[magic-link] POST error:', err);
    return NextResponse.json(
      { error: 'Something went wrong while sending your magic link. Please try again.' },
      { status: 500 }
    );
  }
}
