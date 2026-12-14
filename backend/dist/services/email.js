"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.verifyEmailConnection = exports.sendOTPEmail = void 0;
const nodemailer_1 = __importDefault(require("nodemailer"));
const bootstrap_1 = require("../bootstrap");
function getTransporter() {
    const email = process.env.ZOHO_EMAIL?.trim();
    const password = process.env.ZOHO_PASSWORD?.trim();
    if (!email || !password) {
        const missing = [];
        if (!email)
            missing.push('ZOHO_EMAIL');
        if (!password)
            missing.push('ZOHO_PASSWORD');
        throw new Error(`Zoho SMTP configuration missing: ${missing.join(', ')}`);
    }
    return nodemailer_1.default.createTransport({
        host: 'smtp.zoho.in',
        port: 587,
        secure: false,
        auth: {
            user: email,
            pass: password,
        },
        tls: {
            rejectUnauthorized: false,
        },
    });
}
function getFromDetails() {
    const email = process.env.ZOHO_EMAIL?.trim() || 'info@twelveedu.com';
    const appName = process.env.APP_NAME || 'Twelve Edu';
    return { name: appName, email };
}
function otpEmailHTML(otp, purpose, recipientName) {
    const purposeLabels = {
        verify: { heading: 'Verify Your Email', action: 'Email Verification', color: '#10B981' },
        login: { heading: 'Your Login OTP', action: 'Login', color: '#1E3A8A' },
        reset: { heading: 'Password Reset OTP', action: 'Password Reset', color: '#F59E0B' },
        register: { heading: 'Welcome – Verify Your Email', action: 'Registration', color: '#8B5CF6' },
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
async function sendOTPEmail(recipientEmail, otp, purpose, recipientName) {
    const purposeSubjects = {
        verify: 'Verify Your Email',
        login: 'Your Login OTP',
        reset: 'Password Reset OTP',
        register: 'Welcome – Verify Your Email',
    };
    const appName = process.env.APP_NAME || 'Twelve Edu';
    const subject = `[${appName}] ${purposeSubjects[purpose] || 'OTP'}`;
    const html = otpEmailHTML(otp, purpose, recipientName);
    try {
        const transporter = getTransporter();
        const { name: fromName, email: fromEmail } = getFromDetails();
        await transporter.sendMail({
            from: `"${fromName}" <${fromEmail}>`,
            to: recipientEmail,
            subject,
            html,
        });
        console.log(`[Email] OTP email sent to ${recipientEmail} for ${purpose}`);
    }
    catch (err) {
        console.warn(`[Email] Failed sending OTP email:`, err?.message || err);
        throw err;
    }
}
exports.sendOTPEmail = sendOTPEmail;
async function verifyEmailConnection() {
    const { emailSet, passSet } = (0, bootstrap_1.validateEmailEnv)();
    console.log(`[Email] ZOHO_EMAIL: ${emailSet ? 'SET' : 'MISSING'}, ZOHO_PASSWORD: ${passSet ? 'SET' : 'MISSING'}`);
    if (!emailSet || !passSet) {
        console.warn(`[Email] ⚠️ Zoho SMTP configuration missing – OTP email delivery unavailable.`);
        return;
    }
    try {
        const transporter = getTransporter();
        await transporter.verify();
        console.log('[Email] ✅ Zoho SMTP connection verified – ready to send emails');
    }
    catch (err) {
        const cleanMsg = err?.message ? String(err.message).replace(/:.*/, '') : 'Connection failed';
        console.warn(`[Email] ⚠️ Zoho SMTP failed: ${cleanMsg}`);
    }
}
exports.verifyEmailConnection = verifyEmailConnection;
