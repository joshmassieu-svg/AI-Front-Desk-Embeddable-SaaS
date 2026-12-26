import { createHash, randomUUID } from 'crypto';
import { NextRequest } from 'next/server';
import { SignJWT, jwtVerify, createRemoteJWKSet } from 'jose';
import { firebaseAuth, firebaseDb } from './firebase-admin';
import { db } from './db';
import { WebsiteConfig } from './types';

const PROJECT_ID = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'tanptal';
const FIREBASE_JWKS = createRemoteJWKSet(
  new URL(
    'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
  )
);

/**
 * Derive a 32-byte HMAC signing key for OAuth JWTs.
 * Set FLOWDEXX_OAUTH_SECRET in production (Vercel environment variables).
 */
function getSigningKey(): Uint8Array {
  const raw =
    process.env.FLOWDEXX_OAUTH_SECRET ||
    process.env.FIREBASE_PRIVATE_KEY ||
    process.env.GEMINI_API_KEY ||
    'flowdexx-dev-oauth-secret-change-in-production';
  return new Uint8Array(createHash('sha256').update(raw).digest());
}

/**
 * Resolve the public origin URL for discovery metadata and token issuers.
 */
export function getPublicOrigin(req: NextRequest): string {
  const envOrigin = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, '');
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  const proto = req.headers.get('x-forwarded-proto') || (host?.includes('localhost') || host?.includes('127.0.0.1') ? 'http' : 'https');

  if (host) {
    return `${proto}://${host}`;
  }
  if (envOrigin) {
    return envOrigin;
  }
  return new URL(req.url).origin;
}

/**
 * Validate that an OAuth redirect URI is safe (HTTPS, or localhost for dev).
 */
export function isValidRedirectUri(uri: string): boolean {
  try {
    const parsed = new URL(uri);
    if (parsed.protocol === 'https:') return true;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Verify a Firebase ID token (Admin SDK first, JWKS fallback).
 */
export async function verifyFirebaseIdToken(
  idToken: string
): Promise<{ uid: string; email?: string } | null> {
  if (!idToken) return null;

  if (firebaseAuth) {
    try {
      const decoded = await firebaseAuth.verifyIdToken(idToken);
      return { uid: decoded.uid, email: decoded.email };
    } catch {
      // fall through to JWKS
    }
  }

  try {
    const { payload } = await jwtVerify(idToken, FIREBASE_JWKS, {
      audience: PROJECT_ID,
      issuer: `https://securetoken.google.com/${PROJECT_ID}`,
    });
    if (!payload.sub) return null;
    return {
      uid: payload.sub as string,
      email: typeof payload.email === 'string' ? payload.email : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Verify that a Firebase user has access to a given website (owner or workplace member).
 */
export async function userCanAccessWebsite(
  uid: string,
  email: string | undefined,
  website: WebsiteConfig
): Promise<boolean> {
  if (website.userId && website.userId === uid) return true;

  // Check workplace membership via Admin SDK if available
  const wpId = website.workplaceId || website.id;
  if (firebaseDb && wpId) {
    try {
      const wpSnap = await firebaseDb.doc(`workplaces/${wpId}`).get();
      if (wpSnap.exists) {
        const wp = wpSnap.data() as any;
        if (wp.userId === uid) return true;
        if (Array.isArray(wp.members)) {
          const matched = wp.members.some(
            (m: any) =>
              m.userId === uid ||
              (email && m.email && m.email.toLowerCase() === email.toLowerCase())
          );
          if (matched) return true;
        }
      }
      // Also check user's profile doc
      const userSnap = await firebaseDb.doc(`users/${uid}`).get();
      if (userSnap.exists && userSnap.data()?.workplaceId === wpId) {
        return true;
      }
    } catch (err) {
      console.warn('[chatgpt-oauth] Admin SDK ownership check failed:', err);
    }
  }

  // Fallback check via client Firestore SDK (used in dev when Admin SDK isn't configured)
  try {
    const { doc, getDoc } = await import('firebase/firestore');
    const { db: clientFirestore } = await import('./firebase');
    if (wpId) {
      const wpSnap = await getDoc(doc(clientFirestore, 'workplaces', wpId));
      if (wpSnap.exists()) {
        const wp = wpSnap.data() as any;
        if (wp.userId === uid) return true;
        if (Array.isArray(wp.members)) {
          const matched = wp.members.some(
            (m: any) =>
              m.userId === uid ||
              (email && m.email && m.email.toLowerCase() === email.toLowerCase())
          );
          if (matched) return true;
        }
      }
      const userSnap = await getDoc(doc(clientFirestore, 'users', uid));
      if (userSnap.exists() && userSnap.data()?.workplaceId === wpId) {
        return true;
      }
    }
  } catch (err) {
    console.warn('[chatgpt-oauth] Client Firestore ownership check failed:', err);
  }

  return false;
}

export interface AuthCodePayload {
  type: 'auth_code';
  sub: string;
  websiteId: string;
  clientId: string;
  redirectUri: string;
  codeChallenge?: string;
  codeChallengeMethod?: string;
  scope: string;
  resource?: string;
  jti: string;
}

export interface AccessTokenPayload {
  type: 'access_token';
  sub: string;
  websiteId: string;
  scope: string;
}

export interface RefreshTokenPayload {
  type: 'refresh_token';
  sub: string;
  websiteId: string;
  clientId: string;
  scope: string;
  resource?: string;
}

// Lightweight in-memory replay protection for single-use auth codes
const usedAuthCodes = new Set<string>();

export async function signAuthorizationCode(params: {
  issuer: string;
  uid: string;
  websiteId: string;
  clientId: string;
  redirectUri: string;
  codeChallenge?: string;
  codeChallengeMethod?: string;
  scope?: string;
  resource?: string;
}): Promise<string> {
  const jti = randomUUID();
  return new SignJWT({
    type: 'auth_code',
    websiteId: params.websiteId,
    clientId: params.clientId,
    redirectUri: params.redirectUri,
    codeChallenge: params.codeChallenge || '',
    codeChallengeMethod: params.codeChallengeMethod || '',
    scope: params.scope || 'flowdexx:read flowdexx:write',
    resource: params.resource || `${params.issuer}/api/mcp`,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(params.issuer)
    .setSubject(params.uid)
    .setJti(jti)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(getSigningKey());
}

export async function verifyAuthorizationCode(
  code: string
): Promise<AuthCodePayload | null> {
  try {
    const { payload } = await jwtVerify(code, getSigningKey());
    if (payload.type !== 'auth_code') return null;
    const jti = String(payload.jti || '');
    if (!jti || usedAuthCodes.has(jti)) return null;
    usedAuthCodes.add(jti);
    // Keep set bounded
    if (usedAuthCodes.size > 5000) {
      const first = usedAuthCodes.values().next().value;
      if (first) usedAuthCodes.delete(first);
    }
    return {
      type: 'auth_code',
      sub: String(payload.sub || ''),
      websiteId: String(payload.websiteId || ''),
      clientId: String(payload.clientId || ''),
      redirectUri: String(payload.redirectUri || ''),
      codeChallenge: payload.codeChallenge ? String(payload.codeChallenge) : undefined,
      codeChallengeMethod: payload.codeChallengeMethod
        ? String(payload.codeChallengeMethod)
        : undefined,
      scope: String(payload.scope || 'flowdexx:read flowdexx:write'),
      resource: payload.resource ? String(payload.resource) : undefined,
      jti,
    };
  } catch {
    return null;
  }
}

export function verifyPkceS256(codeVerifier: string, codeChallenge: string): boolean {
  if (!codeVerifier || !codeChallenge) return false;
  const computed = createHash('sha256')
    .update(codeVerifier)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return computed === codeChallenge;
}

export async function issueTokenPair(params: {
  issuer: string;
  uid: string;
  websiteId: string;
  clientId: string;
  scope?: string;
  resource?: string;
}): Promise<{
  access_token: string;
  refresh_token: string;
  token_type: 'Bearer';
  expires_in: number;
  scope: string;
}> {
  const scope = params.scope || 'flowdexx:read flowdexx:write';
  const audience = params.resource || `${params.issuer}/api/mcp`;
  const expiresInSeconds = 60 * 60 * 24 * 7; // 7 days

  const access_token = await new SignJWT({
    type: 'access_token',
    websiteId: params.websiteId,
    scope,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(params.issuer)
    .setAudience(audience)
    .setSubject(params.uid)
    .setIssuedAt()
    .setExpirationTime(`${expiresInSeconds}s`)
    .sign(getSigningKey());

  const refresh_token = await new SignJWT({
    type: 'refresh_token',
    websiteId: params.websiteId,
    clientId: params.clientId,
    scope,
    resource: audience,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(params.issuer)
    .setSubject(params.uid)
    .setIssuedAt()
    .setExpirationTime('90d')
    .sign(getSigningKey());

  return {
    access_token,
    refresh_token,
    token_type: 'Bearer',
    expires_in: expiresInSeconds,
    scope,
  };
}

export async function verifyRefreshToken(
  token: string
): Promise<RefreshTokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSigningKey());
    if (payload.type !== 'refresh_token') return null;
    return {
      type: 'refresh_token',
      sub: String(payload.sub || ''),
      websiteId: String(payload.websiteId || ''),
      clientId: String(payload.clientId || ''),
      scope: String(payload.scope || 'flowdexx:read flowdexx:write'),
      resource: payload.resource ? String(payload.resource) : undefined,
    };
  } catch {
    return null;
  }
}

export async function verifyAccessToken(
  token: string
): Promise<AccessTokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSigningKey());
    if (payload.type !== 'access_token') return null;
    return {
      type: 'access_token',
      sub: String(payload.sub || ''),
      websiteId: String(payload.websiteId || ''),
      scope: String(payload.scope || 'flowdexx:read flowdexx:write'),
    };
  } catch {
    return null;
  }
}

export interface AuthenticatedPluginContext {
  website: WebsiteConfig;
  authMethod: 'oauth' | 'api_key';
  uid?: string;
}

/**
 * Authenticate an incoming ChatGPT Plugin / MCP / Action request.
 * Supports:
 *   1. `Authorization: Bearer <oauth_access_token>` (ChatGPT OAuth 2.1 flow)
 *   2. `Authorization: Bearer pk_live_...` or `X-API-Key: pk_live_...` (API key flow)
 */
export async function authenticatePluginRequest(
  req: NextRequest
): Promise<AuthenticatedPluginContext | null> {
  const authHeader = req.headers.get('authorization')?.trim() || '';
  const apiKeyHeader = req.headers.get('x-api-key')?.trim() || '';

  let token = '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    token = authHeader.slice(7).trim();
  } else if (apiKeyHeader) {
    token = apiKeyHeader;
  }

  if (!token) return null;

  // 1. Try OAuth JWT access token first
  if (!token.startsWith('pk_live_')) {
    const verified = await verifyAccessToken(token);
    if (verified?.websiteId) {
      const website = await db.getWebsiteAsync(verified.websiteId);
      if (website) {
        return { website, authMethod: 'oauth', uid: verified.sub };
      }
    }
  }

  // 2. Try Flowdexx Production API Key
  const websiteByKey = await db.getWebsiteByApiKeyAsync(token);
  if (websiteByKey) {
    return { website: websiteByKey, authMethod: 'api_key' };
  }

  return null;
}

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-API-Key, MCP-Protocol-Version, Mcp-Session-Id',
  'Access-Control-Expose-Headers': 'WWW-Authenticate, Mcp-Session-Id',
};
