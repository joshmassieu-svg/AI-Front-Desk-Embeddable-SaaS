import { NextRequest, NextResponse } from 'next/server';
import { db, TransientFirestoreError } from '@/lib/db';
import { requireWebsiteAccess } from '@/lib/security';

// Fields that must never be overwritten directly via POST /api/v1/website
const PROTECTED_FIELDS = new Set(['id', 'userId', 'workplaceId', 'createdAt', 'apiKey']);

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const websiteId = searchParams.get('websiteId') || searchParams.get('id');

  try {
    const auth = await requireWebsiteAccess(req, websiteId);
    if (!auth.authorized) return auth.response;
    return NextResponse.json(auth.website);
  } catch (err) {
    if (err instanceof TransientFirestoreError) {
      return NextResponse.json(
        { error: 'Temporarily unable to load website, please retry' },
        { status: 503, headers: { 'Retry-After': '1' } }
      );
    }
    throw err;
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { id, ...rawUpdates } = body || {};

    const auth = await requireWebsiteAccess(req, id);
    if (!auth.authorized) return auth.response;

    const safeUpdates: Record<string, any> = {};
    for (const [k, v] of Object.entries(rawUpdates)) {
      if (!PROTECTED_FIELDS.has(k)) {
        safeUpdates[k] = v;
      }
    }

    const updated = await db.updateWebsiteAsync(auth.website.id, safeUpdates);
    return NextResponse.json({ success: true, website: updated });
  } catch (err: any) {
    if (err instanceof TransientFirestoreError) {
      return NextResponse.json(
        { error: 'Temporarily unable to save, please retry' },
        { status: 503, headers: { 'Retry-After': '1' } }
      );
    }
    return NextResponse.json({ error: err.message || 'Error updating website' }, { status: 500 });
  }
}
