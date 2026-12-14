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
const router = (0, express_1.Router)();
// Normalize Express 5 params (string | string[]) to string
const param = (v) => (Array.isArray(v) ? v[0] : v);
// PUBLIC: non-sensitive settings for student/admin frontends (must be before the auth gate)
// GET /api/admin/settings/public
router.get('/settings/public', async (_req, res) => {
    try {
        const settings = await dbPostgres_1.systemDB.getAllSettings();
        const publicFlags = {};
        for (const s of settings) {
            if (s.is_sensitive)
                continue;
            publicFlags[s.key] = s.value;
        }
        res.json({ success: true, data: publicFlags });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// PUBLIC: error reporting endpoint (frontend/proctor clients report errors without a token)
// POST /api/admin/errors
router.post('/errors', async (req, res) => {
    try {
        const schema = zod_1.z.object({
            level: zod_1.z.enum(['debug', 'info', 'warn', 'error', 'fatal']).optional(),
            source: zod_1.z.enum(['backend', 'frontend', 'admin', 'proctor']),
            context: zod_1.z.string().max(255).optional(),
            message: zod_1.z.string().min(1).max(2000),
            stack: zod_1.z.string().max(8000).optional(),
            metadata: zod_1.z.any().optional(),
            userId: zod_1.z.string().uuid().optional()
        });
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, error: 'Invalid error report', details: parsed.error.flatten() });
            return;
        }
        const result = await dbPostgres_1.systemDB.logError(parsed.data);
        res.status(201).json({ success: true, data: result });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// All admin routes below require authentication + admin role
router.use(auth_1.authenticate, role_1.requireAdmin);
// ============================================
// SYSTEM SETTINGS
// ============================================
// GET /api/admin/settings - all settings grouped by category
router.get('/settings', async (_req, res) => {
    try {
        const settings = await dbPostgres_1.systemDB.getAllSettings();
        const grouped = {};
        for (const s of settings) {
            if (!grouped[s.category])
                grouped[s.category] = [];
            grouped[s.category].push({
                key: s.key,
                value: s.value,
                valueType: s.value_type,
                label: s.label,
                description: s.description,
                updatedBy: s.updated_by,
                updatedAt: s.updated_at
            });
        }
        res.json({ success: true, data: grouped });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// PUT /api/admin/settings/:key - update one setting
const updateSettingSchema = zod_1.z.object({
    value: zod_1.z.any(),
    note: zod_1.z.string().max(500).optional()
});
router.put('/settings/:key', async (req, res) => {
    try {
        const key = param(req.params.key);
        const parsed = updateSettingSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, error: 'Invalid request body', details: parsed.error.flatten() });
            return;
        }
        const existing = await dbPostgres_1.systemDB.getSetting(key);
        if (!existing) {
            res.status(404).json({ success: false, error: `Setting "${key}" not found` });
            return;
        }
        const updated = await dbPostgres_1.systemDB.setSetting(key, parsed.data.value, req.user?.email || 'admin');
        await dbPostgres_1.systemDB.logAudit({
            actorId: req.user?.userId || 'admin',
            actorEmail: req.user?.email,
            action: 'SETTING_UPDATED',
            entityType: 'system_setting',
            entityId: key,
            oldValue: existing.value,
            newValue: parsed.data.value,
            ipAddress: req.ip,
            userAgent: req.headers['user-agent']
        });
        res.json({ success: true, data: updated, message: `Setting "${key}" updated` });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admin/settings - create a new custom setting (admin-defined toggles)
const createSettingSchema = zod_1.z.object({
    key: zod_1.z.string().min(3).max(100).regex(/^[a-z][a-z0-9_.]*$/),
    value: zod_1.z.any(),
    valueType: zod_1.z.enum(['boolean', 'number', 'string', 'json']),
    category: zod_1.z.string().min(2).max(50),
    label: zod_1.z.string().min(2).max(255),
    description: zod_1.z.string().max(500).optional()
});
router.post('/settings', async (req, res) => {
    try {
        const parsed = createSettingSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, error: 'Invalid setting payload', details: parsed.error.flatten() });
            return;
        }
        const existing = await dbPostgres_1.systemDB.getSetting(parsed.data.key);
        if (existing) {
            res.status(409).json({ success: false, error: `Setting "${parsed.data.key}" already exists` });
            return;
        }
        const created = await dbPostgres_1.systemDB.createSetting({
            ...parsed.data,
            updatedBy: req.user?.email || 'admin'
        });
        await dbPostgres_1.systemDB.logAudit({
            actorId: req.user?.userId || 'admin',
            actorEmail: req.user?.email,
            action: 'SETTING_CREATED',
            entityType: 'system_setting',
            entityId: parsed.data.key,
            newValue: parsed.data,
            ipAddress: req.ip,
            userAgent: req.headers['user-agent']
        });
        res.status(201).json({ success: true, data: created });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// DELETE /api/admin/settings/:key - remove custom setting
router.delete('/settings/:key', async (req, res) => {
    try {
        const key = param(req.params.key);
        const existing = await dbPostgres_1.systemDB.getSetting(key);
        if (!existing) {
            res.status(404).json({ success: false, error: `Setting "${key}" not found` });
            return;
        }
        await dbPostgres_1.systemDB.deleteSetting(key);
        await dbPostgres_1.systemDB.logAudit({
            actorId: req.user?.userId || 'admin',
            actorEmail: req.user?.email,
            action: 'SETTING_DELETED',
            entityType: 'system_setting',
            entityId: key,
            oldValue: existing.value,
            ipAddress: req.ip,
            userAgent: req.headers['user-agent']
        });
        res.json({ success: true, message: `Setting "${key}" deleted` });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ============================================
// FEATURE TOGGLES (quick enable/disable presets)
// ============================================
// POST /api/admin/toggles - quick switch for a known feature
const toggleSchema = zod_1.z.object({
    feature: zod_1.z.enum([
        'registration', 'exams', 'proctoring', 'payments',
        'admissions', 'counseling', 'maintenance', 'immediate_results'
    ]),
    enabled: zod_1.z.boolean()
});
const TOGGLE_MAP = {
    registration: 'registration.enabled',
    exams: 'exam.enabled',
    proctoring: 'exam.proctoring.enabled',
    payments: 'payments.enabled',
    admissions: 'admission.forms_open',
    counseling: 'admission.counseling.enabled',
    maintenance: 'maintenance.mode',
    immediate_results: 'exam.result.immediate'
};
router.post('/toggles', async (req, res) => {
    try {
        const parsed = toggleSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, error: 'Invalid toggle request', details: parsed.error.flatten() });
            return;
        }
        const key = TOGGLE_MAP[parsed.data.feature];
        const updated = await dbPostgres_1.systemDB.setSetting(key, parsed.data.enabled, req.user?.email || 'admin');
        await dbPostgres_1.systemDB.logAudit({
            actorId: req.user?.userId || 'admin',
            actorEmail: req.user?.email,
            action: parsed.data.enabled ? 'FEATURE_ENABLED' : 'FEATURE_DISABLED',
            entityType: 'feature_toggle',
            entityId: parsed.data.feature,
            newValue: parsed.data.enabled,
            ipAddress: req.ip,
            userAgent: req.headers['user-agent']
        });
        res.json({
            success: true,
            data: { feature: parsed.data.feature, enabled: parsed.data.enabled, setting: key },
            message: `${parsed.data.feature} ${parsed.data.enabled ? 'enabled' : 'disabled'}`
        });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ============================================
// ERROR LOGS
// ============================================
// GET /api/admin/errors
router.get('/errors', async (req, res) => {
    try {
        const { level, resolved, source, limit, offset } = req.query;
        const logs = await dbPostgres_1.systemDB.getErrorLogs({
            level: level,
            resolved: resolved === 'true' ? true : resolved === 'false' ? false : undefined,
            source: source,
            limit: limit ? parseInt(limit, 10) : 100,
            offset: offset ? parseInt(offset, 10) : 0
        });
        const stats = await dbPostgres_1.systemDB.getErrorStats();
        res.json({ success: true, data: { logs, stats } });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admin/errors/resolve-all (MUST be before :id route to avoid route shadowing)
router.post('/errors/resolve-all', async (req, res) => {
    try {
        const source = req.body?.source;
        const count = await dbPostgres_1.systemDB.resolveAllErrors(source, req.user?.email || 'admin');
        await dbPostgres_1.systemDB.logAudit({
            actorId: req.user?.userId || 'admin',
            actorEmail: req.user?.email,
            action: 'ERRORS_RESOLVED_ALL',
            entityType: 'error_log',
            entityId: source || 'all',
            newValue: { count },
            ipAddress: req.ip
        });
        res.json({ success: true, data: { resolved: count } });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admin/errors/:id/resolve
router.post('/errors/:id/resolve', async (req, res) => {
    try {
        const id = param(req.params.id);
        const note = req.body?.note;
        await dbPostgres_1.systemDB.resolveError(id, req.user?.email || 'admin', note);
        await dbPostgres_1.systemDB.logAudit({
            actorId: req.user?.userId || 'admin',
            actorEmail: req.user?.email,
            action: 'ERROR_RESOLVED',
            entityType: 'error_log',
            entityId: id,
            newValue: { note },
            ipAddress: req.ip
        });
        res.json({ success: true, message: 'Error marked resolved' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ============================================
// AUDIT LOG
// ============================================
router.get('/audit', async (req, res) => {
    try {
        const limit = req.query.limit ? parseInt(req.query.limit, 10) : 100;
        const offset = req.query.offset ? parseInt(req.query.offset, 10) : 0;
        const logs = await dbPostgres_1.systemDB.getAuditLogs(limit, offset);
        res.json({ success: true, data: logs });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ============================================
// SYSTEM HEALTH
// ============================================
router.get('/health', async (_req, res) => {
    try {
        const health = await dbPostgres_1.systemDB.getSystemHealth();
        // Public settings snapshot so admin sees current master switches
        const settings = await dbPostgres_1.systemDB.getAllSettings();
        const flags = {};
        for (const s of settings)
            flags[s.key] = s.value;
        res.json({ success: true, data: { ...health, flags } });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ============================================
// LMS COURSE MANAGEMENT
// ============================================
// GET /api/admin/lms/courses - List all courses (including unpublished)
router.get('/lms/courses', async (req, res) => {
    try {
        const courses = await dbPostgres_1.lmsDB.getCourses(true);
        res.json({ success: true, data: courses });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/admin/lms/courses/:id - Get course details
router.get('/lms/courses/:id', async (req, res) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const course = await dbPostgres_1.lmsDB.getCourseById(id);
        if (!course) {
            res.status(404).json({ success: false, error: 'Course not found', code: 'LMS_002' });
            return;
        }
        res.json({ success: true, data: course });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admin/lms/courses - Create a new course
const createCourseSchema = zod_1.z.object({
    title: zod_1.z.string().min(1, 'Title is required'),
    description: zod_1.z.string().optional(),
    type: zod_1.z.enum(['course', 'exam', 'entrance_exam', 'test_series']).default('course'),
    slug: zod_1.z.string().optional(),
    duration: zod_1.z.string().optional(),
    fee: zod_1.z.string().optional(),
    price: zod_1.z.number().min(0).optional(),
    discountedPrice: zod_1.z.number().min(0).optional(),
    thumbnailUrl: zod_1.z.string().url().optional(),
    badge: zod_1.z.string().optional(),
    isPublished: zod_1.z.boolean().optional(),
});
router.post('/lms/courses', async (req, res) => {
    try {
        const parsed = createCourseSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, error: 'Invalid request', details: parsed.error.flatten() });
            return;
        }
        const course = await dbPostgres_1.lmsDB.createCourse(parsed.data);
        await dbPostgres_1.systemDB.logAudit({
            actorId: req.user?.userId || 'admin',
            actorEmail: req.user?.email,
            action: 'COURSE_CREATED',
            entityType: 'course',
            entityId: course.id,
            newValue: { title: course.title, type: course.type },
            ipAddress: req.ip,
            userAgent: req.headers['user-agent']
        });
        res.status(201).json({ success: true, data: course });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// PUT /api/admin/lms/courses/:id - Update a course
router.put('/lms/courses/:id', async (req, res) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const existing = await dbPostgres_1.lmsDB.getCourseById(id);
        if (!existing) {
            res.status(404).json({ success: false, error: 'Course not found' });
            return;
        }
        await dbPostgres_1.lmsDB.updateCourse(id, req.body);
        await dbPostgres_1.systemDB.logAudit({
            actorId: req.user?.userId || 'admin',
            actorEmail: req.user?.email,
            action: 'COURSE_UPDATED',
            entityType: 'course',
            entityId: id,
            oldValue: existing.title,
            newValue: req.body.title || existing.title,
            ipAddress: req.ip,
            userAgent: req.headers['user-agent']
        });
        res.json({ success: true, message: 'Course updated successfully' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// DELETE /api/admin/lms/courses/:id - Delete a course
router.delete('/lms/courses/:id', async (req, res) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const existing = await dbPostgres_1.lmsDB.getCourseById(id);
        if (!existing) {
            res.status(404).json({ success: false, error: 'Course not found' });
            return;
        }
        await dbPostgres_1.lmsDB.deleteCourse(id);
        await dbPostgres_1.systemDB.logAudit({
            actorId: req.user?.userId || 'admin',
            actorEmail: req.user?.email,
            action: 'COURSE_DELETED',
            entityType: 'course',
            entityId: id,
            oldValue: existing.title,
            ipAddress: req.ip,
            userAgent: req.headers['user-agent']
        });
        res.json({ success: true, message: 'Course deleted successfully' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admin/lms/courses/:id/publish - Publish a course
router.post('/lms/courses/:id/publish', async (req, res) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const existing = await dbPostgres_1.lmsDB.getCourseById(id);
        if (!existing) {
            res.status(404).json({ success: false, error: 'Course not found' });
            return;
        }
        await dbPostgres_1.lmsDB.updateCourse(id, { isPublished: true });
        await dbPostgres_1.systemDB.logAudit({
            actorId: req.user?.userId || 'admin',
            actorEmail: req.user?.email,
            action: 'COURSE_PUBLISHED',
            entityType: 'course',
            entityId: id,
            ipAddress: req.ip,
            userAgent: req.headers['user-agent']
        });
        res.json({ success: true, message: 'Course published' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admin/lms/courses/:id/unpublish - Unpublish a course
router.post('/lms/courses/:id/unpublish', async (req, res) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const existing = await dbPostgres_1.lmsDB.getCourseById(id);
        if (!existing) {
            res.status(404).json({ success: false, error: 'Course not found' });
            return;
        }
        await dbPostgres_1.lmsDB.updateCourse(id, { isPublished: false });
        await dbPostgres_1.systemDB.logAudit({
            actorId: req.user?.userId || 'admin',
            actorEmail: req.user?.email,
            action: 'COURSE_UNPUBLISHED',
            entityType: 'course',
            entityId: id,
            ipAddress: req.ip,
            userAgent: req.headers['user-agent']
        });
        res.json({ success: true, message: 'Course unpublished' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ============================================
// SECTION MANAGEMENT
// ============================================
// GET /api/admin/lms/courses/:courseId/sections - List sections for a course
router.get('/lms/courses/:courseId/sections', async (req, res) => {
    try {
        const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
        const sections = await dbPostgres_1.lmsDB.getSectionsByCourseId(courseId);
        res.json({ success: true, data: sections });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admin/lms/courses/:courseId/sections - Create a new section
router.post('/lms/courses/:courseId/sections', async (req, res) => {
    try {
        const courseId = Array.isArray(req.params.courseId) ? req.params.courseId[0] : req.params.courseId;
        const { title, description, orderIndex } = req.body;
        if (!title) {
            res.status(400).json({ success: false, error: 'Section title is required' });
            return;
        }
        const id = `sect-${courseId}-${Date.now()}`;
        const section = await dbPostgres_1.lmsDB.createSection({ id, courseId, title: title.trim(), description: description || '', orderIndex: orderIndex || 1 });
        await dbPostgres_1.systemDB.logAudit({
            actorId: req.user?.userId || 'admin',
            actorEmail: req.user?.email,
            action: 'SECTION_CREATED',
            entityType: 'section',
            entityId: section.id,
            newValue: { title: section.title, courseId },
            ipAddress: req.ip,
            userAgent: req.headers['user-agent']
        });
        res.status(201).json({ success: true, data: section });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// PUT /api/admin/lms/sections/:sectionId - Update section title
router.put('/lms/sections/:sectionId', async (req, res) => {
    try {
        const sectionId = Array.isArray(req.params.sectionId) ? req.params.sectionId[0] : req.params.sectionId;
        const { title } = req.body;
        if (!title) {
            res.status(400).json({ success: false, error: 'Section title is required' });
            return;
        }
        await dbPostgres_1.lmsDB.updateSection(sectionId, title);
        await dbPostgres_1.systemDB.logAudit({
            actorId: req.user?.userId || 'admin',
            actorEmail: req.user?.email,
            action: 'SECTION_UPDATED',
            entityType: 'section',
            entityId: sectionId,
            newValue: { title },
            ipAddress: req.ip,
            userAgent: req.headers['user-agent']
        });
        res.json({ success: true, message: 'Section updated successfully' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// DELETE /api/admin/lms/sections/:sectionId - Delete a section
router.delete('/lms/sections/:sectionId', async (req, res) => {
    try {
        const sectionId = Array.isArray(req.params.sectionId) ? req.params.sectionId[0] : req.params.sectionId;
        await dbPostgres_1.lmsDB.deleteSection(sectionId);
        await dbPostgres_1.systemDB.logAudit({
            actorId: req.user?.userId || 'admin',
            actorEmail: req.user?.email,
            action: 'SECTION_DELETED',
            entityType: 'section',
            entityId: sectionId,
            ipAddress: req.ip,
            userAgent: req.headers['user-agent']
        });
        res.json({ success: true, message: 'Section deleted successfully' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ============================================
// LESSON MANAGEMENT
// ============================================
// POST /api/admin/lms/sections/:sectionId/lessons - Create a lesson in a section
router.post('/lms/sections/:sectionId/lessons', async (req, res) => {
    try {
        const sectionId = Array.isArray(req.params.sectionId) ? req.params.sectionId[0] : req.params.sectionId;
        const { courseId, title, type, videoUrl, duration, liveClassType, liveScheduledAt, liveMeetingUrl, liveStatus, recordingUrl, isFree, notesPdfUrl, dppPdfUrl, playbackHlsUrl, customRtmpUrl, liveStreamKey } = req.body;
        if (!title) {
            res.status(400).json({ success: false, error: 'Lesson title is required' });
            return;
        }
        const id = `les-${sectionId}-${Date.now()}`;
        const lesson = await dbPostgres_1.lmsDB.createLesson({
            id,
            sectionId,
            courseId: courseId || '',
            title: title.trim(),
            type: type || 'video',
            videoUrl: videoUrl || '',
            duration: duration || '10 mins',
            durationSeconds: 600,
            orderIndex: 1,
            isFree: isFree ? true : false,
            isPublished: true,
            liveClassType,
            liveScheduledAt,
            liveMeetingUrl: liveMeetingUrl || null,
            liveStatus,
            recordingUrl,
            liveStreamKey,
            customRtmpUrl,
            playbackHlsUrl,
            notesPdfUrl,
            dppPdfUrl
        });
        await dbPostgres_1.systemDB.logAudit({
            actorId: req.user?.userId || 'admin',
            actorEmail: req.user?.email,
            action: 'LESSON_CREATED',
            entityType: 'lesson',
            entityId: lesson.id,
            newValue: { title: lesson.title, type: lesson.type, courseId },
            ipAddress: req.ip,
            userAgent: req.headers['user-agent']
        });
        res.status(201).json({ success: true, data: lesson });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/admin/lms/lessons/:lessonId - Get a single lesson
router.get('/lms/lessons/:lessonId', async (req, res) => {
    try {
        const lessonId = Array.isArray(req.params.lessonId) ? req.params.lessonId[0] : req.params.lessonId;
        const lesson = await dbPostgres_1.lmsDB.getLessonById(lessonId);
        if (!lesson) {
            res.status(404).json({ success: false, error: 'Lesson not found' });
            return;
        }
        res.json({ success: true, data: lesson });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// PUT /api/admin/lms/lessons/:lessonId - Update a lesson
router.put('/lms/lessons/:lessonId', async (req, res) => {
    try {
        const lessonId = Array.isArray(req.params.lessonId) ? req.params.lessonId[0] : req.params.lessonId;
        await dbPostgres_1.lmsDB.updateLesson(lessonId, req.body);
        await dbPostgres_1.systemDB.logAudit({
            actorId: req.user?.userId || 'admin',
            actorEmail: req.user?.email,
            action: 'LESSON_UPDATED',
            entityType: 'lesson',
            entityId: lessonId,
            newValue: { updatedFields: Object.keys(req.body) },
            ipAddress: req.ip,
            userAgent: req.headers['user-agent']
        });
        res.json({ success: true, message: 'Lesson updated successfully' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// DELETE /api/admin/lms/lessons/:lessonId - Delete a lesson
router.delete('/lms/lessons/:lessonId', async (req, res) => {
    try {
        const lessonId = Array.isArray(req.params.lessonId) ? req.params.lessonId[0] : req.params.lessonId;
        await dbPostgres_1.lmsDB.deleteLesson(lessonId);
        await dbPostgres_1.systemDB.logAudit({
            actorId: req.user?.userId || 'admin',
            actorEmail: req.user?.email,
            action: 'LESSON_DELETED',
            entityType: 'lesson',
            entityId: lessonId,
            ipAddress: req.ip,
            userAgent: req.headers['user-agent']
        });
        res.json({ success: true, message: 'Lesson deleted successfully' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admin/lms/lessons/:lessonId/live-stream-credentials - Generate OBS stream credentials
router.post('/lms/lessons/:lessonId/live-stream-credentials', async (req, res) => {
    try {
        const lessonId = Array.isArray(req.params.lessonId) ? req.params.lessonId[0] : req.params.lessonId;
        const lesson = await dbPostgres_1.lmsDB.getLessonById(lessonId);
        if (!lesson) {
            res.status(404).json({ success: false, error: 'Lesson not found' });
            return;
        }
        const { regenerate } = req.body;
        let streamKey = lesson.liveStreamKey;
        if (!streamKey || regenerate) {
            streamKey = `fa_live_${Math.random().toString(36).substring(2, 10)}_${Date.now().toString(36)}`;
        }
        const customRtmpUrl = process.env.LIVE_RTMP_SERVER_URL || 'rtmp://stream.finalattemptias.com/live';
        const playbackHlsUrl = `${process.env.LIVE_HLS_PLAYBACK_URL || 'https://stream.finalattemptias.com/live'}/${streamKey}.m3u8`;
        await dbPostgres_1.lmsDB.updateLesson(lessonId, {
            liveClassType: 'custom',
            liveStreamKey: streamKey,
            customRtmpUrl,
            playbackHlsUrl,
            liveMeetingUrl: playbackHlsUrl,
            videoUrl: lesson.videoUrl || playbackHlsUrl
        });
        res.json({
            success: true,
            data: {
                lessonId,
                rtmpServerUrl: customRtmpUrl,
                streamKey,
                playbackHlsUrl,
                obsSetup: {
                    service: 'Custom...',
                    server: customRtmpUrl,
                    streamKey: streamKey,
                    instructions: 'In OBS Studio -> Settings -> Stream -> Select "Custom...", paste Server URL and Stream Key, then click Start Streaming.'
                }
            }
        });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admin/lms/lessons/:lessonId/live-status - Update live status
router.post('/lms/lessons/:lessonId/live-status', async (req, res) => {
    try {
        const lessonId = Array.isArray(req.params.lessonId) ? req.params.lessonId[0] : req.params.lessonId;
        const { status, recordingUrl } = req.body;
        if (!['scheduled', 'live', 'ended'].includes(status)) {
            res.status(400).json({ success: false, error: 'Valid status (scheduled, live, ended) is required' });
            return;
        }
        const updatePayload = { liveStatus: status };
        if (recordingUrl)
            updatePayload.recordingUrl = recordingUrl;
        await dbPostgres_1.lmsDB.updateLesson(lessonId, updatePayload);
        res.json({ success: true, message: `Live status updated to ${status}`, status });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ============================================
// EMERGENCY ACTIONS
// ============================================
// POST /api/admin/emergency/clear-cache - flush Redis session cache
router.post('/emergency/clear-cache', async (req, res) => {
    try {
        const { redis } = await Promise.resolve().then(() => __importStar(require('../config/redis')));
        if (redis && redis.flushdb) {
            await redis.flushdb();
        }
        await dbPostgres_1.systemDB.logAudit({
            actorId: req.user?.userId || 'admin',
            actorEmail: req.user?.email,
            action: 'CACHE_FLUSHED',
            entityType: 'system',
            ipAddress: req.ip
        });
        res.json({ success: true, message: 'Redis cache cleared' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admin/emergency/refresh-analytics
router.post('/emergency/refresh-analytics', async (req, res) => {
    try {
        await dbPostgres_1.systemDB.refreshAnalyticsSafe();
        await dbPostgres_1.systemDB.logAudit({
            actorId: req.user?.userId || 'admin',
            actorEmail: req.user?.email,
            action: 'ANALYTICS_REFRESHED',
            entityType: 'system',
            ipAddress: req.ip
        });
        res.json({ success: true, message: 'Analytics refreshed' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ============================================
// EXAM SECURITY ADMIN ROUTES
// ============================================
// QUESTION PAPER ENCRYPTION
// POST /api/admin/exam-security/question-papers - Create encrypted question paper
const createQuestionPaperSchema = zod_1.z.object({
    examId: zod_1.z.string().uuid(),
    version: zod_1.z.number().int().positive().default(1),
    questions: zod_1.z.array(zod_1.z.object({
        id: zod_1.z.string(),
        questionText: zod_1.z.string(),
        type: zod_1.z.string(),
        options: zod_1.z.array(zod_1.z.string()),
        correctAnswer: zod_1.z.number(),
        explanation: zod_1.z.string().optional(),
        marks: zod_1.z.number().default(1),
        orderIndex: zod_1.z.number().default(0)
    })).min(1),
    decryptableAfter: zod_1.z.string().datetime().optional(),
    decryptableUntil: zod_1.z.string().datetime().optional()
});
router.post('/exam-security/question-papers', async (req, res) => {
    try {
        const parsed = createQuestionPaperSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, error: 'Invalid request', details: parsed.error.flatten() });
            return;
        }
        // Check if encryption is enabled
        const encryptionEnabled = await dbPostgres_1.systemDB.getSettingValue('exam.security.question_encryption.enabled', false);
        if (!encryptionEnabled) {
            res.status(400).json({ success: false, error: 'Question paper encryption is not enabled. Enable exam.security.question_encryption.enabled first.' });
            return;
        }
        const kmsKeyId = await dbPostgres_1.systemDB.getSettingValue('exam.security.question_encryption.kms_key_id', '');
        if (!kmsKeyId) {
            res.status(400).json({ success: false, error: 'KMS Key ID not configured. Set exam.security.question_encryption.kms_key_id first.' });
            return;
        }
        // In production, encrypt with AWS KMS / HashiCorp Vault
        // For now, simulate encryption with AES-256-GCM using a derived key
        // NOTE: In production, use proper KMS envelope encryption
        const crypto = await Promise.resolve().then(() => __importStar(require('crypto')));
        const algorithm = 'aes-256-gcm';
        const key = crypto.scryptSync(kmsKeyId, 'salt', 32); // In prod: use KMS to decrypt data key
        const iv = crypto.randomBytes(12);
        const cipher = crypto.createCipheriv(algorithm, key, iv);
        const questionsJson = JSON.stringify(parsed.data.questions);
        const encrypted = Buffer.concat([cipher.update(questionsJson, 'utf8'), cipher.final()]);
        const authTag = cipher.getAuthTag();
        const contentHash = crypto.createHash('sha256').update(questionsJson).digest('hex');
        const paper = await dbPostgres_1.examSecurityDB.createQuestionPaper({
            examId: parsed.data.examId,
            version: parsed.data.version,
            encryptedQuestions: encrypted,
            encryptionAlg: algorithm,
            encryptionKeyId: kmsKeyId,
            iv,
            authTag,
            contentHash,
            decryptableAfter: parsed.data.decryptableAfter ? new Date(parsed.data.decryptableAfter) : undefined,
            decryptableUntil: parsed.data.decryptableUntil ? new Date(parsed.data.decryptableUntil) : undefined,
            createdBy: req.user?.email || 'admin'
        });
        await dbPostgres_1.systemDB.logAudit({
            actorId: req.user?.userId || 'admin',
            actorEmail: req.user?.email,
            action: 'QUESTION_PAPER_CREATED',
            entityType: 'exam_question_paper',
            entityId: paper.id,
            newValue: { examId: parsed.data.examId, version: parsed.data.version },
            ipAddress: req.ip
        });
        res.status(201).json({ success: true, data: paper });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/admin/exam-security/question-papers/:examId - List question papers for exam
router.get('/exam-security/question-papers/:examId', async (req, res) => {
    try {
        const examId = param(req.params.examId);
        const papers = await dbPostgres_1.examSecurityDB.getQuestionPapers(examId);
        res.json({ success: true, data: papers });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admin/exam-security/question-papers/:id/activate - Activate question paper
router.post('/exam-security/question-papers/:id/activate', async (req, res) => {
    try {
        const id = param(req.params.id);
        await dbPostgres_1.examSecurityDB.activateQuestionPaper(id, req.user?.email || 'admin');
        await dbPostgres_1.systemDB.logAudit({
            actorId: req.user?.userId || 'admin',
            actorEmail: req.user?.email,
            action: 'QUESTION_PAPER_ACTIVATED',
            entityType: 'exam_question_paper',
            entityId: id,
            ipAddress: req.ip
        });
        res.json({ success: true, message: 'Question paper activated' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// SEB CONFIGURATIONS
// POST /api/admin/exam-security/seb-configs - Create SEB config
const createSebConfigSchema = zod_1.z.object({
    name: zod_1.z.string().min(2).max(100),
    examId: zod_1.z.string().uuid().optional(),
    centerCode: zod_1.z.string().max(20).optional(),
    config: zod_1.z.any().optional(),
    allowReload: zod_1.z.boolean().default(false),
    allowQuit: zod_1.z.boolean().default(false),
    quitPasswordHash: zod_1.z.string().optional(),
    browserExamKey: zod_1.z.string().optional(),
    allowedDomains: zod_1.z.array(zod_1.z.string()).default(['localhost', '127.0.0.1']),
    blockedUrls: zod_1.z.array(zod_1.z.string()).default(['*']),
    requireCamera: zod_1.z.boolean().default(true),
    requireMic: zod_1.z.boolean().default(false),
    forceFullscreen: zod_1.z.boolean().default(true),
    disableDevTools: zod_1.z.boolean().default(true),
    disablePrintScreen: zod_1.z.boolean().default(true),
    disableClipboard: zod_1.z.boolean().default(true),
    disableTaskSwitcher: zod_1.z.boolean().default(true),
    proxyConfig: zod_1.z.any().optional(),
    validFrom: zod_1.z.string().datetime().optional(),
    validUntil: zod_1.z.string().datetime().optional(),
    isActive: zod_1.z.boolean().default(true)
});
router.post('/exam-security/seb-configs', async (req, res) => {
    try {
        const parsed = createSebConfigSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, error: 'Invalid SEB config', details: parsed.error.flatten() });
            return;
        }
        const sebConfig = await dbPostgres_1.examSecurityDB.createSebConfig({
            ...parsed.data,
            validFrom: parsed.data.validFrom ? new Date(parsed.data.validFrom) : undefined,
            validUntil: parsed.data.validUntil ? new Date(parsed.data.validUntil) : undefined,
            createdBy: req.user?.email || 'admin'
        });
        await dbPostgres_1.systemDB.logAudit({
            actorId: req.user?.userId || 'admin',
            actorEmail: req.user?.email,
            action: 'SEB_CONFIG_CREATED',
            entityType: 'seb_config',
            entityId: sebConfig.id,
            newValue: { name: parsed.data.name, examId: parsed.data.examId, centerCode: parsed.data.centerCode },
            ipAddress: req.ip
        });
        res.status(201).json({ success: true, data: sebConfig });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/admin/exam-security/seb-configs - List SEB configs
router.get('/exam-security/seb-configs', async (req, res) => {
    try {
        const examId = req.query.examId;
        const centerCode = req.query.centerCode;
        const configs = await dbPostgres_1.examSecurityDB.getSebConfigs(examId, centerCode);
        res.json({ success: true, data: configs });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/admin/exam-security/seb-configs/:id - Get SEB config
router.get('/exam-security/seb-configs/:id', async (req, res) => {
    try {
        const id = param(req.params.id);
        const config = await dbPostgres_1.examSecurityDB.getSebConfigById(id);
        if (!config) {
            res.status(404).json({ success: false, error: 'SEB config not found' });
            return;
        }
        res.json({ success: true, data: config });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// PUT /api/admin/exam-security/seb-configs/:id - Update SEB config
router.put('/exam-security/seb-configs/:id', async (req, res) => {
    try {
        const id = param(req.params.id);
        await dbPostgres_1.examSecurityDB.updateSebConfig(id, req.body);
        await dbPostgres_1.systemDB.logAudit({
            actorId: req.user?.userId || 'admin',
            actorEmail: req.user?.email,
            action: 'SEB_CONFIG_UPDATED',
            entityType: 'seb_config',
            entityId: id,
            newValue: req.body,
            ipAddress: req.ip
        });
        res.json({ success: true, message: 'SEB config updated' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// DELETE /api/admin/exam-security/seb-configs/:id - Delete SEB config
router.delete('/exam-security/seb-configs/:id', async (req, res) => {
    try {
        const id = param(req.params.id);
        await dbPostgres_1.examSecurityDB.deleteSebConfig(id);
        await dbPostgres_1.systemDB.logAudit({
            actorId: req.user?.userId || 'admin',
            actorEmail: req.user?.email,
            action: 'SEB_CONFIG_DELETED',
            entityType: 'seb_config',
            entityId: id,
            ipAddress: req.ip
        });
        res.json({ success: true, message: 'SEB config deleted' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// PROCTOR AUDIT LOGS
// GET /api/admin/exam-security/proctor-logs/:attemptId - Get proctor audit logs for attempt
router.get('/exam-security/proctor-logs/:attemptId', async (req, res) => {
    try {
        const attemptId = param(req.params.attemptId);
        const logs = await dbPostgres_1.examSecurityDB.getProctorAuditLogs(attemptId);
        res.json({ success: true, data: logs });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/admin/exam-security/proctor-logs/exam/:examId - Get proctor audit logs for exam
router.get('/exam-security/proctor-logs/exam/:examId', async (req, res) => {
    try {
        const examId = param(req.params.examId);
        const limit = req.query.limit ? parseInt(req.query.limit, 10) : 500;
        const logs = await dbPostgres_1.examSecurityDB.getProctorAuditLogsByExam(examId, limit);
        res.json({ success: true, data: logs });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/admin/exam-security/proctor-logs/:attemptId/verify - Verify audit chain integrity
router.get('/exam-security/proctor-logs/:attemptId/verify', async (req, res) => {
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
// EXAM SESSIONS (Device binding)
// GET /api/admin/exam-security/sessions/:attemptId - Get exam session
router.get('/exam-security/sessions/:attemptId', async (req, res) => {
    try {
        const attemptId = param(req.params.attemptId);
        const session = await dbPostgres_1.examSecurityDB.getExamSessionByAttempt(attemptId);
        if (!session) {
            res.status(404).json({ success: false, error: 'Exam session not found' });
            return;
        }
        res.json({ success: true, data: session });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/admin/exam-security/sessions/exam/:examId - Get all exam sessions for exam
router.get('/exam-security/sessions/exam/:examId', async (req, res) => {
    try {
        const examId = param(req.params.examId);
        const sessions = await dbPostgres_1.examSecurityDB.getProctorAuditLogsByExam(examId); // Reusing for now
        res.json({ success: true, data: sessions });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
exports.default = router;
