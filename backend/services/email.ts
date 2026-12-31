import nodemailer from 'nodemailer';
import { validateEmailEnv } from '../bootstrap';
import { execute, query } from '../config/database';

let emailLogsTableReady = false;
async function ensureEmailLogsTable(): Promise<void> {
  if (emailLogsTableReady) return;
  await execute(`
    CREATE TABLE IF NOT EXISTS email_logs (
      id SERIAL PRIMARY KEY,
      recipient VARCHAR(255) NOT NULL,
      purpose VARCHAR(50),
      provider VARCHAR(30) NOT NULL,
      status VARCHAR(20) NOT NULL,
      error_message TEXT,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await execute(`CREATE INDEX IF NOT EXISTS idx_email_logs_created_at ON email_logs (created_at)`);
  emailLogsTableReady = true;
}

async function logEmailEvent(
  recipient: string,
  purpose: string,
  provider: 'brevo' | 'zoho',
  status: 'sent' | 'failed',
  errorMessage?: string
): Promise<void> {
  try {
    await ensureEmailLogsTable();
    await execute(
      `INSERT INTO email_logs (recipient, purpose, provider, status, error_message) VALUES ($1, $2, $3, $4, $5)`,
      [recipient, purpose, provider, status, errorMessage ? errorMessage.slice(0, 500) : null]
    );
  } catch (err: any) {
    console.warn('[Email] Failed to record email log:', err?.message || err);
  }
}

export async function getEmailUsageStats(dailyLimit = Number(process.env.BREVO_DAILY_LIMIT || 300)) {
  await ensureEmailLogsTable();
  const [todayRows, dailyRows, recentRows] = await Promise.all([
    query<{ sent: string; failed: string }>(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'sent')::text AS sent,
         COUNT(*) FILTER (WHERE status = 'failed')::text AS failed
       FROM email_logs
       WHERE created_at >= CURRENT_DATE`
    ),
    query<{ date: string; sent: string; failed: string }>(
      `SELECT
         TO_CHAR(created_at::date, 'YYYY-MM-DD') AS date,
         COUNT(*) FILTER (WHERE status = 'sent')::text AS sent,
         COUNT(*) FILTER (WHERE status = 'failed')::text AS failed
       FROM email_logs
       WHERE created_at >= CURRENT_DATE - INTERVAL '6 days'
       GROUP BY created_at::date
       ORDER BY created_at::date DESC`
    ),
    query(
      `SELECT id, recipient, purpose, provider, status, error_message AS "errorMessage", created_at AS "createdAt"
       FROM email_logs
       ORDER BY created_at DESC
       LIMIT 20`
    ),
  ]);

  const sentToday = Number(todayRows[0]?.sent || 0);
  const failedToday = Number(todayRows[0]?.failed || 0);

  return {
    today: {
      sent: sentToday,
      failed: failedToday,
      limit: dailyLimit,
      remaining: Math.max(0, dailyLimit - sentToday),
    },
    last7Days: dailyRows.map((r) => ({
      date: r.date,
      sent: Number(r.sent),
      failed: Number(r.failed),
    })),
    recent: recentRows,
  };
}

function getTransporter() {
  const email = process.env.ZOHO_EMAIL?.trim();
  const password = process.env.ZOHO_PASSWORD?.trim();

  if (!email || !password) {
    const missing: string[] = [];
    if (!email) missing.push('ZOHO_EMAIL');
    if (!password) missing.push('ZOHO_PASSWORD');
    throw new Error(`Zoho SMTP configuration missing: ${missing.join(', ')}`);
  }

  return nodemailer.createTransport({
    host: 'smtp.zoho.in',
    port: 587,
    secure: false,
    requireTLS: true,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    auth: {
      user: email,
      pass: password,
    },
  });
}

function getFromDetails() {
  const email = process.env.ZOHO_EMAIL?.trim() || 'info@twelveedu.com';
  const appName = process.env.APP_NAME || 'Twelve Edu';
  return { name: appName, email };
}

function otpEmailHTML(otp: string, purpose: string, recipientName?: string): string {
  const purposeLabels: Record<string, { heading: string; action: string; accent: string; bgTint: string; badge: string }> = {
    verify:   { heading: 'Verify your email address', action: 'email verification', accent: '#10B981', bgTint: '#ECFDF5', badge: 'EMAIL VERIFICATION' },
    login:    { heading: 'Sign in verification code', action: 'login',              accent: '#2563EB', bgTint: '#EFF6FF', badge: 'SECURE SIGN IN' },
    reset:    { heading: 'Reset your password',       action: 'password reset',     accent: '#F59E0B', bgTint: '#FFFBEB', badge: 'PASSWORD RESET' },
    register: { heading: 'Welcome to the platform',   action: 'account registration', accent: '#4F46E5', bgTint: '#EEF2FF', badge: 'NEW ACCOUNT' },
  };
  const { heading, action, accent, bgTint, badge } = purposeLabels[purpose] || purposeLabels.verify;
  const appName = process.env.BREVO_SENDER_NAME?.trim() || process.env.APP_NAME?.trim() || 'NG-LMS';
  const year = new Date().getFullYear();

  const digitCells = otp
    .split('')
    .map(
      (d) => `<td style="padding:0 4px;">
        <div style="width:44px;height:54px;line-height:54px;text-align:center;font-size:26px;font-weight:800;color:#0F172A;background:#F8FAFC;border:1.5px solid #CBD5E1;border-bottom:3px solid ${accent};border-radius:10px;font-family:'SFMono-Regular',Consolas,'Courier New',monospace;">${d}</div>
      </td>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${heading} - ${appName}</title>
</head>
<body style="margin:0;padding:0;background:#0B1120;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:linear-gradient(180deg,#0B1120 0%,#0F172A 100%);padding:40px 16px;">
    <tr>
      <td align="center">
        <!-- Main Card -->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;background:#FFFFFF;border-radius:20px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,0.45);">
          <!-- Top Gradient Accent Bar -->
          <tr>
            <td style="height:4px;background:linear-gradient(90deg,#2563EB 0%,#4F46E5 50%,#06B6D4 100%);font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <!-- Brand Header -->
          <tr>
            <td style="background:linear-gradient(135deg,#0F172A 0%,#1E293B 100%);padding:30px 36px;text-align:center;">
              <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto 14px;">
                <tr>
                  <td style="background:linear-gradient(135deg,#2563EB,#4F46E5);color:#FFFFFF;font-size:15px;font-weight:900;letter-spacing:0.5px;width:36px;height:36px;line-height:36px;text-align:center;border-radius:10px;">NG</td>
                  <td style="padding-left:10px;font-size:18px;font-weight:800;letter-spacing:-0.3px;color:#FFFFFF;">${appName}</td>
                </tr>
              </table>
              <span style="display:inline-block;padding:4px 12px;border-radius:999px;background:rgba(255,255,255,0.1);border:1px solid rgba(255,255,255,0.18);font-size:10px;font-weight:700;letter-spacing:1.6px;color:#93C5FD;">${badge}</span>
              <h1 style="margin:14px 0 0;font-size:22px;font-weight:800;letter-spacing:-0.4px;color:#FFFFFF;">${heading}</h1>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="padding:36px 36px 28px;">
              <p style="margin:0 0 10px;font-size:15px;color:#0F172A;font-weight:600;">
                ${recipientName ? `Hi ${recipientName},` : 'Hello,'}
              </p>
              <p style="margin:0 0 28px;font-size:14px;color:#475569;line-height:1.65;">
                Use the one-time verification code below to complete your <strong>${action}</strong>. For your security, this code expires in <strong>10 minutes</strong>.
              </p>

              <!-- OTP Digit Boxes -->
              <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto 28px;">
                <tr>
                  ${digitCells}
                </tr>
              </table>

              <!-- Security Notice -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${bgTint};border:1px solid ${accent}33;border-radius:12px;">
                <tr>
                  <td style="padding:14px 18px;font-size:12.5px;color:#334155;line-height:1.55;">
                    <strong style="color:${accent};">Security tip:</strong> Never share this code with anyone. ${appName} support will never ask for your OTP over phone or email.
                  </td>
                </tr>
              </table>

              <p style="margin:24px 0 0;font-size:12px;color:#94A3B8;text-align:center;line-height:1.6;">
                Didn&apos;t request this code? You can safely ignore this email &mdash; your account remains secure.
              </p>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="background:#F8FAFC;padding:20px 36px;text-align:center;border-top:1px solid #E2E8F0;">
              <p style="margin:0 0 4px;font-size:11px;font-weight:700;letter-spacing:1.4px;color:#64748B;text-transform:uppercase;">LEARN &bull; CERTIFY &bull; GROW</p>
              <p style="margin:0;font-size:11px;color:#94A3B8;">
                &copy; ${year} ${appName} &middot; Automated security message
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function sendOTPEmail(
  recipientEmail: string,
  otp: string,
  purpose: 'verify' | 'login' | 'reset' | 'register',
  recipientName?: string
): Promise<void> {
  const purposeSubjects: Record<string, string> = {
    verify:   'Verify Your Email',
    login:    'Your Login OTP',
    reset:    'Password Reset OTP',
    register: 'Welcome – Verify Your Email',
  };
  const appName = process.env.APP_NAME || 'Twelve Edu';
  const subject = `[${appName}] ${purposeSubjects[purpose] || 'OTP'}`;
  const html = otpEmailHTML(otp, purpose, recipientName);

async function sendViaBrevo(
  toEmail: string,
  subject: string,
  htmlContent: string
): Promise<void> {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  if (!apiKey) throw new Error('BREVO_API_KEY is not configured');

  const senderEmail = process.env.BREVO_SENDER_EMAIL?.trim() || process.env.ZOHO_EMAIL?.trim() || 'info@twelveedu.com';
  const senderName = process.env.BREVO_SENDER_NAME?.trim() || process.env.APP_NAME || 'NG-LMS';

  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
    headers: {
      'api-key': apiKey,
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    },
    body: JSON.stringify({
      sender: { name: senderName, email: senderEmail },
      to: [{ email: toEmail }],
      subject,
      htmlContent,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Brevo API error (${res.status}): ${errText}`);
  }
}

  try {
    if (process.env.BREVO_API_KEY?.trim()) {
      await sendViaBrevo(recipientEmail, subject, html);
      await logEmailEvent(recipientEmail, purpose, 'brevo', 'sent');
      console.log(`[Email] OTP email sent via Brevo to ${recipientEmail} for ${purpose}`);
      return;
    }

    const transporter = getTransporter();
    const { name: fromName, email: fromEmail } = getFromDetails();
    await transporter.sendMail({
      from: `"${fromName}" <${fromEmail}>`,
      to: recipientEmail,
      subject,
      html,
    });
    await logEmailEvent(recipientEmail, purpose, 'zoho', 'sent');
    console.log(`[Email] OTP email sent via Zoho to ${recipientEmail} for ${purpose}`);
  } catch (err: any) {
    const provider = process.env.BREVO_API_KEY?.trim() ? 'brevo' : 'zoho';
    await logEmailEvent(recipientEmail, purpose, provider, 'failed', err?.message || String(err));
    console.warn(`[Email] Failed sending OTP email:`, err?.message || err);
    throw err;
  }
}

export async function verifyEmailConnection(): Promise<void> {
  if (process.env.BREVO_API_KEY?.trim()) {
    const sender = process.env.BREVO_SENDER_EMAIL?.trim() || process.env.ZOHO_EMAIL?.trim() || 'info@twelveedu.com';
    console.log(`[Email] ✅ Brevo API configured (sender: ${sender}) – ready to send emails`);
    return;
  }

  const { emailSet, passSet } = validateEmailEnv();
  console.log(`[Email] ZOHO_EMAIL: ${emailSet ? 'SET' : 'MISSING'}, ZOHO_PASSWORD: ${passSet ? 'SET' : 'MISSING'}`);

  if (!emailSet || !passSet) {
    console.warn(`[Email] ⚠️ Zoho SMTP configuration missing – OTP email delivery unavailable.`);
    return;
  }

  try {
    const transporter = getTransporter();
    await transporter.verify();
    console.log('[Email] ✅ Zoho SMTP connection verified – ready to send emails');
  } catch (err: any) {
    const cleanMsg = err?.message ? String(err.message).replace(/:.*/, '') : 'Connection failed';
    console.warn(`[Email] ⚠️ Zoho SMTP failed: ${cleanMsg}`);
  }
}
