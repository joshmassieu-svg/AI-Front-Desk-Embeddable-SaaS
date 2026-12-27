import { NextRequest, NextResponse } from 'next/server';
import { db, TransientFirestoreError } from '@/lib/db';
import { generateGeminiChatStream } from '@/lib/gemini';
import { retrieveRelevantContextAsync } from '@/lib/rag';
import {
  checkRateLimit,
  getClientIp,
  isOriginAllowedForWebsite,
} from '@/lib/security';
import {
  countMonthlyConversations,
  getWebsitePlanLimitsAsync,
} from '@/lib/plans';
import { notifyHumanHandoff } from '@/lib/notifications';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      websiteId,
      visitorId = 'vis_anon',
      conversationId,
      message,
      currentUrl,
    } = body;

    if (visitorId === 'vis_anon') {
      console.warn(
        `[chat/stream] PAIN POINT: request arrived with no visitorId (websiteId=${websiteId}).`
      );
    }

    if (!message || typeof message !== 'string') {
      return NextResponse.json({ error: 'Message content required' }, { status: 400 });
    }
    if (message.length > 1000) {
      return NextResponse.json({ error: 'Message too long (max 1000 characters)' }, { status: 400 });
    }
    if (!websiteId) {
      return NextResponse.json({ error: 'websiteId parameter required' }, { status: 400 });
    }

    let website;
    try {
      website = await db.getWebsiteAsync(websiteId);
    } catch (err) {
      if (err instanceof TransientFirestoreError) {
        return NextResponse.json(
          { error: 'Temporarily unable to load configuration, please retry' },
          { status: 503, headers: { 'Retry-After': '1' } }
        );
      }
      throw err;
    }
    if (!website) {
      return NextResponse.json({ error: 'Website configuration not found' }, { status: 404 });
    }

    // 1. Domain origin protection (stops unauthorized third-party sites stealing this bot)
    if (!isOriginAllowedForWebsite(req, website, currentUrl)) {
      return NextResponse.json(
        { error: 'This assistant is not authorized to run on this domain.' },
        { status: 403 }
      );
    }

    // 2. Spam / abuse rate limiting per visitor IP + website
    const ip = getClientIp(req);
    const rate = checkRateLimit(`chat:${websiteId}:${ip}`, website.rateLimitPerMin || 60);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'You are sending messages too quickly. Please wait a moment and try again.' },
        {
          status: 429,
          headers: {
            'Retry-After': String(rate.retryAfterSec),
            'Access-Control-Allow-Origin': '*',
          },
        }
      );
    }

    // 3. Check whether this is an existing conversation or a brand-new one
    const existingConv = await db.findConversationByVisitorAsync(websiteId, visitorId);

    // Enforce monthly conversation quota ONLY when starting a brand-new conversation
    if (!existingConv) {
      const [planLimits, allConvs] = await Promise.all([
        getWebsitePlanLimitsAsync(website),
        db.getConversationsAsync(websiteId),
      ]);
      const monthlyUsed = countMonthlyConversations(allConvs);
      if (monthlyUsed >= planLimits.monthlyConversations) {
        const limitEncoder = new TextEncoder();
        const limitStream = new ReadableStream({
          start(controller) {
            const msg =
              website.offlineMessage ||
              `Our AI assistant has reached its monthly chat limit for now. Please leave your contact details below and our team will follow up with you directly!`;
            controller.enqueue(
              limitEncoder.encode(`data: ${JSON.stringify({ chunk: msg, limitReached: true })}\n\n`)
            );
            controller.enqueue(limitEncoder.encode('data: [DONE]\n\n'));
            controller.close();
          },
        });
        return new Response(limitStream, {
          headers: {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
            'Access-Control-Allow-Origin': '*',
          },
        });
      }
    }

    const conv =
      existingConv || (await db.createOrGetConversationAsync(websiteId, visitorId, { currentUrl }));
    if (conversationId && conversationId !== conv.id) {
      console.warn(
        `[chat/stream] stale client conversationId=${conversationId}, using resolved ${conv.id}`
      );
    }
    const activeConvId = conv.id;

    // Save visitor message (with 1 quick retry)
    for (let attempt = 0; attempt <= 1; attempt++) {
      try {
        await db.addMessageAsync(activeConvId, {
          conversationId: activeConvId,
          sender: 'visitor',
          content: message,
        });
        break;
      } catch (err) {
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 300));
        } else {
          console.error(`[chat/stream] failed to persist visitor message for ${activeConvId}`, err);
        }
      }
    }

    const encoder = new TextEncoder();

    // 4. If a live human support agent has taken over this chat, PAUSE the AI!
    // The visitor's message is saved to the Inbox so the agent sees it live,
    // and we don't talk over the human agent.
    if (conv.status === 'human_active') {
      const handoffStream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({
                conversationId: activeConvId,
                status: 'human_active',
                pausedForHuman: true,
                assignedAgent: conv.assignedAgent || 'Support Agent',
              })}\n\n`
            )
          );
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          controller.close();
        },
      });
      return new Response(handoffStream, {
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'Access-Control-Allow-Origin': '*',
        },
      });
    }

    // 5. Retrieve relevant knowledge base context via vector search
    const retrieved = await retrieveRelevantContextAsync(websiteId, message);
    const sources = retrieved.sources;

    // 6. Stream AI response
    const stream = new ReadableStream({
      async start(controller) {
        try {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ conversationId: activeConvId, sources, status: conv.status })}\n\n`
            )
          );

          let fullAiText = '';

          const result = await generateGeminiChatStream({
            website,
            userQuery: message,
            history: conv.messages || [],
            retrievedContext: retrieved.contextText,
            onChunk: (chunkText) => {
              fullAiText += chunkText;
              controller.enqueue(
                encoder.encode(`data: ${JSON.stringify({ chunk: chunkText })}\n\n`)
              );
            },
          });

          if (result.shouldHandoff) {
            try {
              await db.updateConversationStatus(activeConvId, 'human_requested');
            } catch (err) {
              console.error(`[chat/stream] failed to persist human_requested status for ${activeConvId}`, err);
            }
            // Send instant Slack + Email alert to the business owner
            void notifyHumanHandoff(website, {
              conversationId: activeConvId,
              visitorMessage: message,
              currentUrl,
            });
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ status: 'human_requested' })}\n\n`)
            );
          }

          try {
            await db.addMessageAsync(activeConvId, {
              conversationId: activeConvId,
              sender: 'ai',
              content: fullAiText || result.fullResponse,
              ...(sources.length > 0 ? { sources } : {}),
            });
          } catch (err) {
            console.error(`[chat/stream] failed to persist AI message for ${activeConvId}`, err);
          }

          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        } catch (streamErr: any) {
          console.error('[chat/stream] unhandled error inside stream:', streamErr);
          try {
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({ error: 'An unexpected error occurred. Please try again.' })}\n\n`
              )
            );
            controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          } catch (_) {
            /* controller may already be closed */
          }
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch (err: any) {
    console.error('[chat/stream] unhandled error in chat/stream route', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 200,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
}
