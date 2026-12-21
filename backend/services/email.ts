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
  const purposeLabels: Record<string, { heading: string; action: string; color: string }> = {
    verify:   { heading: 'Verify Your Email',          action: 'Email Verification',  color: '#10B981' },
    login:    { heading: 'Your Login OTP',              action: 'Login',               color: '#1E3A8A' },
    reset:    { heading: 'Password Reset OTP',          action: 'Password Reset',      color: '#F59E0B' },
    register: { heading: 'Welcome – Verify Your Email', action: 'Registration',        color: '#8B5CF6' },
  };
  const { heading, action, color } = purposeLabels[purpose] || purposeLabels.verify;
  const appName = process.env.APP_NAME || 'Twelve Edu';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>${heading} – ${appName}</title>
</head>
<body style="margin:0;padding:0;font-family:'Inter',Arial,sans-serif;background:#F8FAFC;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#F8FAFC;padding:40px 0;">
    <tr>
      <td align="center">
        <table width="560" cellpadding="0" cellspacing="0" style="background:#FFFFFF;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);">
          <tr>
            <td style="background:linear-gradient(135deg,#0F172A 0%,#1E3A8A 100%);padding:28px 40px;text-align:center;">
              <p style="margin:0;font-size:11px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:#F59E0B;">${appName}</p>
              <h1 style="margin:8px 0 0;font-size:20px;font-weight:800;color:#FFFFFF;">${heading}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:36px 40px;">
              <p style="margin:0 0 8px;font-size:14px;color:#475569;">
                ${recipientName ? `Hi <strong>${recipientName}</strong>,` : 'Hello,'}
              </p>
              <p style="margin:0 0 28px;font-size:14px;color:#64748B;line-height:1.6;">
                Your <strong>${action}</strong> OTP is:
              </p>
              <div style="text-align:center;margin:0 0 28px;">
                <div style="display:inline-block;background:#F8FAFC;border:2px dashed ${color};border-radius:12px;padding:18px 40px;">
                  <span style="font-size:38px;font-weight:900;letter-spacing:10px;color:${color};font-family:'Courier New',monospace;">${otp}</span>
                </div>
              </div>
              <p style="margin:0 0 8px;font-size:13px;color:#94A3B8;text-align:center;">
                ⏱ This OTP is valid for <strong>10 minutes</strong>. Do not share it with anyone.
              </p>
              <hr style="border:none;border-top:1px solid #E2E8F0;margin:28px 0;" />
              <p style="margin:0;font-size:12px;color:#94A3B8;text-align:center;line-height:1.6;">
                If you didn't request this OTP, please ignore this email.
              </p>
            </td>
          </tr>
          <tr>
            <td style="background:#F8FAFC;padding:20px 40px;text-align:center;border-top:1px solid #E2E8F0;">
              <p style="margin:0;font-size:11px;color:#94A3B8;">
                &copy; ${new Date().getFullYear()} ${appName} &middot; All rights reserved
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
