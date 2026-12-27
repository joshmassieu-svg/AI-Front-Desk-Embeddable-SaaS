import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireWebsiteAccess } from '@/lib/security';

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const conversationId = params.id;
    const { content, agentName = 'Support Agent' } = await req.json();

    if (!content || typeof content !== 'string' || !content.trim()) {
      return NextResponse.json({ error: 'Message content is required' }, { status: 400 });
    }

    const conv = await db.getConversationAsync(conversationId);
    if (!conv) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    const auth = await requireWebsiteAccess(req, conv.websiteId);
    if (!auth.authorized) return auth.response;

    const msg = await db.addMessageAsync(conversationId, {
      conversationId,
      sender: 'agent',
      content: content.trim().slice(0, 2000),
      agentName: String(agentName || 'Support Agent').slice(0, 80),
    });

    try {
      await db.updateConversationStatus(conversationId, 'human_active', agentName);
    } catch (err) {
      console.error(`[conversations/message] PAIN POINT: agent message saved but status update to human_active failed for ${conversationId}`, err);
    }

    return NextResponse.json({ success: true, message: msg });
  } catch (err: any) {
    console.error('[conversations/message] PAIN POINT: failed to send agent message', err);
    return NextResponse.json({ error: err.message || 'Error sending agent message' }, { status: 500 });
  }
}
