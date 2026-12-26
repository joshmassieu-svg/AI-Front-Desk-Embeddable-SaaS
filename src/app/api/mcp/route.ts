import { NextRequest, NextResponse } from 'next/server';
import {
  authenticatePluginRequest,
  CORS_HEADERS,
  getPublicOrigin,
} from '@/lib/chatgpt-oauth';
import { FLOWDEXX_TOOLS, executeFlowdexxTool } from '@/lib/chatgpt-tools';

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, any>;
}

const SUPPORTED_PROTOCOL_VERSIONS = [
  '2025-11-25',
  '2025-06-18',
  '2025-03-26',
  '2024-11-05',
];

function jsonRpcSuccess(id: string | number | null | undefined, result: any) {
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    result,
  };
}

function jsonRpcError(
  id: string | number | null | undefined,
  code: number,
  message: string,
  data?: any
) {
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    error: {
      code,
      message,
      ...(data !== undefined ? { data } : {}),
    },
  };
}

function unauthorizedResponse(req: NextRequest) {
  const origin = getPublicOrigin(req);
  const resourceMetadataUrl = `${origin}/.well-known/oauth-protected-resource`;

  return NextResponse.json(
    jsonRpcError(
      null,
      -32001,
      'Authentication required. Connect your Flowdexx account via OAuth or pass Authorization: Bearer <your_api_key>.'
    ),
    {
      status: 401,
      headers: {
        ...CORS_HEADERS,
        'WWW-Authenticate': `Bearer realm="flowdexx", resource_metadata="${resourceMetadataUrl}", scope="flowdexx:read flowdexx:write"`,
      },
    }
  );
}

async function handleSingleRpc(
  rpc: JsonRpcRequest,
  req: NextRequest
): Promise<{ status: number; body: any | null }> {
  if (!rpc || rpc.jsonrpc !== '2.0' || typeof rpc.method !== 'string') {
    return {
      status: 400,
      body: jsonRpcError(rpc?.id ?? null, -32600, 'Invalid JSON-RPC 2.0 request'),
    };
  }

  const { id, method, params } = rpc;

  // Notifications (no id) such as notifications/initialized expect 202 Accepted with empty body
  if (method.startsWith('notifications/')) {
    return { status: 202, body: null };
  }

  if (method === 'ping') {
    return { status: 200, body: jsonRpcSuccess(id, {}) };
  }

  // Require authentication for MCP initialize / tool discovery / tool execution
  // so ChatGPT immediately discovers the OAuth flow via WWW-Authenticate on 401.
  const auth = await authenticatePluginRequest(req);
  if (!auth) {
    return { status: 401, body: null };
  }

  switch (method) {
    case 'initialize': {
      const requestedVersion =
        typeof params?.protocolVersion === 'string' ? params.protocolVersion : '';
      const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requestedVersion)
        ? requestedVersion
        : '2025-03-26';

      return {
        status: 200,
        body: jsonRpcSuccess(id, {
          protocolVersion,
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: {
            name: 'flowdexx-ai-connector',
            title: 'Flowdexx AI Platform',
            version: '1.0.0',
          },
          instructions: `You are connected to the Flowdexx website "${auth.website.name}" (${auth.website.domain}). Use these tools to inspect leads and visitor conversations, search or add website knowledge, and update chatbot settings.`,
        }),
      };
    }

    case 'tools/list': {
      return {
        status: 200,
        body: jsonRpcSuccess(id, {
          tools: FLOWDEXX_TOOLS,
        }),
      };
    }

    case 'resources/list': {
      return {
        status: 200,
        body: jsonRpcSuccess(id, { resources: [] }),
      };
    }

    case 'prompts/list': {
      return {
        status: 200,
        body: jsonRpcSuccess(id, { prompts: [] }),
      };
    }

    case 'tools/call': {
      const toolName = typeof params?.name === 'string' ? params.name : '';
      const toolArgs =
        params?.arguments && typeof params.arguments === 'object'
          ? params.arguments
          : {};

      const exists = FLOWDEXX_TOOLS.some((t) => t.name === toolName);
      if (!exists) {
        return {
          status: 200,
          body: jsonRpcError(id, -32601, `Unknown tool: ${toolName}`),
        };
      }

      try {
        const result = await executeFlowdexxTool(auth.website, toolName, toolArgs);
        return {
          status: 200,
          body: jsonRpcSuccess(id, {
            content: [
              {
                type: 'text',
                text: `${result.summary}\n\n${JSON.stringify(result.data, null, 2)}`,
              },
            ],
            structuredContent: result.data,
            isError: !!result.isError,
          }),
        };
      } catch (err: any) {
        console.error(`[mcp] Tool "${toolName}" threw error:`, err);
        return {
          status: 200,
          body: jsonRpcSuccess(id, {
            content: [
              {
                type: 'text',
                text: `Error running ${toolName}: ${err?.message || 'Unexpected server error'}`,
              },
            ],
            isError: true,
          }),
        };
      }
    }

    default:
      return {
        status: 200,
        body: jsonRpcError(id, -32601, `Method not found: ${method}`),
      };
  }
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(req: NextRequest) {
  const accept = req.headers.get('accept') || '';
  const auth = await authenticatePluginRequest(req);

  // If an MCP client probes GET /api/mcp without auth (e.g. Streamable HTTP SSE probe
  // or OAuth discovery check), return 401 with WWW-Authenticate so ChatGPT immediately
  // discovers our OAuth metadata and launches the login screen.
  // Keep a friendly 200 JSON status when a human opens the URL directly in a browser.
  const isBrowserNavigation = accept.includes('text/html');
  if (!auth && !isBrowserNavigation) {
    return unauthorizedResponse(req);
  }

  // Streamable HTTP spec: return 405 if authenticated client asks for a standalone SSE stream
  if (accept.includes('text/event-stream')) {
    return new NextResponse(null, {
      status: 405,
      headers: { ...CORS_HEADERS, Allow: 'POST, OPTIONS' },
    });
  }

  const origin = getPublicOrigin(req);
  return NextResponse.json(
    {
      name: 'Flowdexx ChatGPT Plugin (MCP Server)',
      status: 'online',
      transport: 'streamable-http',
      endpoint: `${origin}/api/mcp`,
      oauthDiscovery: `${origin}/.well-known/oauth-protected-resource`,
      openapiSchema: `${origin}/api/chatgpt/openapi.json`,
      toolsCount: FLOWDEXX_TOOLS.length,
    },
    { headers: CORS_HEADERS }
  );
}

export async function POST(req: NextRequest) {
  try {
    const raw = await req.json();

    // Handle JSON-RPC batch requests
    if (Array.isArray(raw)) {
      if (raw.length === 0) {
        return NextResponse.json(
          jsonRpcError(null, -32600, 'Empty JSON-RPC batch'),
          { status: 400, headers: CORS_HEADERS }
        );
      }

      const responses: any[] = [];
      for (const item of raw) {
        const res = await handleSingleRpc(item, req);
        if (res.status === 401) return unauthorizedResponse(req);
        if (res.body !== null) responses.push(res.body);
      }

      if (responses.length === 0) {
        return new NextResponse(null, { status: 202, headers: CORS_HEADERS });
      }
      return NextResponse.json(responses, { status: 200, headers: CORS_HEADERS });
    }

    // Handle single JSON-RPC request
    const res = await handleSingleRpc(raw, req);
    if (res.status === 401) {
      return unauthorizedResponse(req);
    }
    if (res.body === null) {
      return new NextResponse(null, { status: res.status, headers: CORS_HEADERS });
    }
    return NextResponse.json(res.body, { status: res.status, headers: CORS_HEADERS });
  } catch (err: any) {
    return NextResponse.json(
      jsonRpcError(null, -32700, 'Parse error', err?.message),
      { status: 400, headers: CORS_HEADERS }
    );
  }
}
