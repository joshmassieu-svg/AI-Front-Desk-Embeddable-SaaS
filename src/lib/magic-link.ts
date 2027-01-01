import crypto from 'crypto';

export const MAGIC_LINK_TTL_MS = 15 * 60 * 1000; // 15 minutes
export const MAGIC_LINK_COOLDOWN_MS = 30 * 1000; // 30 seconds between sends per email
export const MAX_OTP_ATTEMPTS = 5;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  const normalized = normalizeEmail(email);
  return normalized.length <= 254 && EMAIL_REGEX.test(normalized);
}

/**
 * Only allow relative internal paths (e.g. "/dashboard/overview" or "/join?code=abc").
 * Blocks protocol-relative ("//evil.com") and full external URLs.
 */
export function sanitizeRedirectPath(redirect: unknown): string | undefined {
  if (typeof redirect !== 'string') return undefined;
  const trimmed = redirect.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return undefined;
  }
  return trimmed;
}

export function generateMagicToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashMagicToken(rawToken);
  return { rawToken, tokenHash };
}

export function hashMagicToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateMagicOtp(email: string): { rawOtp: string; otpHash: string } {
  const rawOtp = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
  const otpHash = hashMagicOtp(email, rawOtp);
  return { rawOtp, otpHash };
}

export function cleanOtpInput(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\D/g, '');
}

export function hashMagicOtp(email: string, otp: string): string {
  return crypto
    .createHash('sha256')
    .update(`otp:${normalizeEmail(email)}:${otp}`)
    .digest('hex');
}

export function safeHashEqual(hashA: string, hashB: string): boolean {
  if (!hashA || !hashB || hashA.length !== hashB.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(hashA, 'hex'), Buffer.from(hashB, 'hex'));
  } catch {
    return false;
  }
}

export function resolveAppOrigin(requestOrigin?: string): string {
  // In local development, prefer the actual localhost origin so clicking the
  // emailed link opens the local dev server instead of production.
  if (
    requestOrigin &&
    (requestOrigin.startsWith('http://localhost:') ||
      requestOrigin.startsWith('http://127.0.0.1:'))
  ) {
    return requestOrigin.replace(/\/+$/, '');
  }

  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured && configured !== 'https://your-app.vercel.app') {
    return configured.replace(/\/+$/, '');
  }

  if (requestOrigin) {
    return requestOrigin.replace(/\/+$/, '');
  }

  return 'https://app.flowdexx.com';
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function sendMagicLinkEmail(params: {
  to: string;
  magicUrl: string;
  otpCode: string;
  mode: 'login' | 'signup';
}): Promise<{ ok: boolean; error?: string; code?: 'MISSING_CONFIG' | 'SEND_FAILED' }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey || apiKey === 're_your_resend_api_key_here') {
    return {
      ok: false,
      code: 'MISSING_CONFIG',
      error: 'Email service (Resend) is not configured yet.',
    };
  }

  const from =
    process.env.RESEND_AUTH_FROM_EMAIL?.trim() ||
    process.env.RESEND_FROM_EMAIL?.trim() ||
    'Flowdexx <login@flowdexx.com>';

  const isSignup = params.mode === 'signup';
  const formattedOtp = `${params.otpCode.slice(0, 3)} ${params.otpCode.slice(3)}`;
  const subject = isSignup
    ? `${params.otpCode} is your Flowdexx verification code`
    : `${params.otpCode} is your Flowdexx sign-in code`;
  const heading = isSignup
    ? 'Confirm your email to get started'
    : 'Sign in to Flowdexx';
  const intro = isSignup
    ? 'Click the button below or enter the 6-digit code on Flowdexx to finish setting up your account.'
    : 'Click the button below or enter the 6-digit code on Flowdexx to sign in instantly—no password needed.';
  const buttonLabel = isSignup ? 'Confirm & Create Account' : 'Sign in to Flowdexx';

  const safeUrl = escapeHtml(params.magicUrl);
  const safeEmail = escapeHtml(params.to);

  const html = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#faf8f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#faf8f5;padding:36px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#ffffff;border:1px solid #fce7f3;border-radius:24px;overflow:hidden;box-shadow:0 12px 40px rgba(244,114,182,0.08);">
            <!-- Top accent bar -->
            <tr>
              <td style="height:6px;background:linear-gradient(90deg,#ec4899,#fb7185,#fbbf24);"></td>
            </tr>

            <!-- Header -->
            <tr>
              <td style="padding:32px 32px 16px 32px;text-align:center;">
                <div style="display:inline-block;padding:10px 16px;border-radius:14px;background:linear-gradient(135deg,#fdf2f8,#fefce8);border:1px solid #fce7f3;font-weight:800;font-size:17px;letter-spacing:-0.02em;color:#0f172a;">
                  Flowdexx <span style="color:#ec4899;font-weight:600;">AI Platform</span>
                </div>
              </td>
            </tr>

            <!-- Body -->
            <tr>
              <td style="padding:8px 32px 28px 32px;text-align:center;">
                <h1 style="margin:0 0 12px 0;font-size:24px;line-height:1.25;font-weight:800;letter-spacing:-0.03em;color:#0f172a;">
                  ${escapeHtml(heading)}
                </h1>
                <p style="margin:0 0 26px 0;font-size:15px;line-height:1.6;color:#475569;">
                  ${escapeHtml(intro)}
                </p>

                <!-- CTA Button -->
                <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 auto 24px auto;">
                  <tr>
                    <td align="center" style="border-radius:12px;background:linear-gradient(90deg,#ec4899,#fb7185,#f59e0b);">
                      <a href="${safeUrl}" target="_blank" style="display:inline-block;padding:14px 32px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;">
                        ${escapeHtml(buttonLabel)} &rarr;
                      </a>
                    </td>
                  </tr>
                </table>

                <!-- 6-digit OTP Code Box -->
                <div style="margin:0 auto 24px auto;padding:18px 20px;background:linear-gradient(135deg,#fdf2f8,#fffbeb);border:1px solid #fbcfe8;border-radius:16px;">
                  <p style="margin:0 0 8px 0;font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#64748b;">
                    Or enter this 6-digit code
                  </p>
                  <div style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,'Liberation Mono',monospace;font-size:32px;font-weight:800;letter-spacing:0.22em;color:#0f172a;line-height:1.2;">
                    ${escapeHtml(formattedOtp)}
                  </div>
                </div>

                <p style="margin:0 0 20px 0;font-size:13px;line-height:1.5;color:#64748b;">
                  Requested for <strong style="color:#334155;">${safeEmail}</strong>. This link and code expire in <strong>15 minutes</strong> and can only be used once.
                </p>

                <!-- Fallback URL -->
                <div style="margin-top:20px;padding:14px 16px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;text-align:left;">
                  <p style="margin:0 0 6px 0;font-size:12px;font-weight:600;color:#64748b;">
                    Button not working? Copy and paste this link into your browser:
                  </p>
                  <p style="margin:0;font-size:12px;line-height:1.4;word-break:break-all;color:#ec4899;">
                    <a href="${safeUrl}" style="color:#ec4899;text-decoration:underline;">${safeUrl}</a>
                  </p>
                </div>
              </td>
            </tr>

            <!-- Footer -->
            <tr>
              <td style="padding:18px 32px 26px 32px;background-color:#fafaf9;border-top:1px solid #f1f5f9;text-align:center;">
                <p style="margin:0;font-size:12px;line-height:1.5;color:#94a3b8;">
                  If you didn&rsquo;t request this email, you can safely ignore it &mdash; your account is still secure.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = `${heading}

Your 6-digit code: ${formattedOtp}

${intro}

Or open this magic link (expires in 15 minutes, single-use):
${params.magicUrl}

Requested for: ${params.to}
If you didn't request this email, you can safely ignore it.`;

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
        subject,
        html,
        text,
      }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      console.error('[magic-link] Resend API error:', res.status, body.slice(0, 300));
      return {
        ok: false,
        code: 'SEND_FAILED',
        error: 'Could not deliver the email right now. Please try again in a moment.',
      };
    }

    return { ok: true };
  } catch (err: any) {
    console.error('[magic-link] Resend network error:', err);
    return {
      ok: false,
      code: 'SEND_FAILED',
      error: 'Could not reach the email service. Please try again.',
    };
  }
}
