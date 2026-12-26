import { NextRequest, NextResponse } from 'next/server';
import { CORS_HEADERS, getPublicOrigin } from '@/lib/chatgpt-oauth';

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(req: NextRequest) {
  const origin = getPublicOrigin(req);

  return NextResponse.json(
    {
      resource: `${origin}/api/mcp`,
      authorization_servers: [origin],
      bearer_methods_supported: ['header'],
      scopes_supported: ['flowdexx:read', 'flowdexx:write'],
      resource_name: 'Flowdexx AI Platform',
      resource_documentation: `${origin}/dashboard/chatgpt`,
    },
    {
      headers: {
        ...CORS_HEADERS,
        'Cache-Control': 'no-store',
      },
    }
  );
}
