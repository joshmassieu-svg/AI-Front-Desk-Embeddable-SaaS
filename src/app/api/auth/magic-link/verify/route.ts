import { NextRequest, NextResponse } from 'next/server';
import { firebaseAuth, firebaseDb } from '@/lib/firebase-admin';
import { checkRateLimit, getClientIp } from '@/lib/security';
import {
  MAX_OTP_ATTEMPTS,
  cleanOtpInput,
  hashMagicOtp,
  hashMagicToken,
  isValidEmail,
  normalizeEmail,
  safeHashEqual,
  sanitizeRedirectPath,
} from '@/lib/magic-link';

interface MagicLinkDoc {
  email: string;
  mode?: 'login' | 'signup';
  redirect?: string | null;
  otpHash?: string;
  otpAttempts?: number;
  createdAt: number;
  expiresAt: number;
  used: boolean;
  usedAt?: number;
  usedVia?: 'link' | 'otp';
}

/**
 * POST /api/auth/magic-link/verify
 * Accepts EITHER:
 *   1. { token: string }                — from clicking the Magic Link in email
 *   2. { email: string, code: string }  — from entering the 6-digit OTP code
 *
 * Atomically consumes the paired record (using one immediately invalidates the other),
 * looks up or creates the user in Firebase Auth (keeping any existing password or
 * Google login intact), and returns a Firebase Custom Token.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const ipLimit = checkRateLimit(`magic-link-verify:${ip}`, 20);
    if (!ipLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many verification attempts. Please wait a minute and try again.' },
        { status: 429 }
      );
    }

    if (!firebaseAuth || !firebaseDb) {
      return NextResponse.json(
        { error: 'Authentication service is unavailable right now.' },
        { status: 503 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const rawToken = typeof body?.token === 'string' ? body.token.trim() : '';
    const rawEmail = typeof body?.email === 'string' ? body.email : '';
    const cleanedCode = cleanOtpInput(body?.code);

    const now = Date.now();
    let verifiedEmail = '';
    let verifiedRedirect: string | undefined;

    if (rawToken) {
      // ── Path A: Verify Magic Link token ────────────────────────────────
      if (rawToken.length < 20 || rawToken.length > 256) {
        return NextResponse.json(
          { error: 'This magic link is invalid. Please request a new one.' },
          { status: 400 }
        );
      }

      const tokenHash = hashMagicToken(rawToken);
      const docRef = firebaseDb.collection('magicLinks').doc(tokenHash);

      const consumeResult = await firebaseDb.runTransaction(async (tx) => {
        const snap = await tx.get(docRef);
        if (!snap.exists) {
          return { ok: false as const, reason: 'invalid' as const };
        }

        const data = snap.data() as MagicLinkDoc;
        if (data.used) {
          return { ok: false as const, reason: 'used' as const };
        }
        if (!data.expiresAt || now > data.expiresAt) {
          return { ok: false as const, reason: 'expired' as const };
        }

        tx.update(docRef, {
          used: true,
          usedAt: now,
          usedVia: 'link',
        });

        return {
          ok: true as const,
          email: data.email,
          redirect: sanitizeRedirectPath(data.redirect || undefined),
        };
      });

      if (!consumeResult.ok) {
        const message =
          consumeResult.reason === 'used'
            ? 'This magic link has already been used. Please request a fresh one.'
            : consumeResult.reason === 'expired'
            ? 'This magic link has expired (links last 15 minutes). Please request a new one.'
            : 'This magic link is invalid or no longer exists. Please request a new one.';

        return NextResponse.json(
          { error: message, reason: consumeResult.reason },
          { status: 400 }
        );
      }

      verifiedEmail = consumeResult.email;
      verifiedRedirect = consumeResult.redirect;
    } else if (rawEmail && cleanedCode) {
      // ── Path B: Verify 6-digit OTP code ────────────────────────────────
      if (!isValidEmail(rawEmail)) {
        return NextResponse.json(
          { error: 'Please enter a valid email address.' },
          { status: 400 }
        );
      }

      if (cleanedCode.length !== 6) {
        return NextResponse.json(
          { error: 'Please enter the full 6-digit code from your email.' },
          { status: 400 }
        );
      }

      const email = normalizeEmail(rawEmail);
      const emailLimit = checkRateLimit(`magic-otp-email:${email}`, 10);
      if (!emailLimit.allowed) {
        return NextResponse.json(
          { error: 'Too many code attempts. Please wait a minute or request a new code.' },
          { status: 429 }
        );
      }

      // Find the newest active (unused) magic link document for this email
      const snap = await firebaseDb
        .collection('magicLinks')
        .where('email', '==', email)
        .get();

      const activeDocs = snap.docs
        .map((d) => ({ ref: d.ref, data: d.data() as MagicLinkDoc }))
        .filter((item) => !item.data.used)
        .sort((a, b) => (b.data.createdAt || 0) - (a.data.createdAt || 0));

      if (activeDocs.length === 0) {
        return NextResponse.json(
          {
            error:
              'This code has expired or has already been used. Please request a new magic link & code.',
            reason: 'expired',
          },
          { status: 400 }
        );
      }

      const candidate = activeDocs[0];
      const expectedHash = hashMagicOtp(email, cleanedCode);

      const otpResult = await firebaseDb.runTransaction(async (tx) => {
        const docSnap = await tx.get(candidate.ref);
        if (!docSnap.exists) {
          return { ok: false as const, reason: 'invalid' as const };
        }

        const data = docSnap.data() as MagicLinkDoc;
        if (data.used) {
          return { ok: false as const, reason: 'used' as const };
        }
        if (!data.expiresAt || now > data.expiresAt) {
          tx.update(candidate.ref, { used: true, expiredAt: now });
          return { ok: false as const, reason: 'expired' as const };
        }

        const attempts = data.otpAttempts || 0;
        if (attempts >= MAX_OTP_ATTEMPTS) {
          tx.update(candidate.ref, { used: true, lockedAt: now });
          return { ok: false as const, reason: 'locked' as const };
        }

        if (!data.otpHash || !safeHashEqual(data.otpHash, expectedHash)) {
          const nextAttempts = attempts + 1;
          const locked = nextAttempts >= MAX_OTP_ATTEMPTS;
          tx.update(candidate.ref, {
            otpAttempts: nextAttempts,
            ...(locked ? { used: true, lockedAt: now } : {}),
          });
          return {
            ok: false as const,
            reason: locked ? ('locked' as const) : ('wrong_code' as const),
            remainingAttempts: Math.max(0, MAX_OTP_ATTEMPTS - nextAttempts),
          };
        }

        tx.update(candidate.ref, {
          used: true,
          usedAt: now,
          usedVia: 'otp',
        });

        return {
          ok: true as const,
          email: data.email,
          redirect: sanitizeRedirectPath(data.redirect || undefined),
        };
      });

      if (!otpResult.ok) {
        let message = 'Incorrect code. Please double-check your email and try again.';
        if (otpResult.reason === 'wrong_code') {
          const left = otpResult.remainingAttempts ?? 0;
          message =
            left === 1
              ? 'Incorrect code. You have 1 try left before you need a new code.'
              : `Incorrect code. You have ${left} tries left.`;
        } else if (otpResult.reason === 'locked') {
          message =
            'Too many incorrect attempts. For your security, please click "Resend" for a fresh code.';
        } else if (otpResult.reason === 'expired') {
          message =
            'This code has expired (codes last 15 minutes). Please request a new one.';
        } else if (otpResult.reason === 'used') {
          message =
            'This code has already been used. Please request a fresh magic link & code.';
        }

        return NextResponse.json(
          { error: message, reason: otpResult.reason },
          { status: 400 }
        );
      }

      verifiedEmail = otpResult.email;
      verifiedRedirect = otpResult.redirect;
    } else {
      return NextResponse.json(
        { error: 'Please provide either a magic link token or your 6-digit code.' },
        { status: 400 }
      );
    }

    // ── Shared: Look up or create Firebase Auth user & mint custom token ──
    let uid: string;
    let isNewUser = false;

    try {
      const existing = await firebaseAuth.getUserByEmail(verifiedEmail);
      if (existing.disabled) {
        return NextResponse.json(
          { error: 'This account has been disabled. Please contact support.' },
          { status: 403 }
        );
      }
      uid = existing.uid;
      if (!existing.emailVerified) {
        await firebaseAuth.updateUser(uid, { emailVerified: true }).catch(() => {});
      }
    } catch (err: any) {
      if (err?.code === 'auth/user-not-found') {
        const created = await firebaseAuth.createUser({
          email: verifiedEmail,
          emailVerified: true,
        });
        uid = created.uid;
        isNewUser = true;
      } else {
        throw err;
      }
    }

    // Check if an existing user has completed onboarding
    let onboarded = false;
    if (!isNewUser) {
      try {
        const userSnap = await firebaseDb.doc(`users/${uid}`).get();
        const workplaceId = userSnap.exists
          ? (userSnap.data()?.workplaceId as string | undefined)
          : undefined;
        if (workplaceId) {
          const wpSnap = await firebaseDb.doc(`workplaces/${workplaceId}`).get();
          onboarded = !!wpSnap.data()?.onboardedAt;
        }
        if (!onboarded) {
          const wpQuery = await firebaseDb
            .collection('workplaces')
            .where('userId', '==', uid)
            .limit(5)
            .get();
          if (!wpQuery.empty) {
            onboarded = wpQuery.docs.some((d) => !!d.data()?.onboardedAt);
          }
        }
      } catch (err) {
        console.warn('[magic-link/verify] Onboarding check failed:', err);
      }
    }

    const customToken = await firebaseAuth.createCustomToken(uid, {
      magicLink: true,
    });

    return NextResponse.json({
      ok: true,
      customToken,
      isNewUser,
      onboarded,
      email: verifiedEmail,
      redirect: verifiedRedirect || null,
    });
  } catch (err) {
    console.error('[magic-link/verify] POST error:', err);
    return NextResponse.json(
      { error: 'We could not complete your sign-in. Please request a new magic link & code.' },
      { status: 500 }
    );
  }
}
