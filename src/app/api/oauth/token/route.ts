import { NextRequest, NextResponse } from 'next/server';
import {
  CORS_HEADERS,
  getPublicOrigin,
  issueTokenPair,
  verifyAuthorizationCode,
  verifyPkceS256,
  verifyRefreshToken,
} from '@/lib/chatgpt-oauth';

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

async function parseTokenBody(req: NextRequest): Promise<Record<string, string>> {
  const contentType = req.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const json = await req.json().catch(() => ({}));
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(json || {})) {
      if (v !== undefined && v !== null) out[k] = String(v);
    }
    return out;
  }

  const text = await req.text();
  const params = new URLSearchParams(text);
  const out: Record<string, string> = {};
  params.forEach((value, key) => {
    out[key] = value;
  });
  return out;
}

/**
 * OAuth 2.1 Token Endpoint (supports authorization_code with PKCE + refresh_token)
 */
export async function POST(req: NextRequest) {
  try {
    const body = await parseTokenBody(req);
    const grantType = body.grant_type;
    const origin = getPublicOrigin(req);

    if (grantType === 'authorization_code') {
      const code = body.code;
      const redirectUri = body.redirect_uri;
      const codeVerifier = body.code_verifier;

      if (!code) {
        return NextResponse.json(
          { error: 'invalid_request', error_description: 'Missing code parameter.' },
          { status: 400, headers: CORS_HEADERS }
        );
      }

      const payload = await verifyAuthorizationCode(code);
      if (!payload) {
        return NextResponse.json(
          { error: 'invalid_grant', error_description: 'Authorization code is invalid or expired.' },
          { status: 400, headers: CORS_HEADERS }
        );
      }

      if (redirectUri && payload.redirectUri && redirectUri !== payload.redirectUri) {
        return NextResponse.json(
          { error: 'invalid_grant', error_description: 'redirect_uri mismatch.' },
          { status: 400, headers: CORS_HEADERS }
        );
      }

      if (payload.codeChallenge) {
        const method = (payload.codeChallengeMethod || 'S256').toUpperCase();
        const pkceOk =
          method === 'S256'
            ? verifyPkceS256(codeVerifier || '', payload.codeChallenge)
            : codeVerifier === payload.codeChallenge;

        if (!pkceOk) {
          return NextResponse.json(
            { error: 'invalid_grant', error_description: 'PKCE code_verifier check failed.' },
            { status: 400, headers: CORS_HEADERS }
          );
        }
      }

      const tokens = await issueTokenPair({
        issuer: origin,
        uid: payload.sub,
        websiteId: payload.websiteId,
        clientId: payload.clientId,
        scope: payload.scope,
        resource: body.resource || payload.resource,
      });

      return NextResponse.json(tokens, {
        status: 200,
        headers: {
          ...CORS_HEADERS,
          'Cache-Control': 'no-store',
          Pragma: 'no-cache',
        },
      });
    }

    if (grantType === 'refresh_token') {
      const refreshToken = body.refresh_token;
      if (!refreshToken) {
        return NextResponse.json(
          { error: 'invalid_request', error_description: 'Missing refresh_token.' },
          { status: 400, headers: CORS_HEADERS }
        );
      }

      const payload = await verifyRefreshToken(refreshToken);
      if (!payload) {
        return NextResponse.json(
          { error: 'invalid_grant', error_description: 'Refresh token is invalid or expired.' },
          { status: 400, headers: CORS_HEADERS }
        );
      }

      const tokens = await issueTokenPair({
        issuer: origin,
        uid: payload.sub,
        websiteId: payload.websiteId,
        clientId: payload.clientId,
        scope: payload.scope,
        resource: body.resource || payload.resource,
      });

      return NextResponse.json(tokens, {
        status: 200,
        headers: {
          ...CORS_HEADERS,
          'Cache-Control': 'no-store',
          Pragma: 'no-cache',
        },
      });
    }

    return NextResponse.json(
      {
        error: 'unsupported_grant_type',
        error_description: 'Only authorization_code and refresh_token grants are supported.',
      },
      { status: 400, headers: CORS_HEADERS }
    );
  } catch (err: any) {
    console.error('[oauth/token] error:', err);
    return NextResponse.json(
      { error: 'server_error', error_description: err?.message || 'Token issuance failed.' },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
