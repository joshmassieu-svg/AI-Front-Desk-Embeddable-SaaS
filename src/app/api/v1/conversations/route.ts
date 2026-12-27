import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireWebsiteAccess } from '@/lib/security';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const websiteId = searchParams.get('websiteId');

  const auth = await requireWebsiteAccess(req, websiteId);
  if (!auth.authorized) return auth.response;

  const conversations = await db.getConversationsAsync(auth.website.id);
  return NextResponse.json({ conversations });
}

export async function PATCH(req: NextRequest) {
  try {
    const { id, status, assignedAgent } = await req.json();

    if (!id || !status) {
      return NextResponse.json({ error: 'Conversation ID and status required' }, { status: 400 });
    }

    const existing = await db.getConversationAsync(id);
    if (!existing) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    const auth = await requireWebsiteAccess(req, existing.websiteId);
    if (!auth.authorized) return auth.response;

    console.log(`[conversations PATCH] updating conversation ${id} -> status=${status} assignedAgent=${assignedAgent || 'none'}`);
    const updated = await db.updateConversationStatus(id, status, assignedAgent);
    return NextResponse.json({ success: true, conversation: updated });
  } catch (err: any) {
    console.error('[conversations PATCH] PAIN POINT: failed to update conversation status', err);
    return NextResponse.json({ error: err.message || 'Error updating conversation' }, { status: 500 });
  }
}
