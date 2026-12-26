import { randomUUID } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { CORS_HEADERS, isValidRedirectUri } from '@/lib/chatgpt-oauth';
import { firebaseDb } from '@/lib/firebase-admin';

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

/**
 * OAuth 2.0 Dynamic Client Registration (RFC 7591)
 * Called automatically by ChatGPT when a user connects Flowdexx via OAuth.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const clientName =
      typeof body.client_name === 'string' && body.client_name.trim()
        ? body.client_name.trim().slice(0, 120)
        : 'ChatGPT Connector';

    const redirectUris: string[] = Array.isArray(body.redirect_uris)
      ? body.redirect_uris.filter((u: unknown) => typeof u === 'string' && isValidRedirectUri(u))
      : [];

    if (redirectUris.length === 0) {
      return NextResponse.json(
        {
          error: 'invalid_redirect_uri',
          error_description: 'At least one valid HTTPS redirect_uri is required.',
        },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const clientId = `fx_client_${randomUUID().replace(/-/g, '').slice(0, 20)}`;
    const issuedAt = Math.floor(Date.now() / 1000);
    const requestedAuthMethod =
      body.token_endpoint_auth_method === 'client_secret_post' ||
      body.token_endpoint_auth_method === 'client_secret_basic' ||
      body.token_endpoint_auth_method === 'none'
        ? body.token_endpoint_auth_method
        : 'none';
    const needsSecret = requestedAuthMethod !== 'none';
    const clientSecret = needsSecret
      ? `fx_sec_${randomUUID().replace(/-/g, '')}`
      : undefined;

    const record: Record<string, any> = {
      client_id: clientId,
      ...(clientSecret ? { client_secret: clientSecret, client_secret_expires_at: 0 } : {}),
      client_id_issued_at: issuedAt,
      client_name: clientName,
      redirect_uris: redirectUris,
      grant_types: Array.isArray(body.grant_types) && body.grant_types.length > 0
        ? body.grant_types
        : ['authorization_code', 'refresh_token'],
      response_types: Array.isArray(body.response_types) && body.response_types.length > 0
        ? body.response_types
        : ['code'],
      token_endpoint_auth_method: requestedAuthMethod,
      ...(typeof body.scope === 'string' && body.scope.trim() ? { scope: body.scope.trim() } : {}),
    };

    // Best-effort save to Firestore for auditing/inspection
    if (firebaseDb) {
      firebaseDb
        .collection('oauthClients')
        .doc(clientId)
        .set({ ...record, createdAt: new Date().toISOString() })
        .catch((err) => console.warn('[oauth/register] Could not persist client:', err));
    }

    return NextResponse.json(record, { status: 201, headers: CORS_HEADERS });
  } catch (err: any) {
    return NextResponse.json(
      {
        error: 'invalid_client_metadata',
        error_description: err?.message || 'Registration failed.',
      },
      { status: 400, headers: CORS_HEADERS }
    );
  }
}
