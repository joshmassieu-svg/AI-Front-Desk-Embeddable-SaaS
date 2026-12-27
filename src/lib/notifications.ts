import { isSafeUrl } from './url-safety';
import { Lead, WebsiteConfig } from './types';

function getAppUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || 'https://app.flowdexx.com').replace(/\/+$/, '');
}

async function sendSlackMessage(webhookUrl: string, text: string, blocks?: any[]): Promise<{ ok: boolean; error?: string }> {
  const trimmed = webhookUrl.trim();
  if (!trimmed || !isSafeUrl(trimmed)) {
    return { ok: false, error: 'Invalid Slack webhook URL.' };
  }

  try {
    const res = await fetch(trimmed, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, ...(blocks ? { blocks } : {}) }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      return { ok: false, error: `Slack returned HTTP ${res.status}: ${body.slice(0, 120)}` };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Slack request failed' };
  }
}

async function sendResendEmail(params: {
  to: string;
  subject: string;
  html: string;
}): Promise<{ ok: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey || apiKey === 're_your_resend_api_key_here') {
    return { ok: false, error: 'RESEND_API_KEY is not configured yet.' };
  }

  const from = process.env.RESEND_FROM_EMAIL?.trim() || 'Flowdexx Alerts <alerts@flowdexx.com>';

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject: params.subject,
        html: params.html,
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      return { ok: false, error: `Email service returned HTTP ${res.status}: ${body.slice(0, 120)}` };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Email request failed' };
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Notify the business owner via Slack and/or Email when a new lead is captured.
 * Fire-and-forget safe — never throws.
 */
export async function notifyNewLead(website: WebsiteConfig, lead: Lead): Promise<void> {
  if (website.leadAlertsEnabled === false) return;

  const dashboardUrl = `${getAppUrl()}/dashboard/leads`;
  const lines = [
    `*New Lead on ${website.name}*`,
    `• Name: ${lead.name || 'Not provided'}`,
    `• Email: ${lead.email}`,
    lead.phone ? `• Phone: ${lead.phone}` : null,
    lead.company ? `• Company: ${lead.company}` : null,
    lead.sourceUrl ? `• Page: ${lead.sourceUrl}` : null,
    `<${dashboardUrl}|Open Leads in Flowdexx>`,
  ].filter(Boolean);

  const tasks: Promise<any>[] = [];

  if (website.slackWebhookUrl?.trim()) {
    tasks.push(
      sendSlackMessage(website.slackWebhookUrl, lines.join('\n')).then((res) => {
        if (!res.ok) console.warn('[notifications] Slack lead alert failed:', res.error);
      })
    );
  }

  if (website.supportEmail?.trim()) {
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; color: #0f172a;">
        <h2 style="margin-bottom: 8px;">New Lead Captured on ${escapeHtml(website.name)}</h2>
        <p style="color: #475569; font-size: 14px; margin-top: 0;">A website visitor just left their contact details in your Flowdexx assistant:</p>
        <table style="width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 14px;">
          <tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; color: #64748b;">Name</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; font-weight: 600;">${escapeHtml(lead.name || 'Not provided')}</td></tr>
          <tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; color: #64748b;">Email</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; font-weight: 600;">${escapeHtml(lead.email)}</td></tr>
          ${lead.phone ? `<tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; color: #64748b;">Phone</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(lead.phone)}</td></tr>` : ''}
          ${lead.company ? `<tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; color: #64748b;">Company</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(lead.company)}</td></tr>` : ''}
          ${lead.sourceUrl ? `<tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; color: #64748b;">Page</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(lead.sourceUrl)}</td></tr>` : ''}
        </table>
        <a href="${dashboardUrl}" style="display: inline-block; background: #536df4; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 10px; font-weight: 600; font-size: 13px;">View Lead in Dashboard →</a>
      </div>
    `;
    tasks.push(
      sendResendEmail({
        to: website.supportEmail.trim(),
        subject: `New lead on ${website.name}: ${lead.name || lead.email}`,
        html,
      }).then((res) => {
        if (!res.ok) console.warn('[notifications] Email lead alert skipped/failed:', res.error);
      })
    );
  }

  await Promise.allSettled(tasks);
}

/**
 * Notify the business owner via Slack and/or Email when a visitor asks for a human agent.
 */
export async function notifyHumanHandoff(
  website: WebsiteConfig,
  params: { conversationId: string; visitorMessage: string; currentUrl?: string }
): Promise<void> {
  if (website.handoffAlertsEnabled === false) return;

  const inboxUrl = `${getAppUrl()}/dashboard/inbox`;
  const text = [
    `*Human Support Requested on ${website.name}*`,
    `• Visitor said: "${params.visitorMessage.slice(0, 280)}"`,
    params.currentUrl ? `• Page: ${params.currentUrl}` : null,
    `<${inboxUrl}|Reply Now in Live Support Inbox>`,
  ]
    .filter(Boolean)
    .join('\n');

  const tasks: Promise<any>[] = [];

  if (website.slackWebhookUrl?.trim()) {
    tasks.push(
      sendSlackMessage(website.slackWebhookUrl, text).then((res) => {
        if (!res.ok) console.warn('[notifications] Slack handoff alert failed:', res.error);
      })
    );
  }

  if (website.supportEmail?.trim()) {
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; color: #0f172a;">
        <h2 style="margin-bottom: 8px;">A Visitor Wants Human Support on ${escapeHtml(website.name)}</h2>
        <p style="color: #475569; font-size: 14px;">Someone chatting with your website assistant asked to speak with a real person:</p>
        <blockquote style="background: #f8fafc; border-left: 4px solid #536df4; padding: 12px 16px; margin: 16px 0; font-size: 14px; color: #1e293b;">
          "${escapeHtml(params.visitorMessage.slice(0, 400))}"
        </blockquote>
        <a href="${inboxUrl}" style="display: inline-block; background: #536df4; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 10px; font-weight: 600; font-size: 13px;">Open Live Support Inbox →</a>
      </div>
    `;
    tasks.push(
      sendResendEmail({
        to: website.supportEmail.trim(),
        subject: `Human support requested on ${website.name}`,
        html,
      }).then((res) => {
        if (!res.ok) console.warn('[notifications] Email handoff alert skipped/failed:', res.error);
      })
    );
  }

  await Promise.allSettled(tasks);
}

/**
 * Send a test notification to verify Slack and/or Email setup from the Settings page.
 */
export async function sendTestNotification(website: WebsiteConfig): Promise<{
  slack?: { ok: boolean; error?: string };
  email?: { ok: boolean; error?: string };
}> {
  const result: {
    slack?: { ok: boolean; error?: string };
    email?: { ok: boolean; error?: string };
  } = {};

  if (website.slackWebhookUrl?.trim()) {
    result.slack = await sendSlackMessage(
      website.slackWebhookUrl,
      `✅ Test alert from *Flowdexx* for *${website.name}*! Your Slack notifications for new leads and human handoffs are working.`
    );
  }

  if (website.supportEmail?.trim()) {
    result.email = await sendResendEmail({
      to: website.supportEmail.trim(),
      subject: `Test alert from Flowdexx (${website.name})`,
      html: `<p style="font-family: sans-serif;">✅ Your Flowdexx email alerts for <strong>${escapeHtml(website.name)}</strong> are working! You will be notified here when new leads arrive or visitors ask for a human.</p>`,
    });
  }

  return result;
}
