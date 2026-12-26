import { NextRequest, NextResponse } from 'next/server';
import {
  getPublicOrigin,
  isValidRedirectUri,
  signAuthorizationCode,
  userCanAccessWebsite,
  verifyFirebaseIdToken,
} from '@/lib/chatgpt-oauth';
import { db } from '@/lib/db';

/**
 * POST /api/oauth/approve
 * Called by the /oauth/authorize consent screen after the user signs in and
 * clicks "Allow ChatGPT". Verifies their Firebase identity and website ownership,
 * then returns the redirect URL containing a short-lived signed authorization code.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      idToken,
      websiteId,
      clientId,
      redirectUri,
      state,
      codeChallenge,
      codeChallengeMethod,
      scope,
      resource,
    } = body || {};

    if (!idToken || typeof idToken !== 'string') {
      return NextResponse.json({ error: 'Please sign in first.' }, { status: 401 });
    }
    if (!websiteId || typeof websiteId !== 'string') {
      return NextResponse.json({ error: 'Please select a website to connect.' }, { status: 400 });
    }
    if (!redirectUri || typeof redirectUri !== 'string' || !isValidRedirectUri(redirectUri)) {
      return NextResponse.json({ error: 'Invalid redirect_uri.' }, { status: 400 });
    }

    const user = await verifyFirebaseIdToken(idToken);
    if (!user) {
      return NextResponse.json(
        { error: 'Your sign-in session expired. Please sign in again.' },
        { status: 401 }
      );
    }

    const website = await db.getWebsiteAsync(websiteId);
    if (!website) {
      return NextResponse.json({ error: 'Selected website was not found.' }, { status: 404 });
    }

    const allowed = await userCanAccessWebsite(user.uid, user.email, website);
    if (!allowed) {
      return NextResponse.json(
        { error: 'You do not have permission to connect this website.' },
        { status: 403 }
      );
    }

    const origin = getPublicOrigin(req);
    const code = await signAuthorizationCode({
      issuer: origin,
      uid: user.uid,
      websiteId: website.id,
      clientId: typeof clientId === 'string' && clientId ? clientId : 'chatgpt',
      redirectUri,
      codeChallenge: typeof codeChallenge === 'string' ? codeChallenge : undefined,
      codeChallengeMethod:
        typeof codeChallengeMethod === 'string' ? codeChallengeMethod : undefined,
      scope: typeof scope === 'string' && scope ? scope : 'flowdexx:read flowdexx:write',
      resource: typeof resource === 'string' && resource ? resource : `${origin}/api/mcp`,
    });

    const target = new URL(redirectUri);
    target.searchParams.set('code', code);
    if (typeof state === 'string' && state) {
      target.searchParams.set('state', state);
    }

    return NextResponse.json({ redirectUrl: target.toString() });
  } catch (err: any) {
    console.error('[oauth/approve] error:', err);
    return NextResponse.json(
      { error: err?.message || 'Could not approve connection.' },
      { status: 500 }
    );
  }
}
