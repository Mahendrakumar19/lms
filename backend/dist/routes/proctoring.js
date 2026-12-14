"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const auth_1 = require("../middleware/auth");
const role_1 = require("../middleware/role");
const dbPostgres_1 = require("../dbPostgres");
const uuid_1 = require("uuid");
const router = (0, express_1.Router)();
// Normalize Express 5 params
const param = (v) => (Array.isArray(v) ? v[0] : v);
// ============================================
// PROCTORING ENDPOINTS
// ============================================
// POST /api/proctoring/initialize - Initialize proctoring session (before exam starts)
// Called when student clicks "Start Exam" - sets up exam_session and validates SEB/camera
router.post('/initialize', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    try {
        const { quizId, attemptId } = req.body; // attemptId for resume, optional
        if (!quizId) {
            res.status(400).json({ success: false, error: 'quizId required' });
            return;
        }
        // Check proctoring enabled
        const proctoringEnabled = await dbPostgres_1.systemDB.getSettingValue('exam.proctoring.enabled', true);
        if (!proctoringEnabled) {
            // Proctoring disabled - allow without camera
            return res.json({
                success: true,
                data: { proctoringRequired: false, sebRequired: false }
            });
        }
        // Check SEB requirement
        const sebEnabled = await dbPostgres_1.systemDB.getSettingValue('exam.security.seb.enabled', false);
        const forceCamera = await dbPostgres_1.systemDB.getSettingValue('exam.proctoring.force_camera', true);
        // Get quiz details
        const quiz = await dbPostgres_1.lmsDB.getQuizById(quizId);
        if (!quiz) {
            res.status(404).json({ success: false, error: 'Quiz not found' });
            return;
        }
        // Check if student is enrolled
        const enrolled = await dbPostgres_1.lmsDB.isEnrolled(req.user.userId, quiz.course_id);
        if (!enrolled) {
            res.status(403).json({ success: false, error: 'Not enrolled' });
            return;
        }
        // Get SEB config for this exam
        const sebConfigs = await dbPostgres_1.examSecurityDB.getSebConfigs(quizId);
        const sebConfig = sebConfigs[0]; // First matching config
        // Check session binding requirement
        const sessionBindingEnabled = await dbPostgres_1.systemDB.getSettingValue('exam.security.session_binding.enabled', false);
        const allowReentry = await dbPostgres_1.systemDB.getSettingValue('exam.security.session_binding.allow_reentry', false);
        const maxDevices = await dbPostgres_1.systemDB.getSettingValue('exam.security.session_binding.max_devices', 1);
        // If resuming, check existing session
        if (attemptId && sessionBindingEnabled && allowReentry) {
            const existingSession = await dbPostgres_1.examSecurityDB.getExamSessionByAttempt(attemptId);
            if (existingSession && existingSession.status === 'active') {
                return res.json({
                    success: true,
                    data: {
                        proctoringRequired: true,
                        sebRequired: sebEnabled,
                        sebConfig: sebConfig ? {
                            browserExamKey: sebConfig.browser_exam_key,
                            allowedDomains: sebConfig.allowed_domains,
                            blockedUrls: sebConfig.blocked_urls,
                            forceFullscreen: sebConfig.force_fullscreen,
                            disableDevTools: sebConfig.disable_dev_tools,
                            disablePrintScreen: sebConfig.disable_print_screen,
                            disableClipboard: sebConfig.disable_clipboard,
                            disableTaskSwitcher: sebConfig.disable_task_switcher,
                            requireCamera: sebConfig.require_camera
                        } : null,
                        sessionBinding: {
                            enabled: true,
                            fingerprint: existingSession.fingerprint_hash,
                            allowReentry: true
                        },
                        forceCamera,
                        minFaceConfidence: await dbPostgres_1.systemDB.getSettingValue('exam.proctoring.min_face_confidence', 0.05),
                        resume: true
                    }
                });
            }
        }
        // New session - generate device fingerprint challenge
        const challenge = (0, uuid_1.v4)(); // Client will sign this with fingerprint
        res.json({
            success: true,
            data: {
                proctoringRequired: true,
                sebRequired: sebEnabled,
                sebConfig: sebConfig ? {
                    browserExamKey: sebConfig.browser_exam_key,
                    allowedDomains: sebConfig.allowed_domains,
                    blockedUrls: sebConfig.blocked_urls,
                    forceFullscreen: sebConfig.force_fullscreen,
                    disableDevTools: sebConfig.disable_dev_tools,
                    disablePrintScreen: sebConfig.disable_print_screen,
                    disableClipboard: sebConfig.disable_clipboard,
                    disableTaskSwitcher: sebConfig.disable_task_switcher,
                    requireCamera: sebConfig.require_camera
                } : null,
                sessionBinding: {
                    enabled: sessionBindingEnabled,
                    challenge,
                    maxDevices
                },
                forceCamera,
                minFaceConfidence: await dbPostgres_1.systemDB.getSettingValue('exam.proctoring.min_face_confidence', 0.05),
                resume: false
            }
        });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/proctoring/start - Start proctored exam session with device fingerprint
const startProctoringSchema = zod_1.z.object({
    quizId: zod_1.z.string().uuid(),
    attemptId: zod_1.z.string().uuid().optional(),
    fingerprint: zod_1.z.object({
        hash: zod_1.z.string().length(64), // SHA-256 hex
        userAgent: zod_1.z.string(),
        screenResolution: zod_1.z.string().optional(),
        timezone: zod_1.z.string().optional(),
        language: zod_1.z.string().optional(),
        canvasFingerprint: zod_1.z.string().optional(),
        webglFingerprint: zod_1.z.string().optional(),
        audioFingerprint: zod_1.z.string().optional()
    }),
    sebClientHash: zod_1.z.string().optional(),
    sebBrowserExamKey: zod_1.z.string().optional(),
    cameraGranted: zod_1.z.boolean(),
    micGranted: zod_1.z.boolean().optional()
});
router.post('/start', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    try {
        const parsed = startProctoringSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, error: 'Invalid request', details: parsed.error.flatten() });
            return;
        }
        const { quizId, attemptId, fingerprint, sebClientHash, sebBrowserExamKey, cameraGranted, micGranted } = parsed.data;
        // Check force camera
        const forceCamera = await dbPostgres_1.systemDB.getSettingValue('exam.proctoring.force_camera', true);
        if (forceCamera && !cameraGranted) {
            res.status(400).json({
                success: false,
                error: 'Camera access is required for this exam. Please allow camera permissions and try again.',
                code: 'CAMERA_REQUIRED'
            });
            return;
        }
        // Validate SEB if required
        const sebEnabled = await dbPostgres_1.systemDB.getSettingValue('exam.security.seb.enabled', false);
        if (sebEnabled && !sebBrowserExamKey) {
            res.status(400).json({
                success: false,
                error: 'Safe Exam Browser required. Please launch exam from SEB client.',
                code: 'SEB_REQUIRED'
            });
            return;
        }
        // Check session binding - prevent multiple devices
        const sessionBindingEnabled = await dbPostgres_1.systemDB.getSettingValue('exam.security.session_binding.enabled', false);
        const allowReentry = await dbPostgres_1.systemDB.getSettingValue('exam.security.session_binding.allow_reentry', false);
        const maxDevices = await dbPostgres_1.systemDB.getSettingValue('exam.security.session_binding.max_devices', 1);
        if (sessionBindingEnabled) {
            // Check existing sessions for this user/exam
            const existingSessions = await dbPostgres_1.examSecurityDB.getProctorAuditLogsByExam(quizId); // Reusing for now
            // In production: query exam_sessions table directly for this user+exam
            if (!allowReentry) {
                // Check if any active session exists
                // For now, skip - would need direct query
            }
        }
        // VPN/Proxy detection
        const blockVpn = await dbPostgres_1.systemDB.getSettingValue('exam.security.block_vpn', false);
        const allowedCountries = await dbPostgres_1.systemDB.getSettingValue('exam.security.allowed_countries', ['IN']);
        // Get client IP (from headers or request)
        const clientIp = req.headers['x-forwarded-for'] || req.ip || '';
        // In production: use IP geolocation service to check VPN/proxy/country
        // Create exam session
        const session = await dbPostgres_1.examSecurityDB.createExamSession({
            attemptId: attemptId || (0, uuid_1.v4)(),
            userId: req.user.userId,
            examId: quizId,
            fingerprintHash: fingerprint.hash,
            userAgent: fingerprint.userAgent,
            screenResolution: fingerprint.screenResolution,
            timezone: fingerprint.timezone,
            language: fingerprint.language,
            sebClientHash,
            sebBrowserExamKey,
            sebValidated: sebEnabled && !!sebBrowserExamKey,
            ipAddress: clientIp,
            ipCountry: 'IN', // Would be from geolocation
            ipRegion: 'Bihar',
            isVpn: false, // Would be from VPN detection service
            isProxy: false
        });
        // Log initial proctor event
        await dbPostgres_1.examSecurityDB.logProctorEvent({
            attemptId: session.attemptId,
            userId: req.user.userId,
            examId: quizId,
            eventType: 'session_start',
            severity: 'info',
            message: 'Exam session started',
            metadata: {
                fingerprint: fingerprint.hash,
                sebValidated: session.sebValidated,
                cameraGranted,
                micGranted,
                ip: clientIp
            }
        });
        res.json({
            success: true,
            data: {
                sessionId: session.id,
                attemptId: session.attemptId,
                sebValidated: session.sebValidated,
                message: 'Proctoring session started successfully'
            }
        });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/proctoring/event - Log proctoring event (called from frontend during exam)
const logEventSchema = zod_1.z.object({
    attemptId: zod_1.z.string().uuid(),
    eventType: zod_1.z.enum([
        'face_lost', 'face_returned', 'tab_switch', 'fullscreen_exit',
        'camera_blocked', 'violation', 'auto_submit', 'manual_submit',
        'warning_shown', 'multiple_faces', 'looking_away', 'devtools_opened',
        'copy_paste', 'right_click', 'network_disconnect', 'network_reconnect'
    ]),
    severity: zod_1.z.enum(['info', 'warning', 'critical']).default('info'),
    message: zod_1.z.string().min(1).max(500),
    violationCountAtEvent: zod_1.z.number().int().optional(),
    timeElapsedSeconds: zod_1.z.number().int().optional(),
    metadata: zod_1.z.any().optional()
});
router.post('/event', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    try {
        const parsed = logEventSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, error: 'Invalid event', details: parsed.error.flatten() });
            return;
        }
        const { attemptId, ...eventData } = parsed.data;
        // Verify attempt belongs to this user - check exam_sessions table (attempt created at session start)
        const session = await dbPostgres_1.examSecurityDB.getExamSessionByAttempt(attemptId);
        if (!session || session.user_id !== req.user.userId) {
            res.status(403).json({ success: false, error: 'Unauthorized' });
            return;
        }
        const examId = session.exam_id;
        // Log to immutable audit log
        const log = await dbPostgres_1.examSecurityDB.logProctorEvent({
            attemptId,
            userId: req.user.userId,
            examId,
            ...eventData
        });
        // Update exam session violation count if needed
        if (eventData.eventType === 'violation' || eventData.eventType === 'auto_submit') {
            const session = await dbPostgres_1.examSecurityDB.getExamSessionByAttempt(attemptId);
            if (session) {
                const newViolationCount = (eventData.violationCountAtEvent || 0);
                await dbPostgres_1.examSecurityDB.updateExamSession(session.id, {
                    violationCount: newViolationCount,
                    status: eventData.eventType === 'auto_submit' ? 'terminated' : 'active',
                    terminationReason: eventData.eventType === 'auto_submit' ? eventData.message : undefined
                });
            }
        }
        // Check for auto-submit threshold
        const maxViolations = 3;
        if ((eventData.violationCountAtEvent || 0) >= maxViolations) {
            // Frontend should handle auto-submit, but we log it
            await dbPostgres_1.examSecurityDB.logProctorEvent({
                attemptId,
                userId: req.user.userId,
                examId,
                eventType: 'auto_submit',
                severity: 'critical',
                message: `Auto-submit triggered: ${maxViolations} violations reached`,
                violationCountAtEvent: eventData.violationCountAtEvent,
                timeElapsedSeconds: eventData.timeElapsedSeconds
            });
        }
        res.json({ success: true, data: log });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/proctoring/question-paper/:quizId - Decrypt and serve question paper (at exam start time)
router.get('/question-paper/:quizId', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    try {
        const quizId = param(req.params.quizId);
        const quiz = await dbPostgres_1.lmsDB.getQuizById(quizId);
        if (!quiz) {
            res.status(404).json({ success: false, error: 'Quiz not found' });
            return;
        }
        // Check enrollment
        const enrolled = await dbPostgres_1.lmsDB.isEnrolled(req.user.userId, quiz.course_id);
        if (!enrolled) {
            res.status(403).json({ success: false, error: 'Not enrolled' });
            return;
        }
        // Get encrypted question paper
        const paper = await dbPostgres_1.examSecurityDB.getQuestionPaper(quiz.course_id);
        if (!paper) {
            // No encrypted paper - fall back to regular questions
            res.json({ success: true, data: { encrypted: false } });
            return;
        }
        // Check time window
        const now = new Date();
        if (paper.decryptable_after && new Date(paper.decryptable_after) > now) {
            res.status(403).json({
                success: false,
                error: 'Exam has not started yet',
                code: 'EXAM_NOT_STARTED',
                unlockTime: paper.decryptable_after
            });
            return;
        }
        if (paper.decryptable_until && new Date(paper.decryptable_until) < now) {
            res.status(403).json({
                success: false,
                error: 'Exam has ended',
                code: 'EXAM_ENDED'
            });
            return;
        }
        // Check if paper is activated
        if (!paper.activated_at) {
            res.status(403).json({
                success: false,
                error: 'Question paper not activated by admin',
                code: 'PAPER_NOT_ACTIVATED'
            });
            return;
        }
        // Decrypt questions (in production, use KMS)
        // For now, simulate decryption
        const crypto = await Promise.resolve().then(() => __importStar(require('crypto')));
        const algorithm = paper.encryption_alg || 'aes-256-gcm';
        const kmsKeyId = paper.encryption_key_id;
        const key = crypto.scryptSync(kmsKeyId, 'salt', 32);
        const decipher = crypto.createDecipheriv(algorithm, key, paper.iv);
        decipher.setAuthTag(paper.auth_tag);
        let decrypted = decipher.update(paper.encrypted_questions, undefined, 'utf8');
        decrypted += decipher.final('utf8');
        // Verify integrity
        const contentHash = crypto.createHash('sha256').update(decrypted).digest('hex');
        if (contentHash !== paper.content_hash) {
            // Log integrity violation
            await dbPostgres_1.examSecurityDB.logProctorEvent({
                attemptId: (0, uuid_1.v4)(), // No attempt yet
                userId: req.user.userId,
                examId: quiz.course_id,
                eventType: 'violation',
                severity: 'critical',
                message: 'Question paper integrity check failed - possible tampering',
                metadata: { expectedHash: paper.content_hash, actualHash: contentHash }
            });
            res.status(500).json({ success: false, error: 'Question paper integrity verification failed' });
            return;
        }
        const questions = JSON.parse(decrypted);
        // Log paper access
        await dbPostgres_1.examSecurityDB.logProctorEvent({
            attemptId: (0, uuid_1.v4)(),
            userId: req.user.userId,
            examId: quiz.course_id,
            eventType: 'paper_accessed',
            severity: 'info',
            message: 'Question paper decrypted and served',
            metadata: { paperVersion: paper.version }
        });
        res.json({
            success: true,
            data: {
                encrypted: true,
                questions,
                paperVersion: paper.version
            }
        });
    }
    catch (err) {
        console.error('Question paper decryption error:', err);
        res.status(500).json({ success: false, error: 'Failed to decrypt question paper' });
    }
});
// GET /api/proctoring/verify-chain/:attemptId - Verify audit chain integrity (admin)
router.get('/verify-chain/:attemptId', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const attemptId = param(req.params.attemptId);
        const verification = await dbPostgres_1.examSecurityDB.verifyAuditChain(attemptId);
        const allValid = verification.every((v) => v.is_valid);
        res.json({ success: true, data: { allValid, details: verification } });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/proctoring/end - End proctoring session
router.post('/end', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    try {
        const { attemptId, reason } = req.body;
        const session = await dbPostgres_1.examSecurityDB.getExamSessionByAttempt(attemptId);
        if (!session || session.user_id !== req.user.userId) {
            res.status(403).json({ success: false, error: 'Unauthorized' });
            return;
        }
        await dbPostgres_1.examSecurityDB.endExamSession(session.id, 'completed', reason || 'Exam completed normally');
        await dbPostgres_1.examSecurityDB.logProctorEvent({
            attemptId,
            userId: req.user.userId,
            examId: session.exam_id,
            eventType: 'manual_submit',
            severity: 'info',
            message: 'Exam submitted by student',
            metadata: { reason }
        });
        res.json({ success: true, message: 'Session ended' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
exports.default = router;
