import { NextRequest, NextResponse } from 'next/server';
import { CORS_HEADERS, getPublicOrigin } from '@/lib/chatgpt-oauth';
import { FLOWDEXX_TOOLS } from '@/lib/chatgpt-tools';

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

/**
 * OpenAPI 3.1.0 schema for Flowdexx's ChatGPT tools.
 * Useful for OpenAPI-based GPT Actions or third-party AI integrations.
 */
export async function GET(req: NextRequest) {
  const origin = getPublicOrigin(req);

  const paths: Record<string, any> = {};
  for (const tool of FLOWDEXX_TOOLS) {
    paths[`/api/chatgpt/tools/${tool.name}`] = {
      post: {
        operationId: tool.name,
        summary: tool.title,
        description: tool.description,
        'x-openai-isConsequential': !tool.annotations.readOnlyHint,
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: tool.inputSchema,
            },
          },
        },
        responses: {
          '200': {
            description: 'Tool executed successfully',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    summary: { type: 'string' },
                    data: { type: 'object' },
                  },
                },
              },
            },
          },
          '401': {
            description: 'Missing or invalid Bearer token / API key',
          },
        },
      },
    };
  }

  const spec = {
    openapi: '3.1.0',
    info: {
      title: 'Flowdexx AI Platform Plugin',
      version: '1.0.0',
      description:
        'Connect ChatGPT to your Flowdexx website assistant to view leads and customer chats, search or add website knowledge, and update chatbot settings.',
    },
    servers: [{ url: origin }],
    security: [{ BearerAuth: [] }],
    components: {
      securitySchemes: {
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          description: 'Your Flowdexx Production API Key (pk_live_...) or OAuth access token.',
        },
      },
    },
    paths,
  };

  return NextResponse.json(spec, {
    headers: {
      ...CORS_HEADERS,
      'Cache-Control': 'no-store',
    },
  });
}
