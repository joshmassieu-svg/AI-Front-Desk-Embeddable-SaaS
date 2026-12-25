import { NextRequest, NextResponse } from 'next/server';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { firebaseAuth } from '@/lib/firebase-admin';
import { sendRedditConversionEvent, RedditTrackingType } from '@/lib/reddit-capi';

const PROJECT_ID = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'tanptal';
const JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

const ALLOWED_EVENTS = new Set<RedditTrackingType>(['SIGN_UP', 'LEAD']);

interface Claims {
  uid: string;
  email?: string;
}

async function verify(idToken: string): Promise<Claims | null> {
  if (firebaseAuth) {
    try {
      const d = await firebaseAuth.verifyIdToken(idToken);
      return { uid: d.uid, email: d.email };
    } catch {
      /* fall through to JWKS */
    }
  }
  try {
    const { payload } = await jwtVerify(idToken, JWKS, {
      audience: PROJECT_ID,
      issuer: `https://securetoken.google.com/${PROJECT_ID}`,
    });
    return {
      uid: payload.sub as string,
      email: payload.email as string | undefined,
    };
  } catch {
    return null;
  }
}

function getClientIp(req: NextRequest): string | undefined {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.headers.get('x-real-ip')?.trim() || undefined;
}

/**
 * POST /api/reddit/conversion
 * Body: { idToken, event: 'SIGN_UP' | 'LEAD', conversionId?, clickId?, uuid?, eventSourceUrl?, screenWidth?, screenHeight? }
 *
 * Email and UID always come from the verified Firebase token so nobody can
 * spoof fake conversions. Always returns 200 on Reddit API issues so the
 * app flow is never interrupted.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      idToken,
      event,
      conversionId,
      clickId,
      uuid,
      eventSourceUrl,
      screenWidth,
      screenHeight,
    } = body as {
      idToken?: string;
      event?: RedditTrackingType;
      conversionId?: string;
      clickId?: string | null;
      uuid?: string | null;
      eventSourceUrl?: string;
      screenWidth?: number;
      screenHeight?: number;
    };

    if (!idToken || !event || !ALLOWED_EVENTS.has(event)) {
      return NextResponse.json({ error: 'idToken and valid event required' }, { status: 400 });
    }

    const claims = await verify(idToken);
    if (!claims) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }

    const resolvedClickId = clickId || req.cookies.get('rdt_cid')?.value || undefined;
    const resolvedUuid = uuid || req.cookies.get('_rdt_uuid')?.value || undefined;
    const ipAddress = getClientIp(req);
    const userAgent = req.headers.get('user-agent') || undefined;

    const ok = await sendRedditConversionEvent({
      trackingType: event,
      conversionId: conversionId || `${event.toLowerCase()}_${claims.uid}`,
      eventSourceUrl: eventSourceUrl || req.headers.get('referer') || undefined,
      clickId: resolvedClickId,
      user: {
        email: claims.email,
        externalId: claims.uid,
        ipAddress,
        userAgent,
        uuid: resolvedUuid,
        screenWidth,
        screenHeight,
      },
    });

    return NextResponse.json({ ok });
  } catch (err) {
    console.error('[reddit/conversion] error:', err);
    return NextResponse.json({ ok: false });
  }
}
