import { NextRequest, NextResponse } from 'next/server';
import { authenticatePluginRequest, CORS_HEADERS } from '@/lib/chatgpt-oauth';
import { FLOWDEXX_TOOLS, executeFlowdexxTool } from '@/lib/chatgpt-tools';

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(
  req: NextRequest,
  context: { params: { tool: string } }
) {
  const auth = await authenticatePluginRequest(req);
  if (!auth) {
    return NextResponse.json(
      { error: 'Unauthorized. Provide Authorization: Bearer <your_flowdexx_api_key>.' },
      { status: 401, headers: CORS_HEADERS }
    );
  }

  const toolName = context.params?.tool;
  const exists = FLOWDEXX_TOOLS.some((t) => t.name === toolName);
  if (!exists) {
    return NextResponse.json(
      { error: `Unknown tool: ${toolName}` },
      { status: 404, headers: CORS_HEADERS }
    );
  }

  try {
    const args = await req.json().catch(() => ({}));
    const result = await executeFlowdexxTool(auth.website, toolName, args || {});
    return NextResponse.json(result, {
      status: result.isError ? 400 : 200,
      headers: CORS_HEADERS,
    });
  } catch (err: any) {
    console.error(`[chatgpt/tools/${toolName}] error:`, err);
    return NextResponse.json(
      { error: err?.message || 'Tool execution failed.' },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
