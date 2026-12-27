import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

/**
 * GET /api/v1/widget/messages?siteId=...&visitorId=...
 * Safely returns ONLY the calling visitor's own conversation transcript & live status
 * so the chat widget can restore history after refresh AND receive live human agent replies.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const siteId = searchParams.get('siteId') || searchParams.get('websiteId');
  const visitorId = searchParams.get('visitorId');

  if (!siteId || !visitorId || visitorId === 'vis_anon') {
    return NextResponse.json(
      { conversationId: null, status: 'ai', messages: [] },
      { headers: corsHeaders }
    );
  }

  try {
    const conv = await db.findConversationByVisitorAsync(siteId, visitorId);
    if (!conv || conv.websiteId !== siteId || conv.visitorId !== visitorId) {
      return NextResponse.json(
        { conversationId: null, status: 'ai', messages: [] },
        { headers: corsHeaders }
      );
    }

    return NextResponse.json(
      {
        conversationId: conv.id,
        status: conv.status,
        assignedAgent: conv.assignedAgent || null,
        messages: (conv.messages || []).map((m) => ({
          id: m.id,
          sender: m.sender, // 'visitor' | 'ai' | 'agent'
          content: m.content,
          agentName: m.agentName || null,
          sources: m.sources || [],
          createdAt: m.createdAt,
        })),
      },
      {
        headers: {
          ...corsHeaders,
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (err: any) {
    console.error('[widget/messages] failed:', err);
    return NextResponse.json(
      { error: 'Unable to load conversation messages.' },
      { status: 500, headers: corsHeaders }
    );
  }
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders });
}
