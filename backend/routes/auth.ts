import { requireControl } from '../middleware/systemControls';
import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { authenticate, AuthRequest } from '../middleware/auth';
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  generateSessionId,
  refreshTokenExpiry,
  refreshCookieOptions
} from '../services/jwt';
import { generateOTP, hashOTP, verifyOTPHash, otpExpiry, MAX_OTP_ATTEMPTS } from '../services/otp';
import { sendOTPEmail } from '../services/email';
import { dispatchOrgWebhook } from './integrations';
import { authDB } from '../dbPostgres';
import { pool, queryOne } from '../config/database';
import { requireAdmin } from '../middleware/role';
import { orgOf, loadManagedUser, checkOrgActive, checkOrgQuota } from '../services/tenant';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { success: false, error: 'Too many attempts. Please wait 15 minutes.', code: 'RATE_LIMIT' },
  standardHeaders: true,
  legacyHeaders: false,
});

const otpLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 3,
  message: { success: false, error: 'Too many OTP requests. Please wait 10 minutes.', code: 'RATE_LIMIT' },
});

const RegisterSchema = z.object({
  fullName:   z.string().min(2, 'Name too short').max(100),
  email:      z.string().email('Invalid email address'),
  mobile:     z.string().regex(/^[6-9]\d{9}$/, 'Invalid Indian mobile number'),
  password:   z.string().min(8, 'Password must be at least 8 characters'),
  targetExam: z.string().optional(),
  joinCode:   z.string().trim().max(32).optional(),
  orgSlug:    z.string().trim().toLowerCase().max(120).optional(),
});

const LoginSchema = z.object({
  email:    z.string().email(),
  password: z.string().min(1)
});

const OTPRequestSchema = z.object({
  identifier: z.string().min(1),
  type:       z.enum(['email', 'mobile']),
  purpose:    z.enum(['login', 'register', 'reset', 'verify'])
});

const OTPVerifySchema = z.object({
  identifier: z.string().min(1),
  type:       z.enum(['email', 'mobile']),
  otp:        z.string().length(6),
  purpose:    z.enum(['login', 'register', 'reset', 'verify'])
});

const ResetPasswordSchema = z.object({
  email:       z.string().email(),
  otp:         z.string().length(6),
  newPassword: z.string().min(8)
});

async function issueTokens(res: Response, user: { id: string; email: string; role: string }) {
  const sessionId = generateSessionId();
  const payload = {
    userId:    user.id,
    email:     user.email,
    role:      user.role as 'student' | 'faculty' | 'admin',
    sessionId
  };

  const accessToken  = signAccessToken(payload);
  const refreshToken = signRefreshToken(payload);

  await authDB.createSession(user.id, sessionId, refreshToken, refreshTokenExpiry());
  res.cookie('refreshToken', refreshToken, refreshCookieOptions());

  return { accessToken, sessionId };
}

// POST /api/auth/register
router.post('/register', authLimiter, requireControl('registration'), async (req: Request, res: Response) => {
  const parsed = RegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: parsed.error.issues[0].message });
    return;
  }

  const { fullName, email, mobile, password, targetExam, joinCode, orgSlug } = parsed.data;

  try {
    const existing = await authDB.findUserByEmail(email);
    if (existing) {
      res.status(409).json({ success: false, error: 'An account with this email already exists.', code: 'EMAIL_TAKEN' });
      return;
    }

    const existingMobile = await authDB.findUserByMobile(mobile);
    if (existingMobile) {
      res.status(409).json({ success: false, error: 'An account with this mobile number already exists.', code: 'MOBILE_TAKEN' });
      return;
    }

    // Resolve target organization from joinCode (strict) or orgSlug (from /org/[slug] portal)
    let resolvedOrgId = 'default-org';
    if (joinCode && joinCode.trim()) {
      const orgRes = await pool.query(
        'SELECT id FROM organizations WHERE UPPER(join_code) = UPPER($1) AND is_active = true LIMIT 1',
        [joinCode.trim()]
      );
      if (!orgRes.rows[0]) {
        res.status(400).json({ success: false, error: 'Invalid organization join code.', code: 'INVALID_JOIN_CODE' });
        return;
      }
      resolvedOrgId = orgRes.rows[0].id;
    } else if (orgSlug && orgSlug.trim()) {
      const orgRes = await pool.query(
        'SELECT id FROM organizations WHERE LOWER(slug) = LOWER($1) AND is_active = true LIMIT 1',
        [orgSlug.trim()]
      );
      if (orgRes.rows[0]) {
        resolvedOrgId = orgRes.rows[0].id;
      }
    }

    const orgInactive = await checkOrgActive(resolvedOrgId);
    if (orgInactive) {
      res.status(orgInactive.status).json(orgInactive.body);
      return;
    }

    const studentQuota = await checkOrgQuota(resolvedOrgId, 'students');
    if (studentQuota) {
      res.status(studentQuota.status).json(studentQuota.body);
      return;
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const user = await authDB.createUser({
      fullName,
      email: email.toLowerCase(),
      mobile,
      passwordHash,
      role: 'student',
      targetExam: targetExam || '',
      organizationId: resolvedOrgId,
      isEmailVerified: false,
      isActive: true
    });

    if (resolvedOrgId !== 'default-org' && user?.id) {
      await pool.query('UPDATE users SET organization_id = $1 WHERE id = $2', [resolvedOrgId, user.id]);
    }

    const otp = generateOTP();
    const otpHash = await hashOTP(otp);
    await authDB.createOTP(email, 'email', otpHash, 'verify', otpExpiry());

    try {
      await sendOTPEmail(email, otp, 'register', fullName);
    } catch (mailErr: any) {
      console.warn('[OTP] Registration email delivery failed:', mailErr?.message || mailErr);
    }
    void dispatchOrgWebhook(resolvedOrgId, 'user.registered', { email, fullName, organizationId: resolvedOrgId, source: 'register' });

    const mappedUser = {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      role: user.role as 'student' | 'faculty' | 'admin',
      organizationId: resolvedOrgId,
      isActive: user.isActive,
      isEmailVerified: false
    };

    const { accessToken } = await issueTokens(res, mappedUser);

    res.status(201).json({
      success: true,
      data: {
        accessToken,
        user: mappedUser
      },
      message: 'Account created. Please verify your email.'
    });
  } catch (err: any) {
    console.error('[Auth] Register error:', err);
    res.status(500).json({ success: false, error: 'Registration failed. Please try again.' });
  }
});

// POST /api/auth/login
router.post('/login', authLimiter, async (req: Request, res: Response) => {
  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: 'Invalid email or password format.' });
    return;
  }

  const { email, password } = parsed.data;

  try {
    const user = await authDB.findUserByEmail(email);
    if (!user) {
      res.status(401).json({ success: false, error: 'Invalid email or password.', code: 'AUTH_001' });
      return;
    }

    if (!user.passwordHash) {
      res.status(401).json({ success: false, error: 'Invalid email or password.', code: 'AUTH_001' });
      return;
    }

    if (!user.isActive) {
      res.status(403).json({ success: false, error: 'Account is suspended. Contact support.', code: 'AUTH_SUSPENDED' });
      return;
    }

    const passwordMatch = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatch) {
      res.status(401).json({ success: false, error: 'Invalid email or password.', code: 'AUTH_001' });
      return;
    }

    if (!user.isSuperAdmin && user.role !== 'super_admin') {
      const orgCheck = await checkOrgActive(user.organizationId || 'default-org');
      if (orgCheck) {
        res.status(orgCheck.status).json(orgCheck.body);
        return;
      }
    }

    await authDB.updateLastLogin(user.id);

    const mappedUser = {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      isEmailVerified: user.isEmailVerified,
      avatarUrl: user.avatarUrl,
      targetExam: user.targetExam || '',
      isActive: user.isActive
    };

    const { accessToken } = await issueTokens(res, mappedUser);

    res.json({
      success: true,
      data: {
        accessToken,
        user: mappedUser
      }
    });
  } catch (err: any) {
    console.error('[Auth] Login error:', err);
    res.status(500).json({ success: false, error: 'Login failed. Please try again.' });
  }
});

// POST /api/auth/send-otp
router.post('/send-otp', otpLimiter, async (req: Request, res: Response) => {
  const parsed = OTPRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: parsed.error.issues[0].message });
    return;
  }

  const { identifier, type, purpose } = parsed.data;

  try {
    if (purpose === 'register') {
      if (type === 'email') {
        const existing = await authDB.findUserByEmail(identifier);
        if (existing) {
          res.status(409).json({ success: false, error: 'An account with this email already exists.', code: 'EMAIL_TAKEN' });
          return;
        }
      } else {
        const existing = await authDB.findUserByMobile(identifier);
        if (existing) {
          res.status(409).json({ success: false, error: 'An account with this mobile number already exists.', code: 'MOBILE_TAKEN' });
          return;
        }
      }
    }

    const otp     = generateOTP();
    const otpHash = await hashOTP(otp);
    const otpId = await authDB.createOTP(identifier, type, otpHash, purpose, otpExpiry());

    if (type === 'email') {
      try {
        await sendOTPEmail(identifier, otp, purpose);
      } catch {
        try { await authDB.discardUnusedOTP(otpId); }
        catch { console.warn('[OTP] Could not discard an undelivered verification code'); }
        res.status(503).json({ success: false, error: 'Could not send the email code. Please try again.', code: 'OTP_DELIVERY_UNAVAILABLE' });
        return;
      }
    } else {
      // No SMS provider is connected; the code is printed for local development only.
      if (process.env.NODE_ENV !== 'production') console.log(`[OTP] ${purpose} OTP for ${identifier}: ${otp}`);
    }

    res.json({ success: true, message: `OTP sent to your ${type}.` });
  } catch (err: any) {
    console.error('[Auth] Send OTP error:', err);
    res.status(500).json({ success: false, error: 'Failed to send OTP.' });
  }
});

// POST /api/auth/verify-otp
router.post('/verify-otp', authLimiter, async (req: Request, res: Response) => {
  const parsed = OTPVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: parsed.error.issues[0].message });
    return;
  }

  const { identifier, type, otp, purpose } = parsed.data;

  try {
    const record = await authDB.getLatestOTP(identifier, type, purpose);

    if (!record) {
      res.status(400).json({ success: false, error: 'No OTP found. Please request a new one.', code: 'AUTH_003' });
      return;
    }

    if (record.usedAt) {
      res.status(400).json({ success: false, error: 'OTP already used. Please request a new one.', code: 'AUTH_003' });
      return;
    }

    if (record.isExpired) {
      res.status(400).json({ success: false, error: 'OTP expired. Please request a new one.', code: 'AUTH_003' });
      return;
    }

    if (record.attempts >= MAX_OTP_ATTEMPTS) {
      res.status(429).json({ success: false, error: 'Too many failed OTP attempts. Request a new OTP.', code: 'AUTH_002' });
      return;
    }

    const valid = await verifyOTPHash(otp, record.otpHash);

    if (!valid) {
      await authDB.incrementOTPAttempts(record.id);
      res.status(400).json({ success: false, error: 'Invalid OTP. Please try again.', code: 'AUTH_004' });
      return;
    }

    if (!(await authDB.markOTPUsed(record.id, MAX_OTP_ATTEMPTS))) {
      res.status(400).json({ success: false, error: 'OTP no longer available. Please request a new one.', code: 'AUTH_003' });
      return;
    }

    if (purpose === 'verify' && type === 'email') {
      const user = await authDB.findUserByEmail(identifier);
      if (user) {
        await authDB.verifyUserEmail(user.id);
        const { accessToken } = await issueTokens(res, user);
        res.json({
          success: true,
          data: {
            accessToken,
            user: { id: user.id, fullName: user.fullName, email: user.email, role: user.role, isEmailVerified: true }
          },
          message: 'Email verified successfully.'
        });
        return;
      }
    }

    if (purpose === 'login') {
      const user = type === 'email'
        ? await authDB.findUserByEmail(identifier)
        : await authDB.findUserByMobile(identifier);

      if (!user) {
        res.status(404).json({ success: false, error: 'Account not found.', code: 'AUTH_001' });
        return;
      }

      const { accessToken } = await issueTokens(res, user);
      res.json({
        success: true,
        data: {
          accessToken,
          user: { id: user.id, fullName: user.fullName, email: user.email, role: user.role, isEmailVerified: user.isEmailVerified }
        }
      });
      return;
    }

    res.json({ success: true, message: 'OTP verified successfully.' });
  } catch (err: any) {
    console.error('[Auth] Verify OTP error:', err);
    res.status(500).json({ success: false, error: 'OTP verification failed.' });
  }
});

// POST /api/auth/refresh
router.post('/refresh', async (req: Request, res: Response) => {
  const token = req.cookies?.refreshToken;

  if (!token) {
    res.status(401).json({ success: false, error: 'No refresh token.', code: 'AUTH_MISSING_TOKEN' });
    return;
  }

  try {
    const payload = verifyRefreshToken(token);

    const session = await authDB.findSession(payload.userId, payload.sessionId);
    if (!session) {
      res.clearCookie('refreshToken');
      res.status(401).json({ success: false, error: 'Session expired. Please login again.', code: 'AUTH_SESSION_EXPIRED' });
      return;
    }

    const user = await authDB.findUserById(payload.userId);
    if (!user || !user.isActive) {
      res.clearCookie('refreshToken');
      res.status(401).json({ success: false, error: 'Account not found or suspended.', code: 'AUTH_001' });
      return;
    }

    await authDB.deleteSession(payload.sessionId);
    const { accessToken } = await issueTokens(res, user);

    res.json({
      success: true,
      data: {
        accessToken,
        user: { id: user.id, fullName: user.fullName, email: user.email, role: user.role, isEmailVerified: user.isEmailVerified, avatarUrl: user.avatarUrl }
      }
    });
  } catch (err) {
    res.clearCookie('refreshToken');
    res.status(401).json({ success: false, error: 'Invalid or expired refresh token.', code: 'AUTH_INVALID_TOKEN' });
  }
});

// POST /api/auth/logout
router.post('/logout', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    if (req.user?.sessionId) {
      await authDB.deleteSession(req.user.sessionId);
    }
    res.clearCookie('refreshToken');
    res.json({ success: true, message: 'Logged out successfully.' });
  } catch (err) {
    res.clearCookie('refreshToken');
    res.json({ success: true, message: 'Logged out.' });
  }
});

// GET /api/auth/me
router.get('/me', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    // Handle admin master key case - return admin user info directly
    if (req.user?.userId === 'admin-master') {
      res.json({
        success: true,
        data: {
          id: 'admin-master',
          fullName: 'System Administrator',
          email: 'admin@twelveedu.com',
          mobile: null,
          role: 'admin',
          avatarUrl: null,
          isEmailVerified: true,
          targetExam: null,
          createdAt: new Date().toISOString()
        }
      });
      return;
    }

    const user = await authDB.findUserById(req.user!.userId);
    if (!user) {
      res.status(404).json({ success: false, error: 'User not found.' });
      return;
    }

    res.json({
      success: true,
      data: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        mobile: user.mobile,
        role: user.role,
        avatarUrl: user.avatarUrl,
        isEmailVerified: user.isEmailVerified,
        targetExam: user.targetExam,
        createdAt: user.createdAt
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to fetch profile.' });
  }
});

// GET /api/auth/profile - Get user profile
router.get('/profile', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const user = await authDB.findUserById(req.user!.userId);
    if (!user) {
      res.status(404).json({ success: false, error: 'User not found' });
      return;
    }

    const { passwordHash, ...userWithoutPassword } = user;
    res.json({
      success: true,
      data: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        mobile: user.mobile,
        role: req.user!.role,
        avatarUrl: user.avatarUrl,
        targetExam: user.targetExam || '',
        isEmailVerified: user.isEmailVerified,
        isActive: user.isActive,
        isSuperAdmin: req.user!.isSuperAdmin === true,
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: 'Failed to fetch profile.' });
  }
});

// PUT /api/auth/profile
router.put('/profile', authenticate, async (req: AuthRequest, res: Response) => {
  const { fullName, email, mobile, state, district, targetExam, avatarUrl } = req.body;
  if (!fullName) {
    res.status(400).json({ success: false, error: 'Full name is required.' });
    return;
  }

  try {
    await authDB.updateProfile(req.user!.userId, { fullName, email, mobile, state, district, targetExam, avatarUrl });
    res.json({ success: true, message: 'Profile updated successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to update profile.' });
  }
});

// POST /api/auth/forgot-password
router.post('/forgot-password', authLimiter, async (req: Request, res: Response) => {
  const { email } = req.body;
  if (!email) {
    res.status(400).json({ success: false, error: 'Email is required.' });
    return;
  }

  try {
    const user = await authDB.findUserByEmail(email);
    if (user) {
      const otp = generateOTP();
      const otpHash = await hashOTP(otp);
      await authDB.createOTP(email, 'email', otpHash, 'reset', otpExpiry());
      try {
        await sendOTPEmail(email, otp, 'reset', user.fullName);
      } catch (mailErr: any) {
        console.warn('[OTP] Reset email delivery failed:', mailErr?.message || mailErr);
      }
    }

    res.json({ success: true, message: 'If that email exists, a reset OTP has been sent.' });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Request failed.' });
  }
});

// POST /api/auth/reset-password
router.post('/reset-password', authLimiter, async (req: Request, res: Response) => {
  const parsed = ResetPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: parsed.error.issues[0].message });
    return;
  }

  const { email, otp, newPassword } = parsed.data;

  try {
    const record = await authDB.getLatestOTP(email, 'email', 'reset');
    if (!record || record.usedAt || record.isExpired) {
      res.status(400).json({ success: false, error: 'OTP invalid or expired.', code: 'AUTH_003' });
      return;
    }

    const valid = await verifyOTPHash(otp, record.otpHash);
    if (!valid) {
      await authDB.incrementOTPAttempts(record.id);
      res.status(400).json({ success: false, error: 'Invalid OTP.', code: 'AUTH_004' });
      return;
    }

    if (!(await authDB.markOTPUsed(record.id, MAX_OTP_ATTEMPTS))) {
      res.status(400).json({ success: false, error: 'OTP invalid or expired.', code: 'AUTH_003' });
      return;
    }

    const user = await authDB.findUserByEmail(email);
    if (!user) {
      res.status(404).json({ success: false, error: 'Account not found.' });
      return;
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    await authDB.updatePassword(user.id, passwordHash);
    await authDB.deleteAllUserSessions(user.id);

    res.json({ success: true, message: 'Password reset successfully. Please login.' });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Password reset failed.' });
  }
});

// User administration: admins only, limited to their own organization
// GET /api/auth/users
router.get('/users', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const list = await authDB.getUsersWithEnrollments(orgOf(req));
    res.json(list);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/auth/users/:id/status
router.put('/users/:id/status', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const { isActive } = req.body;
  try {
    const { failure } = await loadManagedUser(req, id);
    if (failure) {
      res.status(failure.status).json(failure.body);
      return;
    }
    const ok = await authDB.updateUserActiveStatus(id, isActive);
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/auth/users/:id/role
router.put('/users/:id/role', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const { role } = req.body;
  if (!['student', 'faculty', 'admin'].includes(role)) {
    res.status(400).json({ success: false, error: 'Invalid role' });
    return;
  }
  try {
    const { failure } = await loadManagedUser(req, id);
    if (failure) {
      res.status(failure.status).json(failure.body);
      return;
    }
    await authDB.updateUserRole(id, role);
    res.json({ success: true, message: `Role updated to ${role}` });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/auth/users/:id
router.delete('/users/:id', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  try {
    const { failure } = await loadManagedUser(req, id);
    if (failure) {
      res.status(failure.status).json(failure.body);
      return;
    }
    const ok = await authDB.deleteUser(id);
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/auth/my-organization - Returns current authenticated user's organization branding (for student/faculty/admin UIs)
router.get('/my-organization', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const orgId = req.user?.organizationId || 'default-org';
    const result = await pool.query(
      `SELECT id, name, slug, logo_url AS "logoUrl",
              COALESCE(primary_color, '#2563EB') AS "primaryColor",
              COALESCE(theme_preset, 'midnight') AS "themePreset",
              support_email AS "supportEmail"
       FROM organizations
       WHERE id = $1 AND is_active = true
       LIMIT 1`,
      [orgId]
    );
    if (!result.rows[0]) {
      res.status(404).json({ success: false, error: 'Organization not found.' });
      return;
    }
    res.json({ success: true, data: result.rows[0] });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
