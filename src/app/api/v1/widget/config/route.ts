import { NextRequest, NextResponse } from 'next/server';
import { db, TransientFirestoreError } from '@/lib/db';
import { getWebsitePlanLimitsAsync } from '@/lib/plans';
import { sanitizePublicWebsiteConfig } from '@/lib/security';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Website-Id',
};

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const siteId = searchParams.get('siteId') || searchParams.get('websiteId');

  if (!siteId) {
    return NextResponse.json(
      { error: 'siteId query parameter is required' },
      { status: 400, headers: corsHeaders }
    );
  }

  let website;
  try {
    website = await db.getWebsiteAsync(siteId);
  } catch (err) {
    if (err instanceof TransientFirestoreError) {
      return NextResponse.json(
        { error: 'Temporarily unable to load configuration, please retry' },
        { status: 503, headers: { ...corsHeaders, 'Retry-After': '1' } }
      );
    }
    throw err;
  }

  if (!website) {
    return NextResponse.json({ error: 'Website not found' }, { status: 404, headers: corsHeaders });
  }

  const planLimits = await getWebsitePlanLimitsAsync(website);
  const safeConfig = sanitizePublicWebsiteConfig(website, planLimits);

  return NextResponse.json(safeConfig, { headers: corsHeaders });
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 200,
    headers: corsHeaders,
  });
}
