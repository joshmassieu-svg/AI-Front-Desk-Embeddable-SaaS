import { db } from './db';
import { retrieveRelevantContextAsync } from './rag';
import { crawlSinglePage } from './crawler';
import { chunkText } from './chunking';
import { embedBatch } from './embeddings';
import { normalizeUrl } from './url-safety';
import { WebsiteConfig } from './types';

export interface McpToolDefinition {
  name: string;
  title: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, any>;
    required?: string[];
  };
  annotations: {
    readOnlyHint: boolean;
    destructiveHint: boolean;
    idempotentHint: boolean;
    openWorldHint: boolean;
  };
}

export interface ToolExecutionResult {
  summary: string;
  data: Record<string, any>;
  isError?: boolean;
}

export const FLOWDEXX_TOOLS: McpToolDefinition[] = [
  {
    name: 'get_overview',
    title: 'Get Flowdexx Overview',
    description:
      'Get a summary of the connected Flowdexx website chatbot, including site name, domain, bot settings, and total leads, conversations, and knowledge items.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'list_leads',
    title: 'List Captured Leads',
    description:
      'View leads (contacts with name, email, phone, company) captured by the website chatbot. Supports optional keyword search and result limit.',
    inputSchema: {
      type: 'object',
      properties: {
        search: {
          type: 'string',
          description: 'Optional keyword to filter leads by name, email, or company.',
        },
        limit: {
          type: 'integer',
          description: 'Maximum number of leads to return (default 20, max 100).',
          minimum: 1,
          maximum: 100,
        },
      },
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'list_conversations',
    title: 'List Customer Conversations',
    description:
      'View recent visitor chat conversations from the website widget, including status, visitor details, message counts, and latest message preview.',
    inputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['all', 'ai', 'human_requested', 'human_active', 'resolved'],
          description: 'Filter conversations by status (default "all").',
        },
        limit: {
          type: 'integer',
          description: 'Maximum number of conversations to return (default 15, max 50).',
          minimum: 1,
          maximum: 50,
        },
      },
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'get_conversation',
    title: 'Read Full Conversation',
    description:
      'Read the full message-by-message transcript of a specific website chat conversation using its conversationId.',
    inputSchema: {
      type: 'object',
      properties: {
        conversationId: {
          type: 'string',
          description: 'The ID of the conversation to read (from list_conversations).',
        },
      },
      required: ['conversationId'],
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'search_knowledge',
    title: 'Search Website Knowledge Base',
    description:
      'Search the website chatbot knowledge base to answer a question using the business’s saved web pages, FAQs, and documents.',
    inputSchema: {
      type: 'object',
      properties: {
        question: {
          type: 'string',
          description: 'The question or topic to search for in the saved knowledge base.',
        },
      },
      required: ['question'],
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'list_knowledge',
    title: 'List Knowledge Base Sources',
    description:
      'List all web pages, FAQs, and text notes currently saved in the chatbot knowledge base.',
    inputSchema: {
      type: 'object',
      properties: {
        limit: {
          type: 'integer',
          description: 'Maximum number of items to return (default 30, max 100).',
          minimum: 1,
          maximum: 100,
        },
      },
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'add_knowledge',
    title: 'Add Knowledge to Chatbot',
    description:
      'Train the chatbot with new information by either crawling a public webpage URL OR saving custom text/FAQ content.',
    inputSchema: {
      type: 'object',
      properties: {
        url: {
          type: 'string',
          description: 'A public webpage URL to crawl and add (e.g. https://example.com/pricing). Use this OR title+content.',
        },
        title: {
          type: 'string',
          description: 'Title for custom text or FAQ knowledge (required when not providing a URL).',
        },
        content: {
          type: 'string',
          description: 'The text, FAQ, or policy content to teach the chatbot (required when not providing a URL).',
        },
      },
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
  },
  {
    name: 'update_bot_settings',
    title: 'Update Chatbot Settings',
    description:
      'Update settings for the website chatbot such as bot name, welcome message, primary color, online status, suggested questions, or AI instructions.',
    inputSchema: {
      type: 'object',
      properties: {
        botName: {
          type: 'string',
          description: 'Display name of the chatbot shown in the widget header.',
        },
        welcomeMessage: {
          type: 'string',
          description: 'First greeting message visitors see when opening the chat.',
        },
        primaryColor: {
          type: 'string',
          description: 'Hex color code for the chat widget accent color (e.g. #536df4).',
        },
        onlineStatus: {
          type: 'string',
          enum: ['online', 'offline', 'away'],
          description: 'Current availability status of the assistant.',
        },
        offlineMessage: {
          type: 'string',
          description: 'Message displayed when status is offline.',
        },
        suggestedQuestions: {
          type: 'array',
          items: { type: 'string' },
          description: 'Quick-reply starter question buttons shown to visitors (up to 6).',
        },
        systemPrompt: {
          type: 'string',
          description: 'Instructions describing the chatbot tone, persona, and behavior.',
        },
        leadFormEnabled: {
          type: 'boolean',
          description: 'Whether to show the lead capture form inside the widget.',
        },
        leadFormTitle: {
          type: 'string',
          description: 'Heading shown above the lead capture form.',
        },
        handoffEnabled: {
          type: 'boolean',
          description: 'Whether visitors can request a human support agent.',
        },
        enhancedIntelligence: {
          type: 'boolean',
          description: 'If true, bot may combine general AI knowledge with the knowledge base; if false, knowledge base only.',
        },
      },
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
];

function clampLimit(value: unknown, fallback: number, max: number): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 1) return fallback;
  return Math.min(Math.floor(num), max);
}

/**
 * Execute one of Flowdexx's ChatGPT plugin tools against the authenticated website.
 */
export async function executeFlowdexxTool(
  website: WebsiteConfig,
  toolName: string,
  args: Record<string, any> = {}
): Promise<ToolExecutionResult> {
  const websiteId = website.id;

  switch (toolName) {
    case 'get_overview': {
      const [leads, conversations, knowledgeItems] = await Promise.all([
        db.getLeadsAsync(websiteId),
        db.getConversationsAsync(websiteId),
        db.getKnowledgeItemsAsync(websiteId),
      ]);

      const humanRequested = conversations.filter((c) => c.status === 'human_requested').length;
      const totalMessages = conversations.reduce((sum, c) => sum + (c.messages?.length || 0), 0);

      const data = {
        websiteId,
        name: website.name,
        domain: website.domain,
        botName: website.botName,
        welcomeMessage: website.welcomeMessage,
        onlineStatus: website.onlineStatus,
        primaryColor: website.primaryColor,
        leadFormEnabled: website.leadFormEnabled,
        handoffEnabled: website.handoffEnabled,
        enhancedIntelligence: !!website.enhancedIntelligence,
        suggestedQuestions: website.suggestedQuestions || [],
        stats: {
          totalLeads: leads.length,
          totalConversations: conversations.length,
          totalMessages,
          waitingForHuman: humanRequested,
          knowledgeSources: knowledgeItems.length,
        },
      };

      return {
        summary: `${website.name} (${website.domain}) — Bot "${website.botName}" is ${website.onlineStatus}. ${leads.length} lead(s), ${conversations.length} conversation(s) (${humanRequested} waiting for a human), and ${knowledgeItems.length} knowledge source(s).`,
        data,
      };
    }

    case 'list_leads': {
      const limit = clampLimit(args.limit, 20, 100);
      const search = typeof args.search === 'string' ? args.search.trim().toLowerCase() : '';

      let leads = await db.getLeadsAsync(websiteId);
      leads = [...leads].sort(
        (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
      );

      if (search) {
        leads = leads.filter((l) =>
          [l.name, l.email, l.company, l.phone]
            .filter(Boolean)
            .some((field) => String(field).toLowerCase().includes(search))
        );
      }

      const sliced = leads.slice(0, limit).map((l) => ({
        id: l.id,
        name: l.name,
        email: l.email,
        phone: l.phone || null,
        company: l.company || null,
        sourceUrl: l.sourceUrl || null,
        conversationId: l.conversationId || null,
        createdAt: l.createdAt,
      }));

      return {
        summary:
          sliced.length === 0
            ? search
              ? `No leads matched "${args.search}" for ${website.name}.`
              : `No leads have been captured yet for ${website.name}.`
            : `Found ${leads.length} lead(s) for ${website.name} (showing ${sliced.length}).`,
        data: {
          websiteName: website.name,
          totalMatched: leads.length,
          leads: sliced,
        },
      };
    }

    case 'list_conversations': {
      const limit = clampLimit(args.limit, 15, 50);
      const statusFilter = typeof args.status === 'string' ? args.status : 'all';

      let conversations = await db.getConversationsAsync(websiteId);
      if (statusFilter && statusFilter !== 'all') {
        conversations = conversations.filter((c) => c.status === statusFilter);
      }

      const sliced = conversations.slice(0, limit).map((c) => {
        const msgs = c.messages || [];
        const lastMsg = msgs[msgs.length - 1];
        const firstVisitorMsg = msgs.find((m) => m.sender === 'visitor');
        return {
          conversationId: c.id,
          status: c.status,
          visitorName: c.visitorName || 'Website Visitor',
          visitorEmail: c.visitorEmail || null,
          currentUrl: c.currentUrl || null,
          messageCount: msgs.length,
          firstQuestion: firstVisitorMsg?.content?.slice(0, 180) || null,
          lastMessage: lastMsg
            ? {
                sender: lastMsg.sender,
                content: lastMsg.content.slice(0, 220),
                createdAt: lastMsg.createdAt,
              }
            : null,
          updatedAt: c.updatedAt,
          createdAt: c.createdAt,
        };
      });

      return {
        summary:
          sliced.length === 0
            ? `No conversations found for ${website.name}${statusFilter !== 'all' ? ` with status "${statusFilter}"` : ''}.`
            : `Found ${conversations.length} conversation(s) for ${website.name} (showing ${sliced.length}).`,
        data: {
          websiteName: website.name,
          totalMatched: conversations.length,
          conversations: sliced,
        },
      };
    }

    case 'get_conversation': {
      const conversationId = typeof args.conversationId === 'string' ? args.conversationId.trim() : '';
      if (!conversationId) {
        return {
          summary: 'conversationId is required.',
          data: { error: 'conversationId is required' },
          isError: true,
        };
      }

      const conv = await db.getConversationAsync(conversationId);
      if (!conv || conv.websiteId !== websiteId) {
        return {
          summary: `Conversation "${conversationId}" was not found for ${website.name}.`,
          data: { error: 'Conversation not found' },
          isError: true,
        };
      }

      return {
        summary: `Conversation ${conv.id} (${conv.status}) with ${conv.messages?.length || 0} message(s).`,
        data: {
          conversationId: conv.id,
          status: conv.status,
          visitorName: conv.visitorName || 'Website Visitor',
          visitorEmail: conv.visitorEmail || null,
          currentUrl: conv.currentUrl || null,
          assignedAgent: conv.assignedAgent || null,
          createdAt: conv.createdAt,
          updatedAt: conv.updatedAt,
          messages: (conv.messages || []).map((m) => ({
            sender: m.sender,
            content: m.content,
            sources: m.sources || [],
            createdAt: m.createdAt,
          })),
        },
      };
    }

    case 'search_knowledge': {
      const question = typeof args.question === 'string' ? args.question.trim() : '';
      if (!question) {
        return {
          summary: 'Please provide a question to search the knowledge base.',
          data: { error: 'question is required' },
          isError: true,
        };
      }

      // 1. Primary: Vector similarity search (same engine used by the website widget)
      const rag = await retrieveRelevantContextAsync(websiteId, question);
      if (rag.contextText.trim()) {
        return {
          summary: `Found relevant knowledge base passages for "${question}" from ${rag.sources.length} source(s).`,
          data: {
            websiteName: website.name,
            question,
            matchType: 'vector_search',
            excerpts: rag.contextText,
            sources: rag.sources,
          },
        };
      }

      // 2. Fallback: Keyword match over saved knowledge items (helpful when embeddings/index aren't configured yet)
      const items = await db.getKnowledgeItemsAsync(websiteId);
      const terms = question
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t.length >= 3);

      const scored = items
        .map((item) => {
          const hay = `${item.title} ${item.content}`.toLowerCase();
          const score = terms.reduce((acc, term) => acc + (hay.includes(term) ? 1 : 0), 0);
          return { item, score };
        })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 4);

      if (scored.length > 0) {
        const excerpts = scored
          .map(
            ({ item }) =>
              `--- SOURCE: ${item.title}${item.sourceUrl ? ` (${item.sourceUrl})` : ''} ---\n${item.content.slice(0, 1500)}`
          )
          .join('\n\n');
        const sources = scored.map(({ item }) => ({
          title: item.title,
          url: item.sourceUrl,
        }));
        return {
          summary: `Found ${scored.length} matching knowledge base item(s) for "${question}".`,
          data: {
            websiteName: website.name,
            question,
            matchType: 'keyword_fallback',
            excerpts,
            sources,
          },
        };
      }

      return {
        summary:
          items.length === 0
            ? `No knowledge base content has been added to ${website.name} yet.`
            : `No matching knowledge base entries were found for "${question}" across ${items.length} saved source(s).`,
        data: {
          websiteName: website.name,
          question,
          matchType: 'none',
          excerpts: '',
          sources: [],
          totalKnowledgeSources: items.length,
        },
      };
    }

    case 'list_knowledge': {
      const limit = clampLimit(args.limit, 30, 100);
      const items = await db.getKnowledgeItemsAsync(websiteId);
      const sorted = [...items].sort(
        (a, b) =>
          new Date(b.lastSyncedAt || 0).getTime() - new Date(a.lastSyncedAt || 0).getTime()
      );

      const sliced = sorted.slice(0, limit).map((item) => ({
        id: item.id,
        title: item.title,
        type: item.type,
        sourceUrl: item.sourceUrl || null,
        status: item.status,
        chunksCount: item.chunksCount,
        preview: item.content ? item.content.slice(0, 180) : '',
        lastSyncedAt: item.lastSyncedAt,
      }));

      return {
        summary:
          sliced.length === 0
            ? `No knowledge base sources have been added to ${website.name} yet.`
            : `${website.name} has ${items.length} knowledge source(s) (showing ${sliced.length}).`,
        data: {
          websiteName: website.name,
          totalSources: items.length,
          items: sliced,
        },
      };
    }

    case 'add_knowledge': {
      const rawUrl = typeof args.url === 'string' ? args.url.trim() : '';
      const rawTitle = typeof args.title === 'string' ? args.title.trim() : '';
      const rawContent = typeof args.content === 'string' ? args.content.trim() : '';

      if (!rawUrl && (!rawTitle || !rawContent)) {
        return {
          summary: 'Provide either a webpage "url" OR both "title" and "content".',
          data: { error: 'Provide either url or both title and content' },
          isError: true,
        };
      }

      let title = rawTitle;
      let content = rawContent;
      let sourceUrl: string | undefined;
      let type: 'url' | 'text' = 'text';

      if (rawUrl) {
        type = 'url';
        const targetUrl = normalizeUrl(rawUrl);
        try {
          const crawled = await crawlSinglePage(targetUrl);
          title = rawTitle || crawled.title || targetUrl;
          content = crawled.content;
          sourceUrl = crawled.url;
        } catch (err: any) {
          return {
            summary: `Could not crawl ${targetUrl}: ${err.message || 'page unreachable'}`,
            data: { error: err.message || 'Crawl failed', url: targetUrl },
            isError: true,
          };
        }
      }

      const item = await db.addKnowledgeItemAsync({
        websiteId,
        type,
        title,
        content,
        ...(sourceUrl ? { sourceUrl } : {}),
        chunksCount: 0,
        status: 'processing',
      });

      let chunksIndexed = 0;
      try {
        const chunks = chunkText(content, title);
        const embedded = await embedBatch(
          chunks.map((c) => c.text),
          'RETRIEVAL_DOCUMENT'
        );
        const successful = embedded
          .map((e, i) => ({ e, chunk: chunks[i] }))
          .filter(({ e }) => e.embedding !== null);

        if (successful.length > 0) {
          await db.addKnowledgeChunksAsync(
            successful.map(({ e, chunk }) => ({
              knowledgeItemId: item.id,
              websiteId,
              content: e.text,
              ...(sourceUrl ? { sourceUrl } : {}),
              chunkIndex: chunk.index,
              embedding: e.embedding as number[],
            }))
          );
          chunksIndexed = successful.length;
        }

        await db.updateKnowledgeItemStatusAsync(
          item.id,
          chunksIndexed > 0 ? 'indexed' : 'error',
          chunksIndexed
        );
      } catch (err) {
        console.warn('[chatgpt-tools] Embedding step failed while saving knowledge:', err);
        await db.updateKnowledgeItemStatusAsync(item.id, 'error', 0);
      }

      return {
        summary:
          chunksIndexed > 0
            ? `Added "${title}" to ${website.name}'s knowledge base (${chunksIndexed} searchable section(s) indexed).`
            : `Saved "${title}" to ${website.name}'s knowledge base (text stored; vector indexing pending AI key configuration).`,
        data: {
          success: true,
          item: {
            id: item.id,
            title,
            type,
            sourceUrl: sourceUrl || null,
            status: chunksIndexed > 0 ? 'indexed' : 'error',
            chunksCount: chunksIndexed,
            charactersSaved: content.length,
          },
        },
      };
    }

    case 'update_bot_settings': {
      const updates: Partial<WebsiteConfig> = {};
      const changedFields: string[] = [];

      if (typeof args.botName === 'string' && args.botName.trim()) {
        updates.botName = args.botName.trim().slice(0, 80);
        changedFields.push('botName');
      }
      if (typeof args.welcomeMessage === 'string' && args.welcomeMessage.trim()) {
        updates.welcomeMessage = args.welcomeMessage.trim().slice(0, 500);
        changedFields.push('welcomeMessage');
      }
      if (typeof args.primaryColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(args.primaryColor.trim())) {
        updates.primaryColor = args.primaryColor.trim();
        changedFields.push('primaryColor');
      }
      if (args.onlineStatus === 'online' || args.onlineStatus === 'offline' || args.onlineStatus === 'away') {
        updates.onlineStatus = args.onlineStatus;
        changedFields.push('onlineStatus');
      }
      if (typeof args.offlineMessage === 'string' && args.offlineMessage.trim()) {
        updates.offlineMessage = args.offlineMessage.trim().slice(0, 500);
        changedFields.push('offlineMessage');
      }
      if (Array.isArray(args.suggestedQuestions)) {
        const cleaned = args.suggestedQuestions
          .filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
          .map((q) => q.trim().slice(0, 120))
          .slice(0, 6);
        updates.suggestedQuestions = cleaned;
        changedFields.push('suggestedQuestions');
      }
      if (typeof args.systemPrompt === 'string' && args.systemPrompt.trim()) {
        updates.systemPrompt = args.systemPrompt.trim().slice(0, 2000);
        changedFields.push('systemPrompt');
      }
      if (typeof args.leadFormEnabled === 'boolean') {
        updates.leadFormEnabled = args.leadFormEnabled;
        changedFields.push('leadFormEnabled');
      }
      if (typeof args.leadFormTitle === 'string' && args.leadFormTitle.trim()) {
        updates.leadFormTitle = args.leadFormTitle.trim().slice(0, 150);
        changedFields.push('leadFormTitle');
      }
      if (typeof args.handoffEnabled === 'boolean') {
        updates.handoffEnabled = args.handoffEnabled;
        changedFields.push('handoffEnabled');
      }
      if (typeof args.enhancedIntelligence === 'boolean') {
        updates.enhancedIntelligence = args.enhancedIntelligence;
        changedFields.push('enhancedIntelligence');
      }

      if (changedFields.length === 0) {
        return {
          summary:
            'No valid settings were provided to update. Supported fields: botName, welcomeMessage, primaryColor (hex like #536df4), onlineStatus, offlineMessage, suggestedQuestions, systemPrompt, leadFormEnabled, leadFormTitle, handoffEnabled, enhancedIntelligence.',
          data: { error: 'No valid settings provided' },
          isError: true,
        };
      }

      const updated = await db.updateWebsiteAsync(websiteId, updates);
      return {
        summary: `Updated ${changedFields.join(', ')} for ${updated.name}. Changes are now live on your website chat widget.`,
        data: {
          success: true,
          updatedFields: changedFields,
          botName: updated.botName,
          welcomeMessage: updated.welcomeMessage,
          primaryColor: updated.primaryColor,
          onlineStatus: updated.onlineStatus,
          suggestedQuestions: updated.suggestedQuestions,
          leadFormEnabled: updated.leadFormEnabled,
          handoffEnabled: updated.handoffEnabled,
          enhancedIntelligence: !!updated.enhancedIntelligence,
        },
      };
    }

    default:
      return {
        summary: `Unknown tool: ${toolName}`,
        data: { error: `Unknown tool: ${toolName}` },
        isError: true,
      };
  }
}
