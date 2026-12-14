"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const zod_1 = require("zod");
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const auth_1 = require("../middleware/auth");
const jwt_1 = require("../services/jwt");
const otp_1 = require("../services/otp");
const email_1 = require("../services/email");
const dbPostgres_1 = require("../dbPostgres");
const router = (0, express_1.Router)();
const authLimiter = (0, express_rate_limit_1.default)({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: { success: false, error: 'Too many attempts. Please wait 15 minutes.', code: 'RATE_LIMIT' },
    standardHeaders: true,
    legacyHeaders: false,
});
const otpLimiter = (0, express_rate_limit_1.default)({
    windowMs: 10 * 60 * 1000,
    max: 3,
    message: { success: false, error: 'Too many OTP requests. Please wait 10 minutes.', code: 'RATE_LIMIT' },
});
const RegisterSchema = zod_1.z.object({
    fullName: zod_1.z.string().min(2, 'Name too short').max(100),
    email: zod_1.z.string().email('Invalid email address'),
    mobile: zod_1.z.string().regex(/^[6-9]\d{9}$/, 'Invalid Indian mobile number'),
    password: zod_1.z.string().min(8, 'Password must be at least 8 characters'),
    targetExam: zod_1.z.string().optional()
});
const LoginSchema = zod_1.z.object({
    email: zod_1.z.string().email(),
    password: zod_1.z.string().min(1)
});
const OTPRequestSchema = zod_1.z.object({
    identifier: zod_1.z.string().min(1),
    type: zod_1.z.enum(['email', 'mobile']),
    purpose: zod_1.z.enum(['login', 'register', 'reset', 'verify'])
});
const OTPVerifySchema = zod_1.z.object({
    identifier: zod_1.z.string().min(1),
    type: zod_1.z.enum(['email', 'mobile']),
    otp: zod_1.z.string().length(6),
    purpose: zod_1.z.enum(['login', 'register', 'reset', 'verify'])
});
const ResetPasswordSchema = zod_1.z.object({
    email: zod_1.z.string().email(),
    otp: zod_1.z.string().length(6),
    newPassword: zod_1.z.string().min(8)
});
function cookieOptions() {
    const isProd = process.env.NODE_ENV === 'production';
    return {
        httpOnly: true,
        secure: isProd,
        sameSite: isProd ? 'none' : 'lax',
        maxAge: 30 * 24 * 60 * 60 * 1000
    };
}
async function issueTokens(res, user) {
    const sessionId = (0, jwt_1.generateSessionId)();
    const payload = {
        userId: user.id,
        email: user.email,
        role: user.role,
        sessionId
    };
    const accessToken = (0, jwt_1.signAccessToken)(payload);
    const refreshToken = (0, jwt_1.signRefreshToken)(payload);
    await dbPostgres_1.authDB.createSession(user.id, sessionId, refreshToken, (0, jwt_1.refreshTokenExpiry)());
    res.cookie('refreshToken', refreshToken, cookieOptions());
    return { accessToken, sessionId };
}
// POST /api/auth/register
router.post('/register', authLimiter, async (req, res) => {
    const parsed = RegisterSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ success: false, error: parsed.error.issues[0].message });
        return;
    }
    const { fullName, email, mobile, password, targetExam } = parsed.data;
    try {
        const existing = await dbPostgres_1.authDB.findUserByEmail(email);
        if (existing) {
            res.status(409).json({ success: false, error: 'An account with this email already exists.', code: 'EMAIL_TAKEN' });
            return;
        }
        const existingMobile = await dbPostgres_1.authDB.findUserByMobile(mobile);
        if (existingMobile) {
            res.status(409).json({ success: false, error: 'An account with this mobile number already exists.', code: 'MOBILE_TAKEN' });
            return;
        }
        const passwordHash = await bcryptjs_1.default.hash(password, 12);
        const user = await dbPostgres_1.authDB.createUser({
            fullName,
            email: email.toLowerCase(),
            mobile,
            passwordHash,
            role: 'student',
            targetExam: targetExam || '',
            isEmailVerified: false,
            isActive: true
        });
        const otp = (0, otp_1.generateOTP)();
        const otpHash = await (0, otp_1.hashOTP)(otp);
        await dbPostgres_1.authDB.createOTP(email, 'email', otpHash, 'verify', (0, otp_1.otpExpiry)());
        try {
            await (0, email_1.sendOTPEmail)(email, otp, 'register', fullName);
        }
        catch (mailErr) {
            console.warn('[OTP] Registration email delivery failed:', mailErr?.message || mailErr);
        }
        const mappedUser = {
            id: user.id,
            fullName: user.fullName,
            email: user.email,
            role: user.role,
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
    }
    catch (err) {
        console.error('[Auth] Register error:', err);
        res.status(500).json({ success: false, error: 'Registration failed. Please try again.' });
    }
});
// POST /api/auth/login
router.post('/login', authLimiter, async (req, res) => {
    const parsed = LoginSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ success: false, error: 'Invalid email or password format.' });
        return;
    }
    const { email, password } = parsed.data;
    try {
        const user = await dbPostgres_1.authDB.findUserByEmail(email);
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
        const passwordMatch = await bcryptjs_1.default.compare(password, user.passwordHash);
        if (!passwordMatch) {
            res.status(401).json({ success: false, error: 'Invalid email or password.', code: 'AUTH_001' });
            return;
        }
        await dbPostgres_1.authDB.updateLastLogin(user.id);
        const mappedUser = {
            id: user.id,
            fullName: user.fullName,
            email: user.email,
            role: user.role,
            passwordHash: user.passwordHash,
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
    }
    catch (err) {
        console.error('[Auth] Login error:', err);
        res.status(500).json({ success: false, error: 'Login failed. Please try again.' });
    }
});
// POST /api/auth/send-otp
router.post('/send-otp', otpLimiter, async (req, res) => {
    const parsed = OTPRequestSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ success: false, error: parsed.error.issues[0].message });
        return;
    }
    const { identifier, type, purpose } = parsed.data;
    try {
        if (purpose === 'register') {
            if (type === 'email') {
                const existing = await dbPostgres_1.authDB.findUserByEmail(identifier);
                if (existing) {
                    res.status(409).json({ success: false, error: 'An account with this email already exists.', code: 'EMAIL_TAKEN' });
                    return;
                }
            }
            else {
                const existing = await dbPostgres_1.authDB.findUserByMobile(identifier);
                if (existing) {
                    res.status(409).json({ success: false, error: 'An account with this mobile number already exists.', code: 'MOBILE_TAKEN' });
                    return;
                }
            }
        }
        const otp = (0, otp_1.generateOTP)();
        const otpHash = await (0, otp_1.hashOTP)(otp);
        await dbPostgres_1.authDB.createOTP(identifier, type, otpHash, purpose, (0, otp_1.otpExpiry)());
        if (type === 'email') {
            try {
                await (0, email_1.sendOTPEmail)(identifier, otp, purpose);
            }
            catch (mailErr) {
                console.warn(`[OTP] Email delivery failed for purpose ${purpose}:`, mailErr?.message || mailErr);
            }
        }
        else {
            console.log(`[OTP] ${purpose} OTP for ${identifier}: ${otp}`);
        }
        res.json({ success: true, message: `OTP sent to your ${type}.` });
    }
    catch (err) {
        console.error('[Auth] Send OTP error:', err);
        res.status(500).json({ success: false, error: 'Failed to send OTP.' });
    }
});
// POST /api/auth/verify-otp
router.post('/verify-otp', authLimiter, async (req, res) => {
    const parsed = OTPVerifySchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ success: false, error: parsed.error.issues[0].message });
        return;
    }
    const { identifier, type, otp, purpose } = parsed.data;
    try {
        const record = await dbPostgres_1.authDB.getLatestOTP(identifier, type, purpose);
        if (!record) {
            res.status(400).json({ success: false, error: 'No OTP found. Please request a new one.', code: 'AUTH_003' });
            return;
        }
        if (record.usedAt) {
            res.status(400).json({ success: false, error: 'OTP already used. Please request a new one.', code: 'AUTH_003' });
            return;
        }
        if (new Date() > new Date(record.expiresAt)) {
            res.status(400).json({ success: false, error: 'OTP expired. Please request a new one.', code: 'AUTH_003' });
            return;
        }
        if (record.attempts >= otp_1.MAX_OTP_ATTEMPTS) {
            res.status(429).json({ success: false, error: 'Too many failed OTP attempts. Request a new OTP.', code: 'AUTH_002' });
            return;
        }
        const valid = await (0, otp_1.verifyOTPHash)(otp, record.otpHash);
        if (!valid) {
            await dbPostgres_1.authDB.incrementOTPAttempts(record.id);
            res.status(400).json({ success: false, error: 'Invalid OTP. Please try again.', code: 'AUTH_004' });
            return;
        }
        await dbPostgres_1.authDB.markOTPUsed(record.id);
        if (purpose === 'verify' && type === 'email') {
            const user = await dbPostgres_1.authDB.findUserByEmail(identifier);
            if (user) {
                await dbPostgres_1.authDB.verifyUserEmail(user.id);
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
                ? await dbPostgres_1.authDB.findUserByEmail(identifier)
                : await dbPostgres_1.authDB.findUserByMobile(identifier);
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
    }
    catch (err) {
        console.error('[Auth] Verify OTP error:', err);
        res.status(500).json({ success: false, error: 'OTP verification failed.' });
    }
});
// POST /api/auth/refresh
router.post('/refresh', async (req, res) => {
    const token = req.cookies?.refreshToken;
    if (!token) {
        res.status(401).json({ success: false, error: 'No refresh token.', code: 'AUTH_MISSING_TOKEN' });
        return;
    }
    try {
        const payload = (0, jwt_1.verifyRefreshToken)(token);
        const session = await dbPostgres_1.authDB.findSession(payload.userId, payload.sessionId);
        if (!session) {
            res.clearCookie('refreshToken');
            res.status(401).json({ success: false, error: 'Session expired. Please login again.', code: 'AUTH_SESSION_EXPIRED' });
            return;
        }
        const user = await dbPostgres_1.authDB.findUserById(payload.userId);
        if (!user || !user.isActive) {
            res.clearCookie('refreshToken');
            res.status(401).json({ success: false, error: 'Account not found or suspended.', code: 'AUTH_001' });
            return;
        }
        await dbPostgres_1.authDB.deleteSession(payload.sessionId);
        const { accessToken } = await issueTokens(res, user);
        res.json({
            success: true,
            data: {
                accessToken,
                user: { id: user.id, fullName: user.fullName, email: user.email, role: user.role, isEmailVerified: user.isEmailVerified, avatarUrl: user.avatarUrl }
            }
        });
    }
    catch (err) {
        res.clearCookie('refreshToken');
        res.status(401).json({ success: false, error: 'Invalid or expired refresh token.', code: 'AUTH_INVALID_TOKEN' });
    }
});
// POST /api/auth/logout
router.post('/logout', auth_1.authenticate, async (req, res) => {
    try {
        if (req.user?.sessionId) {
            await dbPostgres_1.authDB.deleteSession(req.user.sessionId);
        }
        res.clearCookie('refreshToken');
        res.json({ success: true, message: 'Logged out successfully.' });
    }
    catch (err) {
        res.clearCookie('refreshToken');
        res.json({ success: true, message: 'Logged out.' });
    }
});
// GET /api/auth/me
router.get('/me', auth_1.authenticate, async (req, res) => {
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
        const user = await dbPostgres_1.authDB.findUserById(req.user.userId);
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
    }
    catch (err) {
        res.status(500).json({ success: false, error: 'Failed to fetch profile.' });
    }
});
// GET /api/auth/profile - Get user profile
router.get('/profile', auth_1.authenticate, async (req, res) => {
    try {
        const user = await dbPostgres_1.authDB.findUserById(req.user.userId);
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
                role: user.role,
                avatarUrl: user.avatarUrl,
                targetExam: user.targetExam || '',
                isEmailVerified: user.isEmailVerified,
                isActive: user.isActive,
            }
        });
    }
    catch (err) {
        res.status(500).json({ success: false, error: 'Failed to fetch profile.' });
    }
});
// PUT /api/auth/profile
router.put('/profile', auth_1.authenticate, async (req, res) => {
    const { fullName, email, mobile, state, district, targetExam, avatarUrl } = req.body;
    if (!fullName) {
        res.status(400).json({ success: false, error: 'Full name is required.' });
        return;
    }
    try {
        await dbPostgres_1.authDB.updateProfile(req.user.userId, { fullName, email, mobile, state, district, targetExam, avatarUrl });
        res.json({ success: true, message: 'Profile updated successfully.' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: 'Failed to update profile.' });
    }
});
// POST /api/auth/forgot-password
router.post('/forgot-password', authLimiter, async (req, res) => {
    const { email } = req.body;
    if (!email) {
        res.status(400).json({ success: false, error: 'Email is required.' });
        return;
    }
    try {
        const user = await dbPostgres_1.authDB.findUserByEmail(email);
        if (user) {
            const otp = (0, otp_1.generateOTP)();
            const otpHash = await (0, otp_1.hashOTP)(otp);
            await dbPostgres_1.authDB.createOTP(email, 'email', otpHash, 'reset', (0, otp_1.otpExpiry)());
            try {
                await (0, email_1.sendOTPEmail)(email, otp, 'reset', user.fullName);
            }
            catch (mailErr) {
                console.warn('[OTP] Reset email delivery failed:', mailErr?.message || mailErr);
            }
        }
        res.json({ success: true, message: 'If that email exists, a reset OTP has been sent.' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: 'Request failed.' });
    }
});
// POST /api/auth/reset-password
router.post('/reset-password', authLimiter, async (req, res) => {
    const parsed = ResetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ success: false, error: parsed.error.issues[0].message });
        return;
    }
    const { email, otp, newPassword } = parsed.data;
    try {
        const record = await dbPostgres_1.authDB.getLatestOTP(email, 'email', 'reset');
        if (!record || record.usedAt || new Date() > new Date(record.expiresAt)) {
            res.status(400).json({ success: false, error: 'OTP invalid or expired.', code: 'AUTH_003' });
            return;
        }
        const valid = await (0, otp_1.verifyOTPHash)(otp, record.otpHash);
        if (!valid) {
            await dbPostgres_1.authDB.incrementOTPAttempts(record.id);
            res.status(400).json({ success: false, error: 'Invalid OTP.', code: 'AUTH_004' });
            return;
        }
        await dbPostgres_1.authDB.markOTPUsed(record.id);
        const user = await dbPostgres_1.authDB.findUserByEmail(email);
        if (!user) {
            res.status(404).json({ success: false, error: 'Account not found.' });
            return;
        }
        const passwordHash = await bcryptjs_1.default.hash(newPassword, 12);
        await dbPostgres_1.authDB.updatePassword(user.id, passwordHash);
        await dbPostgres_1.authDB.deleteAllUserSessions(user.id);
        res.json({ success: true, message: 'Password reset successfully. Please login.' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: 'Password reset failed.' });
    }
});
// GET /api/auth/users (admin)
router.get('/users', async (req, res) => {
    try {
        const list = await dbPostgres_1.authDB.getUsersWithEnrollments();
        res.json(list);
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// PUT /api/auth/users/:id/status
router.put('/users/:id/status', async (req, res) => {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const { isActive } = req.body;
    try {
        const ok = await dbPostgres_1.authDB.updateUserActiveStatus(id, isActive);
        res.json({ success: ok });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// PUT /api/auth/users/:id/role
router.put('/users/:id/role', async (req, res) => {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const { role } = req.body;
    if (!['student', 'faculty', 'admin'].includes(role)) {
        res.status(400).json({ success: false, error: 'Invalid role' });
        return;
    }
    try {
        const user = await dbPostgres_1.authDB.findUserById(id);
        if (!user) {
            res.status(404).json({ success: false, error: 'User not found' });
            return;
        }
        await dbPostgres_1.authDB.updateProfile(id, { role });
        res.json({ success: true, message: `Role updated to ${role}` });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// DELETE /api/auth/users/:id
router.delete('/users/:id', async (req, res) => {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    try {
        const ok = await dbPostgres_1.authDB.deleteUser(id);
        res.json({ success: ok });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
exports.default = router;
