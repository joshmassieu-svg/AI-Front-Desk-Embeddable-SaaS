import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  checkRateLimit,
  getClientIp,
  isOriginAllowedForWebsite,
  requireWebsiteAccess,
} from '@/lib/security';
import { notifyNewLead } from '@/lib/notifications';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const websiteId = searchParams.get('websiteId');

  const auth = await requireWebsiteAccess(req, websiteId);
  if (!auth.authorized) return auth.response;

  const leads = await db.getLeadsAsync(auth.website.id);
  return NextResponse.json({ leads });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { websiteId, conversationId, name, email, phone, company, sourceUrl } = body || {};

    if (!websiteId || typeof websiteId !== 'string') {
      return NextResponse.json({ error: 'websiteId is required' }, { status: 400 });
    }

    const cleanEmail = typeof email === 'string' ? email.trim() : '';
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return NextResponse.json({ error: 'A valid email address is required' }, { status: 400 });
    }

    // Spam protection: max 10 lead submissions per minute per visitor IP + website
    const ip = getClientIp(req);
    const rate = checkRateLimit(`leads:${websiteId}:${ip}`, 10);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many submissions. Please wait a moment and try again.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
      );
    }

    const website = await db.getWebsiteAsync(websiteId);
    if (!website) {
      return NextResponse.json({ error: 'Website not found' }, { status: 404 });
    }

    if (!isOriginAllowedForWebsite(req, website, sourceUrl)) {
      return NextResponse.json({ error: 'Origin not allowed for this website' }, { status: 403 });
    }

    const lead = await db.addLeadAsync({
      websiteId,
      ...(conversationId ? { conversationId: String(conversationId) } : {}),
      name: typeof name === 'string' && name.trim() ? name.trim().slice(0, 120) : 'Website Visitor',
      email: cleanEmail.slice(0, 180),
      ...(typeof phone === 'string' && phone.trim() ? { phone: phone.trim().slice(0, 40) } : {}),
      ...(typeof company === 'string' && company.trim() ? { company: company.trim().slice(0, 120) } : {}),
      ...(typeof sourceUrl === 'string' && sourceUrl.trim() ? { sourceUrl: sourceUrl.trim().slice(0, 500) } : {}),
    });

    // Fire-and-forget Slack + Email alerts (never blocks or fails lead capture)
    void notifyNewLead(website, lead);

    return NextResponse.json({ success: true, lead });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Error saving lead' }, { status: 500 });
  }
}
