import { NextRequest, NextResponse } from 'next/server';
import { firebaseAuth, firebaseDb } from '@/lib/firebase-admin';
import { checkRateLimit, getClientIp } from '@/lib/security';
import { hashMagicToken, sanitizeRedirectPath } from '@/lib/magic-link';

interface MagicLinkDoc {
  email: string;
  mode?: 'login' | 'signup';
  redirect?: string | null;
  createdAt: number;
  expiresAt: number;
  used: boolean;
  usedAt?: number;
}

/**
 * POST /api/auth/magic-link/verify
 * Body: { token: string }
 *
 * Atomically consumes a single-use magic link token, looks up or creates the
 * user in Firebase Auth (keeping any existing password or Google login intact),
 * and returns a Firebase Custom Token so the browser can complete sign-in.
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

    const body = await req.json().catch(() => ({}));
    const rawToken = typeof body?.token === 'string' ? body.token.trim() : '';

    if (!rawToken || rawToken.length < 20 || rawToken.length > 256) {
      return NextResponse.json(
        { error: 'This magic link is invalid. Please request a new one.' },
        { status: 400 }
      );
    }

    if (!firebaseAuth || !firebaseDb) {
      return NextResponse.json(
        { error: 'Authentication service is unavailable right now.' },
        { status: 503 }
      );
    }

    const tokenHash = hashMagicToken(rawToken);
    const docRef = firebaseDb.collection('magicLinks').doc(tokenHash);
    const now = Date.now();

    // Atomically validate and consume the token so it can only ever be used once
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
      });

      return {
        ok: true as const,
        email: data.email,
        mode: data.mode || 'login',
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

    const { email, redirect } = consumeResult;

    // Look up existing user or create a new verified account
    let uid: string;
    let isNewUser = false;

    try {
      const existing = await firebaseAuth.getUserByEmail(email);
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
          email,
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
      email,
      redirect: redirect || null,
    });
  } catch (err) {
    console.error('[magic-link/verify] POST error:', err);
    return NextResponse.json(
      { error: 'We could not complete your sign-in. Please request a new magic link.' },
      { status: 500 }
    );
  }
}
