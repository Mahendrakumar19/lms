"use strict";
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
// LIVE CLASS SCHEMAS
// ============================================
const LiveClassSchema = zod_1.z.object({
    courseId: zod_1.z.string().uuid(),
    title: zod_1.z.string().min(1, 'Title is required'),
    description: zod_1.z.string().optional(),
    startTime: zod_1.z.string().datetime(),
    endTime: zod_1.z.string().datetime(),
    instructorId: zod_1.z.string().uuid().optional(),
    meetingType: zod_1.z.enum(['zoom', 'teams', 'meet', 'custom', 'embedded']),
    meetingUrl: zod_1.z.string().url().optional(),
    meetingId: zod_1.z.string().optional(),
    meetingPassword: zod_1.z.string().optional(),
    maxParticipants: zod_1.z.number().int().min(1).max(10000).default(500),
    isRecordable: zod_1.z.boolean().default(true),
    isRecorded: zod_1.z.boolean().default(false),
    recordingUrl: zod_1.z.string().url().optional(),
    enableChat: zod_1.z.boolean().default(true),
    enableQna: zod_1.z.boolean().default(true),
    enablePolling: zod_1.z.boolean().default(false),
    breakoutRooms: zod_1.z.boolean().default(false),
    waitingRoom: zod_1.z.boolean().default(true),
    allowDownload: zod_1.z.boolean().default(false),
    notifications: zod_1.z.object({
        joinReminder: zod_1.z.boolean().default(true),
        startReminder: zod_1.z.boolean().default(true),
        endReminder: zod_1.z.boolean().default(true)
    }).default({ joinReminder: true, startReminder: true, endReminder: true }),
    tags: zod_1.z.array(zod_1.z.string()).optional(),
    isPublished: zod_1.z.boolean().default(false),
    accessLevel: zod_1.z.enum(['public', 'enrolled', 'specific_users']).default('enrolled'),
    allowedUserIds: zod_1.z.array(zod_1.z.string().uuid()).optional()
});
const ScheduleSchema = zod_1.z.object({
    liveClassId: zod_1.z.string().uuid(),
    startTime: zod_1.z.string().datetime(),
    endTime: zod_1.z.string().datetime()
});
// ============================================
// LIVE CLASS ENDPOINTS
// ============================================
// GET /api/lms/live-classes - Public list of published live classes
router.get('/live-classes', async (req, res) => {
    try {
        const { courseId, upcomingOnly = 'false', limit = '100', page = '1' } = req.query;
        const courses = await dbPostgres_1.lmsDB.getCourses(false);
        let liveClasses = [];
        if (courseId) {
            liveClasses = await dbPostgres_1.lmsDB.getLiveClassesByCourseId(courseId);
        }
        else {
            const pageNum = parseInt(page, 10);
            const limitNum = Math.min(parseInt(limit, 10), 100);
            for (const course of courses) {
                const courseClasses = await dbPostgres_1.lmsDB.getLiveClassesByCourseId(course.id);
                liveClasses.push(...courseClasses);
            }
            liveClasses = liveClasses.slice((pageNum - 1) * limitNum, pageNum * limitNum);
        }
        // Filter published and upcoming if requested
        const now = new Date().toISOString();
        const filtered = liveClasses.filter(lc => {
            if (!lc.isPublished && lc.isPublished !== 1)
                return false;
            if (upcomingOnly === 'true' && lc.startTime < now)
                return false;
            return true;
        });
        res.json({
            success: true,
            data: filtered,
            pagination: {
                page: parseInt(page, 10),
                limit: parseInt(limit, 10),
                total: liveClasses.length
            }
        });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/lms/live-classes/upcoming - Get upcoming live classes for enrolled courses
router.get('/live-classes/upcoming', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    try {
        const userId = req.user.userId;
        const now = new Date().toISOString();
        // Get user's enrolled courses
        const enrollments = await dbPostgres_1.lmsDB.getUserEnrollments(userId);
        const courseIds = enrollments.map(e => e.courseId);
        // Get live classes for enrolled courses
        const liveClasses = await dbPostgres_1.lmsDB.getLiveClassesByCourseIds(courseIds);
        // Filter upcoming and published
        const upcoming = liveClasses.filter(lc => {
            if (!lc.isPublished && lc.isPublished !== 1)
                return false;
            if (lc.startTime < now)
                return false;
            return true;
        });
        res.json({
            success: true,
            data: upcoming,
            count: upcoming.length
        });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/lms/live-classes/:id - Get single live class details
router.get('/live-classes/:id', async (req, res) => {
    try {
        const id = param(req.params.id);
        const liveClass = await dbPostgres_1.lmsDB.getLiveClassById(id);
        if (!liveClass) {
            res.status(404).json({ success: false, error: 'Live class not found.', code: 'LC_001' });
            return;
        }
        // Check if published or user is authorized
        if (!liveClass.isPublished && liveClass.isPublished !== 1) {
            res.status(404).json({ success: false, error: 'Live class not found.', code: 'LC_001' });
            return;
        }
        res.json({ success: true, data: liveClass });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/lms/live-classes - Admin/Faculty: Create a new live class
router.post('/live-classes', auth_1.authenticate, async (req, res) => {
    try {
        const parsed = LiveClassSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, error: parsed.error.issues[0].message });
            return;
        }
        const data = parsed.data;
        // Verify user has access to the course
        const user = req.user;
        const hasAccess = user.role === 'admin' ||
            user.role === 'faculty' ||
            await dbPostgres_1.lmsDB.isEnrolled(user.userId, data.courseId);
        if (!hasAccess && user.role !== 'admin' && user.role !== 'faculty') {
            res.status(403).json({ success: false, error: 'You do not have access to this course.', code: 'LC_403' });
            return;
        }
        const id = (0, uuid_1.v4)();
        const now = new Date().toISOString();
        const liveClass = await dbPostgres_1.lmsDB.createLiveClass({
            id,
            ...data,
            createdAt: now,
            updatedAt: now,
            createdById: user.userId
        });
        res.status(201).json({
            success: true,
            data: liveClass,
            message: 'Live class created successfully.'
        });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// PUT /api/lms/live-classes/:id - Update live class
router.put('/live-classes/:id', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const id = param(req.params.id);
        const parsed = LiveClassSchema.partial().safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, error: parsed.error.issues[0].message });
            return;
        }
        const liveClass = await dbPostgres_1.lmsDB.updateLiveClass(id, parsed.data);
        if (!liveClass) {
            res.status(404).json({ success: false, error: 'Live class not found.', code: 'LC_001' });
            return;
        }
        res.json({ success: true, data: liveClass, message: 'Live class updated successfully.' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// DELETE /api/lms/live-classes/:id - Delete live class
router.delete('/live-classes/:id', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const id = param(req.params.id);
        const deleted = await dbPostgres_1.lmsDB.deleteLiveClass(id);
        if (!deleted) {
            res.status(404).json({ success: false, error: 'Live class not found.', code: 'LC_001' });
            return;
        }
        res.json({ success: true, message: 'Live class deleted successfully.' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ============================================
// LIVE CLASS REGISTRATION ENDPOINTS
// ============================================
// POST /api/lms/live-classes/:id/register - Register for live class
router.post('/live-classes/:id/register', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    try {
        const id = param(req.params.id);
        const userId = req.user.userId;
        // Check if live class exists
        const liveClass = await dbPostgres_1.lmsDB.getLiveClassById(id);
        if (!liveClass) {
            res.status(404).json({ success: false, error: 'Live class not found.', code: 'LC_001' });
            return;
        }
        if (!liveClass.isPublished && liveClass.isPublished !== 1) {
            res.status(403).json({ success: false, error: 'Live class is not open for registration.', code: 'LC_403' });
            return;
        }
        // Check if already registered
        const existingRegistration = await dbPostgres_1.lmsDB.getLiveClassRegistration(userId, id);
        if (existingRegistration) {
            res.status(409).json({
                success: false,
                error: 'Already registered for this live class.',
                code: 'LC_409',
                data: existingRegistration
            });
            return;
        }
        // Check capacity
        const registrations = await dbPostgres_1.lmsDB.getLiveClassRegistrations(id);
        if (registrations.length >= liveClass.maxParticipants) {
            res.status(429).json({
                success: false,
                error: 'Live class is at full capacity.',
                code: 'LC_FULL'
            });
            return;
        }
        // Check access level
        if (liveClass.accessLevel === 'enrolled') {
            const enrolled = await dbPostgres_1.lmsDB.isEnrolled(userId, liveClass.courseId);
            if (!enrolled) {
                res.status(403).json({
                    success: false,
                    error: 'You must be enrolled in the course to register for this live class.',
                    code: 'LC_403'
                });
                return;
            }
        }
        else if (liveClass.accessLevel === 'specific_users') {
            const isAllowed = liveClass.allowedUserIds?.includes(userId) || false;
            if (!isAllowed) {
                res.status(403).json({
                    success: false,
                    error: 'You are not authorized to register for this live class.',
                    code: 'LC_403'
                });
                return;
            }
        }
        // Create registration
        const registration = await dbPostgres_1.lmsDB.createLiveClassRegistration(userId, id);
        // Send notification if enabled
        const notifications = liveClass.notifications || {};
        if (notifications.joinReminder !== false) {
            await dbPostgres_1.systemDB.logAudit({
                actorId: userId,
                action: 'live_class_registered',
                entityType: 'live_class',
                entityId: id
            });
        }
        res.status(201).json({
            success: true,
            data: registration,
            message: 'Successfully registered for live class.'
        });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/lms/live-classes/me - Get my live class registrations
router.get('/live-classes/me', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    try {
        const userId = req.user.userId;
        const registrations = await dbPostgres_1.lmsDB.getLiveClassRegistrationsByUser(userId);
        res.json({
            success: true,
            data: registrations,
            count: registrations.length
        });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/lms/live-classes/:id/unregister - Unregister from live class
router.post('/live-classes/:id/unregister', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    try {
        const id = param(req.params.id);
        const userId = req.user.userId;
        const unregistered = await dbPostgres_1.lmsDB.unregisterFromLiveClass(userId, id);
        if (!unregistered) {
            res.status(404).json({ success: false, error: 'Registration not found.', code: 'LC_404' });
            return;
        }
        res.json({ success: true, message: 'Successfully unregistered from live class.' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/lms/live-classes/:id/attendees - Get attendees for a live class (Admin only)
router.get('/live-classes/:id/attendees', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const id = param(req.params.id);
        const { status = 'registered', limit = '100', page = '1' } = req.query;
        const attendees = await dbPostgres_1.lmsDB.getLiveClassAttendees(id, status, parseInt(limit, 10), parseInt(page, 10));
        res.json({
            success: true,
            data: attendees,
            pagination: {
                page: parseInt(page, 10),
                limit: parseInt(limit, 10)
            }
        });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ============================================
// LIVE CLASS SESSION ENDPOINTS
// ============================================
// POST /api/lms/live-classes/:id/join - Join a live class session
router.post('/live-classes/:id/join', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    try {
        const id = param(req.params.id);
        const userId = req.user.userId;
        // Check registration
        const registration = await dbPostgres_1.lmsDB.getLiveClassRegistration(userId, id);
        if (!registration) {
            res.status(403).json({
                success: false,
                error: 'You must register for this live class first.',
                code: 'LC_JOIN_403'
            });
            return;
        }
        // Get live class details
        const liveClass = await dbPostgres_1.lmsDB.getLiveClassById(id);
        if (!liveClass) {
            res.status(404).json({ success: false, error: 'Live class not found.', code: 'LC_001' });
            return;
        }
        // Check if class is in progress
        const now = new Date().toISOString();
        if (liveClass.startTime > now) {
            res.status(403).json({
                success: false,
                error: 'Live class has not started yet.',
                code: 'LC_NOT_STARTED',
                startTime: liveClass.startTime
            });
            return;
        }
        if (liveClass.endTime < now) {
            res.status(403).json({
                success: false,
                error: 'Live class has ended.',
                code: 'LC_ENDED',
                endTime: liveClass.endTime
            });
            return;
        }
        // Create session record
        const sessionId = (0, uuid_1.v4)();
        const session = await dbPostgres_1.lmsDB.createLiveClassSession({
            id: sessionId,
            liveClassId: id,
            userId,
            joinedAt: now
        });
        res.json({
            success: true,
            data: {
                sessionId,
                joinUrl: liveClass.meetingUrl || liveClass.meetingId ?
                    `${liveClass.meetingUrl || ''}?session=${sessionId}` :
                    `/student/live-class/${id}?session=${sessionId}`,
                meetingType: liveClass.meetingType,
                meetingId: liveClass.meetingId,
                startTime: liveClass.startTime,
                endTime: liveClass.endTime,
                waitingRoom: liveClass.waitingRoom
            }
        });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/lms/live-classes/:id/leave - Leave a live class session
router.post('/live-classes/:id/leave', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    try {
        const id = param(req.params.id);
        const userId = req.user.userId;
        const left = await dbPostgres_1.lmsDB.leaveLiveClassSession(id, userId);
        if (!left) {
            res.status(404).json({ success: false, error: 'Session not found.', code: 'LC_SESSION_404' });
            return;
        }
        res.json({ success: true, message: 'Successfully left live class.' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/lms/live-classes/:id/session - Get current session info
router.get('/live-classes/:id/session', auth_1.authenticate, role_1.requireStudent, async (req, res) => {
    try {
        const id = param(req.params.id);
        const userId = req.user.userId;
        const session = await dbPostgres_1.lmsDB.getCurrentLiveClassSession(id, userId);
        if (!session) {
            res.status(404).json({ success: false, error: 'No active session found.', code: 'LC_SESSION_404' });
            return;
        }
        res.json({ success: true, data: session });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
exports.default = router;
