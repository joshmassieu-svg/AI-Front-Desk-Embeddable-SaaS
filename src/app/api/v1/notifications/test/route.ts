import { NextRequest, NextResponse } from 'next/server';
import { requireWebsiteAccess } from '@/lib/security';
import { sendTestNotification } from '@/lib/notifications';

/**
 * POST /api/v1/notifications/test
 * Sends a live test alert to the website's configured Slack webhook and/or support email.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { websiteId, slackWebhookUrl, supportEmail } = body || {};

    const auth = await requireWebsiteAccess(req, websiteId);
    if (!auth.authorized) return auth.response;

    const targetWebsite = {
      ...auth.website,
      ...(typeof slackWebhookUrl === 'string' ? { slackWebhookUrl: slackWebhookUrl.trim() } : {}),
      ...(typeof supportEmail === 'string' ? { supportEmail: supportEmail.trim() } : {}),
    };

    if (!targetWebsite.slackWebhookUrl && !targetWebsite.supportEmail) {
      return NextResponse.json(
        { error: 'Enter a Support Email or Slack Webhook URL first before testing.' },
        { status: 400 }
      );
    }

    const result = await sendTestNotification(targetWebsite);
    return NextResponse.json({ success: true, result });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Test alert failed.' },
      { status: 500 }
    );
  }
}
