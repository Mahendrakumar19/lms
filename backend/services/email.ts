import nodemailer from 'nodemailer';
import { validateEmailEnv } from '../bootstrap';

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
    console.log(`[Email] OTP email sent via Zoho to ${recipientEmail} for ${purpose}`);
  } catch (err: any) {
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
