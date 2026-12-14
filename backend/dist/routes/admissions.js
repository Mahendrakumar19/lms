"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const auth_1 = require("../middleware/auth");
const role_1 = require("../middleware/role");
const dbPostgres_1 = require("../dbPostgres");
const rateLimiter_1 = require("../middleware/rateLimiter");
const router = (0, express_1.Router)();
// ============================================
// PUBLIC ROUTES (no auth) - must be declared before parameterized routes
// ============================================
// GET /api/admissions/public/exam/:examId - Get exam details + centers + rounds (for admission form page)
router.get('/public/exam/:examId', async (req, res) => {
    try {
        const { examId: rawExamId } = req.params;
        const examId = Array.isArray(rawExamId) ? rawExamId[0] : rawExamId;
        const exam = await dbPostgres_1.lmsDB.getCourseById(examId);
        if (!exam) {
            res.status(404).json({ success: false, error: 'Exam not found' });
            return;
        }
        // Get exam centers
        const centers = await dbPostgres_1.admissionDB.getExamCenters(exam.id);
        const activeCenters = centers.filter((c) => c.is_active);
        // Get counseling rounds
        const rounds = await dbPostgres_1.admissionDB.getCounselingRounds(exam.id);
        res.json({
            success: true,
            data: {
                exam,
                centers: activeCenters,
                counselingRounds: rounds
            }
        });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admissions/forms - Create/Update admission form (Draft)
router.post('/forms', auth_1.authenticate, rateLimiter_1.admissionRateLimiters.createForm, async (req, res) => {
    try {
        const userId = req.user.userId;
        const data = req.body;
        // Check if user already has a form for this exam
        const existingForms = await dbPostgres_1.admissionDB.getAdmissionForms({ examId: data.examId, email: req.user.email });
        if (existingForms.length > 0) {
            // Update existing draft
            const form = existingForms[0];
            if (form.status !== 'DRAFT') {
                res.status(400).json({ success: false, error: 'Application already submitted' });
                return;
            }
            await dbPostgres_1.admissionDB.updateAdmissionForm(form.id, { ...data, userId });
            const updated = await dbPostgres_1.admissionDB.getAdmissionFormById(form.id);
            res.json({ success: true, data: updated, message: 'Draft updated' });
            return;
        }
        // Create new form
        const form = await dbPostgres_1.admissionDB.createAdmissionForm({ ...data, userId });
        res.status(201).json({ success: true, data: form, message: 'Draft created' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/admissions/forms/me - Get my admission forms
router.get('/forms/me', auth_1.authenticate, async (req, res) => {
    try {
        const forms = await dbPostgres_1.admissionDB.getAdmissionForms({ email: req.user.email });
        res.json({ success: true, data: forms });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/admissions/forms/:formId - Get single admission form
router.get('/forms/:formId', auth_1.authenticate, async (req, res) => {
    try {
        const { formId: rawFormId } = req.params;
        const formId = Array.isArray(rawFormId) ? rawFormId[0] : rawFormId;
        const form = await dbPostgres_1.admissionDB.getAdmissionFormById(formId);
        if (!form) {
            res.status(404).json({ success: false, error: 'Form not found' });
            return;
        }
        // Authorization: student can only see their own, admin can see all
        if (req.user.role !== 'admin' && req.user.role !== 'faculty' && form.email !== req.user.email) {
            res.status(403).json({ success: false, error: 'Not authorized' });
            return;
        }
        res.json({ success: true, data: form });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// PUT /api/admissions/forms/:formId - Update admission form (only if DRAFT)
router.put('/forms/:formId', auth_1.authenticate, rateLimiter_1.admissionRateLimiters.updateForm, async (req, res) => {
    try {
        const { formId: rawFormId } = req.params;
        const formId = Array.isArray(rawFormId) ? rawFormId[0] : rawFormId;
        const form = await dbPostgres_1.admissionDB.getAdmissionFormById(formId);
        if (!form) {
            res.status(404).json({ success: false, error: 'Form not found' });
            return;
        }
        if (form.status !== 'DRAFT') {
            res.status(400).json({ success: false, error: 'Cannot update submitted form' });
            return;
        }
        // Authorization
        if (req.user.role !== 'admin' && req.user.role !== 'faculty' && form.email !== req.user.email) {
            res.status(403).json({ success: false, error: 'Not authorized' });
            return;
        }
        await dbPostgres_1.admissionDB.updateAdmissionForm(formId, req.body);
        const updated = await dbPostgres_1.admissionDB.getAdmissionFormById(formId);
        res.json({ success: true, data: updated, message: 'Form updated' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admissions/forms/:formId/submit - Submit admission form
router.post('/forms/:formId/submit', auth_1.authenticate, rateLimiter_1.admissionRateLimiters.submitForm, async (req, res) => {
    try {
        const { formId: rawFormId } = req.params;
        const formId = Array.isArray(rawFormId) ? rawFormId[0] : rawFormId;
        const form = await dbPostgres_1.admissionDB.getAdmissionFormById(formId);
        if (!form) {
            res.status(404).json({ success: false, error: 'Form not found' });
            return;
        }
        if (form.status !== 'DRAFT') {
            res.status(400).json({ success: false, error: 'Form already submitted' });
            return;
        }
        // Authorization
        if (req.user.role !== 'admin' && req.user.role !== 'faculty' && form.email !== req.user.email) {
            res.status(403).json({ success: false, error: 'Not authorized' });
            return;
        }
        // Validate required fields
        const requiredFields = ['fullName', 'dob', 'gender', 'category', 'email', 'mobile', 'qualifyingExam', 'boardUniversity', 'passingYear'];
        for (const field of requiredFields) {
            if (!form[field.replace(/([A-Z])/g, '_$1').toLowerCase()] && !req.body[field]) {
                res.status(400).json({ success: false, error: `Missing required field: ${field}` });
                return;
            }
        }
        // Check documents
        const docFields = ['photoUrl', 'signatureUrl', 'idProofUrl', 'marksheetUrl'];
        const missingDocs = docFields.filter(f => !form[f.replace(/([A-Z])/g, '_$1').toLowerCase()]);
        if (missingDocs.length > 0) {
            res.status(400).json({ success: false, error: `Missing documents: ${missingDocs.join(', ')}` });
            return;
        }
        // Submit form
        await dbPostgres_1.admissionDB.submitAdmissionForm(formId);
        // Create payment record for application fee
        const payment = await dbPostgres_1.lmsDB.createPayment({
            userId: req.user.userId,
            courseId: form.exam_id,
            amount: form.application_fee || 1000,
            currency: 'INR',
            status: 'CREATED',
            email: form.email,
            contact: form.mobile,
            method: 'online',
            razorpayOrderId: 'order_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9)
        });
        // Update form with payment ID
        await dbPostgres_1.admissionDB.updateAdmissionForm(formId, { paymentId: payment.id, paymentStatus: 'PENDING' });
        const updated = await dbPostgres_1.admissionDB.getAdmissionFormById(formId);
        res.json({ success: true, data: updated, message: 'Form submitted. Proceed to payment.', payment });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admissions/forms/:formId/payment-success - Mark payment as successful
router.post('/forms/:formId/payment-success', auth_1.authenticate, async (req, res) => {
    try {
        const { formId: rawFormId } = req.params;
        const formId = Array.isArray(rawFormId) ? rawFormId[0] : rawFormId;
        const { paymentId, razorpayPaymentId, razorpaySignature } = req.body;
        const form = await dbPostgres_1.admissionDB.getAdmissionFormById(formId);
        if (!form) {
            res.status(404).json({ success: false, error: 'Form not found' });
            return;
        }
        // Update payment
        await dbPostgres_1.lmsDB.updatePayment(paymentId || form.payment_id, {
            status: 'PAID',
            razorpayPaymentId,
            razorpaySignature
        });
        // Update form status
        await dbPostgres_1.admissionDB.updateAdmissionForm(formId, { paymentStatus: 'PAID', status: 'CONFIRMED', confirmedAt: new Date().toISOString() });
        const updated = await dbPostgres_1.admissionDB.getAdmissionFormById(formId);
        res.json({ success: true, data: updated, message: 'Payment confirmed. Application confirmed!' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ============================================
// ADMISSION FORM - Admin Routes
// ============================================
// GET /api/admissions/admin/forms - List all forms with filters
router.get('/admin/forms', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { examId, status, category, page = 1, limit = 50 } = req.query;
        const filters = {};
        if (examId)
            filters.examId = examId;
        if (status)
            filters.status = status;
        if (category)
            filters.category = category;
        filters.limit = parseInt(limit);
        filters.offset = (parseInt(page) - 1) * parseInt(limit);
        const [forms, total] = await Promise.all([
            dbPostgres_1.admissionDB.getAdmissionForms(filters),
            dbPostgres_1.admissionDB.getAdmissionFormCount(filters)
        ]);
        res.json({
            success: true,
            data: forms,
            pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / parseInt(limit)) }
        });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// PUT /api/admissions/admin/forms/:formId/review - Review application
router.put('/admin/forms/:formId/review', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { formId: rawFormId } = req.params;
        const formId = Array.isArray(rawFormId) ? rawFormId[0] : rawFormId;
        const { status, rejectionReason } = req.body;
        const form = await dbPostgres_1.admissionDB.getAdmissionFormById(formId);
        if (!form) {
            res.status(404).json({ success: false, error: 'Form not found' });
            return;
        }
        const validStatuses = ['UNDER_REVIEW', 'DOCUMENTS_VERIFIED', 'PAYMENT_PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED'];
        if (!validStatuses.includes(status)) {
            res.status(400).json({ success: false, error: 'Invalid status' });
            return;
        }
        await dbPostgres_1.admissionDB.reviewAdmissionForm(formId, req.user.userId, status, rejectionReason);
        const updated = await dbPostgres_1.admissionDB.getAdmissionFormById(formId);
        res.json({ success: true, data: updated, message: `Form ${status.toLowerCase()}` });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/admissions/admin/stats/:examId - Get admission statistics
router.get('/admin/stats/:examId', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { examId: rawExamId } = req.params;
        const examId = Array.isArray(rawExamId) ? rawExamId[0] : rawExamId;
        const stats = await dbPostgres_1.admissionDB.getAdmissionStats(examId);
        res.json({ success: true, data: stats || {} });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ============================================
// EXAM CENTERS - Admin Routes
// ============================================
// GET /api/admissions/admin/centers/all - List ALL exam centers (across all exams)
router.get('/admin/centers/all', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const centers = await dbPostgres_1.admissionDB.getExamCenters(null, false); // null examId = all centers
        res.json({ success: true, data: centers });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/admissions/admin/centers/:examId - List exam centers for specific exam
router.get('/admin/centers/:examId', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { examId: rawExamId } = req.params;
        const examId = Array.isArray(rawExamId) ? rawExamId[0] : rawExamId;
        const centers = await dbPostgres_1.admissionDB.getExamCenters(examId, false);
        res.json({ success: true, data: centers });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admissions/admin/centers - Create exam center
router.post('/admin/centers', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const center = await dbPostgres_1.admissionDB.createExamCenter(req.body);
        res.status(201).json({ success: true, data: center, message: 'Center created' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// PUT /api/admissions/admin/centers/:centerId - Update exam center
router.put('/admin/centers/:centerId', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { centerId: rawCenterId } = req.params;
        const centerId = Array.isArray(rawCenterId) ? rawCenterId[0] : rawCenterId;
        await dbPostgres_1.admissionDB.updateExamCenter(centerId, req.body);
        const updated = await dbPostgres_1.admissionDB.getExamCenterById(centerId);
        res.json({ success: true, data: updated, message: 'Center updated' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ============================================
// EXAM SHIFTS - Admin Routes
// ============================================
// GET /api/admissions/admin/shifts/all - List ALL exam shifts (across all exams)
router.get('/admin/shifts/all', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const shifts = await dbPostgres_1.admissionDB.getExamShifts(null); // null examId = all shifts
        res.json({ success: true, data: shifts });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/admissions/admin/shifts/:examId - List exam shifts for specific exam
router.get('/admin/shifts/:examId', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { examId: rawExamId } = req.params;
        const examId = Array.isArray(rawExamId) ? rawExamId[0] : rawExamId;
        const shifts = await dbPostgres_1.admissionDB.getExamShifts(examId);
        res.json({ success: true, data: shifts });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admissions/admin/shifts - Create exam shift
router.post('/admin/shifts', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const shift = await dbPostgres_1.admissionDB.createExamShift(req.body);
        res.status(201).json({ success: true, data: shift, message: 'Shift created' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ============================================
// ADMIT CARDS - Student Routes
// ============================================
// GET /api/admissions/admit-card/me - Get my admit card
router.get('/admit-card/me', auth_1.authenticate, async (req, res) => {
    try {
        // Find confirmed admission form
        const forms = await dbPostgres_1.admissionDB.getAdmissionForms({ email: req.user.email, status: 'CONFIRMED' });
        if (forms.length === 0) {
            res.status(404).json({ success: false, error: 'No confirmed application found' });
            return;
        }
        // Get admit card for the first confirmed form
        const form = forms[0];
        const admitCard = await dbPostgres_1.admissionDB.getAdmitCardByFormId(form.id);
        if (!admitCard) {
            res.status(404).json({ success: false, error: 'Admit card not generated yet' });
            return;
        }
        res.json({ success: true, data: admitCard });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admissions/admit-card/download - Mark admit card as downloaded
router.post('/admit-card/download', auth_1.authenticate, async (req, res) => {
    try {
        const { admitCardId } = req.body;
        const admitCard = await dbPostgres_1.admissionDB.getAdmitCardById(admitCardId);
        if (!admitCard) {
            res.status(404).json({ success: false, error: 'Admit card not found' });
            return;
        }
        // Authorization
        const form = await dbPostgres_1.admissionDB.getAdmissionFormById(admitCard.form_id);
        if (req.user.role !== 'admin' && req.user.role !== 'faculty' && form?.email !== req.user.email) {
            res.status(403).json({ success: false, error: 'Not authorized' });
            return;
        }
        await dbPostgres_1.admissionDB.markAdmitCardDownloaded(admitCardId, req.user.userId);
        res.json({ success: true, message: 'Download recorded' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ============================================
// ADMIT CARDS - Admin Routes
// ============================================
// POST /api/admissions/admin/admit-cards/generate - Generate admit cards for confirmed applications
router.post('/admin/admit-cards/generate', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { examId, centerId, shiftId } = req.body;
        // Get confirmed forms
        const forms = await dbPostgres_1.admissionDB.getAdmissionForms({ examId, status: 'CONFIRMED' });
        // Filter forms without admit cards
        const formsWithoutCards = [];
        for (const form of forms) {
            const existing = await dbPostgres_1.admissionDB.getAdmitCardByFormId(form.id);
            if (!existing)
                formsWithoutCards.push(form);
        }
        if (formsWithoutCards.length === 0) {
            res.json({ success: true, data: { generated: 0 }, message: 'All admit cards already generated' });
            return;
        }
        // Get center and shift details
        const center = await dbPostgres_1.admissionDB.getExamCenterById(centerId);
        const shift = await dbPostgres_1.admissionDB.getExamShiftById(shiftId);
        const exam = await dbPostgres_1.lmsDB.getCourseById(examId);
        if (!center || !shift || !exam) {
            res.status(400).json({ success: false, error: 'Invalid center, shift, or exam' });
            return;
        }
        // Check capacity
        const currentAllocated = await dbPostgres_1.admissionDB.getAdmitCards({ examCenterId: centerId, examShiftId: shiftId });
        if (currentAllocated.length + formsWithoutCards.length > (center.total_capacity || 500)) {
            res.status(400).json({ success: false, error: 'Center capacity exceeded' });
            return;
        }
        // Generate admit cards
        const generated = [];
        for (const form of formsWithoutCards) {
            const card = await dbPostgres_1.admissionDB.createAdmitCard({
                formId: form.id,
                examId: exam.id,
                examCenterId: center.id,
                examShiftId: shift.id,
                examName: exam.title,
                examDate: shift.shift_date,
                shiftName: shift.shift_name,
                reportingTime: shift.reporting_time,
                gateClosingTime: shift.gate_closing_time,
                examStartTime: shift.start_time,
                examEndTime: shift.end_time,
                centerName: center.name,
                centerAddress: `${center.address_line1}, ${center.city}, ${center.state} - ${center.pincode}`,
                centerCode: center.code,
                candidateName: form.full_name,
                candidatePhotoUrl: form.photo_url,
                candidateSignatureUrl: form.signature_url,
                fatherName: form.father_name,
                motherName: form.mother_name,
                category: form.category,
                dob: form.dob,
                gender: form.gender,
                barcodeData: `${form.form_number}-${center.code}-${shift.shift_name.charAt(0)}`
            });
            generated.push(card);
        }
        // Update center allocation
        await dbPostgres_1.admissionDB.incrementCenterAllocation(centerId, generated.length);
        await dbPostgres_1.admissionDB.updateExamShiftAllocatedCount(shiftId, (shift.allocated_count || 0) + generated.length);
        res.json({ success: true, data: { generated: generated.length, cards: generated }, message: `Generated ${generated.length} admit cards` });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/admissions/admin/admit-cards - List admit cards
router.get('/admin/admit-cards', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { examCenterId, examShiftId, isDownloaded, page = 1, limit = 50 } = req.query;
        const filters = {};
        if (examCenterId)
            filters.examCenterId = examCenterId;
        if (examShiftId)
            filters.examShiftId = examShiftId;
        if (isDownloaded !== undefined)
            filters.isDownloaded = isDownloaded === 'true';
        filters.limit = parseInt(limit);
        filters.offset = (parseInt(page) - 1) * parseInt(limit);
        const cards = await dbPostgres_1.admissionDB.getAdmitCards(filters);
        res.json({ success: true, data: cards });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/admissions/admin/admit-cards/center-stats - Center allocation statistics
router.get('/admin/admit-cards/center-stats', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { examId } = req.query;
        const stats = await dbPostgres_1.admissionDB.getCenterAllocationStats(examId);
        res.json({ success: true, data: stats });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admissions/admin/centers/auto-allot - Automatic center allotment based on preferences
router.post('/admin/centers/auto-allot', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { examId } = req.body;
        if (!examId) {
            res.status(400).json({ success: false, error: 'examId is required' });
            return;
        }
        // Read Bihar offline settings from admin-controlled system settings
        const offlineMode = await dbPostgres_1.systemDB.getSettingValue('admission.center_allotment.offline_mode', false);
        const offlineCenters = await dbPostgres_1.systemDB.getSettingValue('admission.center_allotment.offline_centers', []);
        const strategy = await dbPostgres_1.systemDB.getSettingValue('admission.center_allotment.strategy', 'preference_first');
        const { autoAllotCenters } = require('../scripts/auto-allot-centers');
        const results = await autoAllotCenters(examId, {
            strategy,
            shiftPreference: null,
            examMode: offlineMode === true ? 'offline' : 'online',
            offlineModeCenters: offlineCenters || null
        });
        res.json({ success: true, data: results, message: `Allotted ${results.allotted} students, ${results.failed} failed` });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/admissions/admin/centers/auto-allot/preview - Preview allotment without committing
router.get('/admin/centers/auto-allot/preview', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { examId } = req.query;
        if (!examId) {
            res.status(400).json({ success: false, error: 'examId is required' });
            return;
        }
        // Read Bihar offline settings from admin-controlled system settings
        const offlineMode = await dbPostgres_1.systemDB.getSettingValue('admission.center_allotment.offline_mode', false);
        const offlineCenters = await dbPostgres_1.systemDB.getSettingValue('admission.center_allotment.offline_centers', []);
        const strategy = await dbPostgres_1.systemDB.getSettingValue('admission.center_allotment.strategy', 'preference_first');
        const { autoAllotCenters } = require('../scripts/auto-allot-centers');
        const results = await autoAllotCenters(examId, {
            strategy,
            shiftPreference: null,
            examMode: offlineMode === true ? 'offline' : 'online',
            offlineModeCenters: offlineCenters || null,
            dryRun: true
        });
        res.json({ success: true, data: results, message: `Preview: ${results.allotted} would be allotted, ${results.failed} would fail` });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ============================================
// EXAM ATTENDANCE (Offline) - Admin/Invigilator Routes
// ============================================
// POST /api/admissions/attendance/checkin - Student check-in
router.post('/attendance/checkin', auth_1.authenticate, async (req, res) => {
    try {
        const { admitCardNumber, checkInMethod, biometricData, livePhotoUrl, faceMatchScore, idProofType, idProofNumber, verifiedBy } = req.body;
        const admitCard = await dbPostgres_1.admissionDB.getAdmitCardByNumber(admitCardNumber);
        if (!admitCard) {
            res.status(404).json({ success: false, error: 'Invalid admit card' });
            return;
        }
        // Check if already checked in
        const existing = await dbPostgres_1.admissionDB.getExamAttendanceByAdmitCardId(admitCard.id);
        if (existing) {
            res.status(400).json({ success: false, error: 'Already checked in', data: existing });
            return;
        }
        const attendance = await dbPostgres_1.admissionDB.createExamAttendance({
            admitCardId: admitCard.id,
            formId: admitCard.form_id,
            examShiftId: admitCard.exam_shift_id,
            checkInTime: new Date().toISOString(),
            checkInMethod: checkInMethod || 'qr_scan',
            verifiedBy: verifiedBy || req.user.userId,
            biometricVerified: !!biometricData,
            biometricData,
            livePhotoUrl,
            faceMatchScore,
            faceVerified: faceMatchScore && faceMatchScore > 0.7,
            idProofVerified: !!idProofType,
            idProofType,
            idProofNumber,
            status: 'PRESENT'
        });
        res.json({ success: true, data: attendance, message: 'Check-in successful' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/admissions/attendance/shift/:shiftId - Get attendance for shift
router.get('/attendance/shift/:shiftId', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { shiftId: rawShiftId } = req.params;
        const shiftId = Array.isArray(rawShiftId) ? rawShiftId[0] : rawShiftId;
        const attendance = await dbPostgres_1.admissionDB.getExamAttendanceByShift(shiftId);
        res.json({ success: true, data: attendance });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ============================================
// ONLINE EXAM SESSIONS - Student Routes
// ============================================
// GET /api/admissions/online/session/me - Get my online exam session
router.get('/online/session/me', auth_1.authenticate, async (req, res) => {
    try {
        // Find confirmed admission form
        const forms = await dbPostgres_1.admissionDB.getAdmissionForms({ email: req.user.email, status: 'CONFIRMED' });
        if (forms.length === 0) {
            res.status(404).json({ success: false, error: 'No confirmed application found' });
            return;
        }
        const form = forms[0];
        const admitCard = await dbPostgres_1.admissionDB.getAdmitCardByFormId(form.id);
        if (!admitCard) {
            res.status(404).json({ success: false, error: 'Admit card not generated' });
            return;
        }
        const session = await dbPostgres_1.admissionDB.getOnlineExamSessionByAdmitCardId(admitCard.id);
        if (!session) {
            // Create session if not exists
            const newSession = await dbPostgres_1.admissionDB.createOnlineExamSession({
                admitCardId: admitCard.id,
                formId: form.id,
                examShiftId: admitCard.exam_shift_id,
                userAgent: req.get('User-Agent'),
                ipAddress: req.ip,
                screenResolution: req.body.screenResolution,
                timezone: req.body.timezone,
                browserFingerprint: req.body.browserFingerprint,
                deviceId: req.body.deviceId,
                scheduledEndTime: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(), // 3 hours
                timeRemainingSeconds: 3 * 60 * 60
            });
            res.json({ success: true, data: newSession });
            return;
        }
        res.json({ success: true, data: session });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admissions/online/session/start - Start exam session
router.post('/online/session/start', auth_1.authenticate, async (req, res) => {
    try {
        const { sessionId } = req.body;
        const session = await dbPostgres_1.admissionDB.getOnlineExamSessionById(sessionId);
        if (!session) {
            res.status(404).json({ success: false, error: 'Session not found' });
            return;
        }
        if (session.status !== 'NOT_STARTED' && session.status !== 'LOGGED_IN') {
            res.status(400).json({ success: false, error: `Cannot start exam in ${session.status} status` });
            return;
        }
        // Authorization
        const form = await dbPostgres_1.admissionDB.getAdmissionFormById(session.form_id);
        if (form?.email !== req.user.email) {
            res.status(403).json({ success: false, error: 'Not authorized' });
            return;
        }
        await dbPostgres_1.admissionDB.updateOnlineExamSession(sessionId, {
            status: 'IN_PROGRESS',
            loginTime: new Date().toISOString(),
            examStartTime: new Date().toISOString()
        });
        const updated = await dbPostgres_1.admissionDB.getOnlineExamSessionById(sessionId);
        res.json({ success: true, data: updated, message: 'Exam started' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admissions/online/session/heartbeat - Session heartbeat with proctor data
router.post('/online/session/heartbeat', auth_1.authenticate, async (req, res) => {
    try {
        const { sessionId, proctorData, answers, timeRemaining } = req.body;
        const session = await dbPostgres_1.admissionDB.getOnlineExamSessionById(sessionId);
        if (!session) {
            res.status(404).json({ success: false, error: 'Session not found' });
            return;
        }
        // Authorization
        const form = await dbPostgres_1.admissionDB.getAdmissionFormById(session.form_id);
        if (form?.email !== req.user.email) {
            res.status(403).json({ success: false, error: 'Not authorized' });
            return;
        }
        // Update session with proctor data
        const updates = {
            lastHeartbeatAt: new Date().toISOString(),
            timeRemainingSeconds: timeRemaining || session.time_remaining_seconds
        };
        if (proctorData) {
            if (proctorData.fullscreenExited)
                updates.fullscreenExitsCount = (session.fullscreen_exits_count || 0) + 1;
            if (proctorData.tabSwitched) {
                updates.tabSwitchesCount = (session.tab_switches_count || 0) + 1;
                updates.warningCount = (session.warning_count || 0) + 1; // Each tab switch = warning
            }
            if (proctorData.copyPasteAttempt) {
                updates.copyPasteAttempts = (session.copy_paste_attempts || 0) + 1;
                updates.warningCount = (session.warning_count || 0) + 1;
            }
            if (proctorData.rightClickAttempt) {
                updates.rightClickAttempts = (session.right_click_attempts || 0) + 1;
                updates.warningCount = (session.warning_count || 0) + 1;
            }
            if (proctorData.devtoolsOpened || proctorData.devtoolsOpen) {
                updates.devtoolsOpenedCount = (session.devtools_opened_count || 0) + 1;
                updates.criticalViolationCount = (session.critical_violation_count || 0) + 1; // DevTools = critical
            }
            if (proctorData.faceDetected !== undefined)
                updates.faceDetected = proctorData.faceDetected;
            if (proctorData.faceMissing)
                updates.faceMissingDurationSeconds = (session.face_missing_duration_seconds || 0) + (proctorData.missingDuration || 0);
            if (proctorData.multipleFaces) {
                updates.multipleFacesDetectedCount = (session.multiple_faces_detected_count || 0) + 1;
                updates.warningCount = (session.warning_count || 0) + 1; // Multiple faces = warning
            }
            if (proctorData.lookingAway) {
                updates.lookingAwayCount = (session.looking_away_count || 0) + 1;
                updates.warningCount = (session.warning_count || 0) + 1; // Looking away = warning
            }
            // Update violation counts based on proctor data
            if (proctorData.violations) {
                updates.violationCount = (session.violation_count || 0) + proctorData.violations.length;
                updates.warningCount = (session.warning_count || 0) + proctorData.violations.filter((v) => v.severity === 'warning').length;
                updates.criticalViolationCount = (session.critical_violation_count || 0) + proctorData.violations.filter((v) => v.severity === 'critical').length;
            }
            // Also track total violations
            updates.violationCount = (session.violation_count || 0) +
                (proctorData.tabSwitched ? 1 : 0) +
                (proctorData.copyPasteAttempt ? 1 : 0) +
                (proctorData.rightClickAttempt ? 1 : 0) +
                (proctorData.devtoolsOpened ? 1 : 0) +
                (proctorData.multipleFaces ? 1 : 0) +
                (proctorData.lookingAway ? 1 : 0);
        }
        // Auto-submit check
        if (updates.criticalViolationCount >= 1 || updates.warningCount >= 3) {
            updates.autoSubmitted = true;
            updates.autoSubmitReason = updates.criticalViolationCount > 0 ? 'Critical proctoring violation' : 'Too many warnings';
            updates.status = 'AUTO_SUBMITTED';
            updates.examEndTime = new Date().toISOString();
        }
        await dbPostgres_1.admissionDB.updateOnlineExamSession(sessionId, updates);
        // Save answers if provided
        if (answers && answers.length > 0) {
            let seq = 0;
            for (const ans of answers) {
                await dbPostgres_1.admissionDB.saveOnlineExamAnswer({
                    ...ans,
                    sessionId,
                    selectedOption: ans.answer,
                    timeSpentSeconds: ans.timeSpent,
                    isMarkedForReview: ans.markedForReview,
                    answerSequence: ++seq,
                    firstAnsweredAt: new Date().toISOString(),
                    lastChangedAt: new Date().toISOString(),
                    syncedAt: new Date().toISOString(),
                    isSynced: true
                });
            }
        }
        const updated = await dbPostgres_1.admissionDB.getOnlineExamSessionById(sessionId);
        res.json({ success: true, data: updated, autoSubmit: updates.autoSubmitted || false });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admissions/online/session/submit - Submit exam
router.post('/online/session/submit', auth_1.authenticate, async (req, res) => {
    try {
        const { sessionId, answers, timeSpentSeconds } = req.body;
        const session = await dbPostgres_1.admissionDB.getOnlineExamSessionById(sessionId);
        if (!session) {
            res.status(404).json({ success: false, error: 'Session not found' });
            return;
        }
        // Authorization
        const form = await dbPostgres_1.admissionDB.getAdmissionFormById(session.form_id);
        if (form?.email !== req.user.email) {
            res.status(403).json({ success: false, error: 'Not authorized' });
            return;
        }
        if (session.status === 'COMPLETED' || session.status === 'AUTO_SUBMITTED') {
            res.status(400).json({ success: false, error: 'Exam already submitted' });
            return;
        }
        // Save final answers
        if (answers && answers.length > 0) {
            await dbPostgres_1.admissionDB.syncOnlineExamAnswers(sessionId, answers);
        }
        // Update session
        await dbPostgres_1.admissionDB.updateOnlineExamSession(sessionId, {
            status: 'COMPLETED',
            examEndTime: new Date().toISOString(),
            timeRemainingSeconds: 0
        });
        // Evaluate exam (async in background)
        // For now, trigger evaluation
        setImmediate(() => evaluateOnlineExam(sessionId));
        const updated = await dbPostgres_1.admissionDB.getOnlineExamSessionById(sessionId);
        res.json({ success: true, data: updated, message: 'Exam submitted. Results will be available shortly.' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ============================================
// ONLINE EXAM SESSIONS - Admin/Proctor Routes
// ============================================
// GET /api/admissions/admin/online/sessions - List online exam sessions
router.get('/admin/online/sessions', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { examShiftId, status, page = 1, limit = 50 } = req.query;
        const sessions = await dbPostgres_1.admissionDB.getOnlineExamSessionsByShift(examShiftId);
        let filtered = sessions;
        if (status) {
            filtered = sessions.filter((s) => s.status === status);
        }
        res.json({ success: true, data: filtered });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admissions/admin/online/sessions/:sessionId/terminate - Terminate session
router.post('/admin/online/sessions/:sessionId/terminate', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { sessionId: rawSessionId } = req.params;
        const sessionId = Array.isArray(rawSessionId) ? rawSessionId[0] : rawSessionId;
        const { reason } = req.body;
        await dbPostgres_1.admissionDB.updateOnlineExamSession(sessionId, {
            status: 'TERMINATED',
            terminatedBy: req.user.userId,
            terminatedAt: new Date().toISOString(),
            terminationReason: reason
        });
        res.json({ success: true, message: 'Session terminated' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ============================================
// EXAM RESULTS - Student Routes
// ============================================
// GET /api/admissions/results/me - Get my exam result
router.get('/results/me', auth_1.authenticate, async (req, res) => {
    try {
        const forms = await dbPostgres_1.admissionDB.getAdmissionForms({ email: req.user.email, status: 'CONFIRMED' });
        if (forms.length === 0) {
            res.status(404).json({ success: false, error: 'No confirmed application found' });
            return;
        }
        const form = forms[0];
        const result = await dbPostgres_1.admissionDB.getExamResultByFormId(form.id);
        if (!result) {
            res.status(404).json({ success: false, error: 'Result not available yet' });
            return;
        }
        // Only show if published
        if (result.result_status !== 'FINAL' && result.result_status !== 'PROVISIONAL') {
            res.status(404).json({ success: false, error: 'Result not published yet' });
            return;
        }
        res.json({ success: true, data: result });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ============================================
// EXAM RESULTS - Admin Routes
// ============================================
// GET /api/admissions/admin/results - List all results
router.get('/admin/results', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { examId, isQualified, resultStatus, page = 1, limit = 50 } = req.query;
        const filters = {};
        if (examId)
            filters.examId = examId;
        if (isQualified !== undefined)
            filters.isQualified = isQualified === 'true';
        if (resultStatus)
            filters.resultStatus = resultStatus;
        filters.limit = parseInt(limit);
        filters.offset = (parseInt(page) - 1) * parseInt(limit);
        const results = await dbPostgres_1.admissionDB.getExamResults(filters);
        res.json({ success: true, data: results });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admissions/admin/results/evaluate/:sessionId - Evaluate online exam
router.post('/admin/results/evaluate/:sessionId', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { sessionId: rawSessionId } = req.params;
        const sessionId = Array.isArray(rawSessionId) ? rawSessionId[0] : rawSessionId;
        await evaluateOnlineExam(sessionId);
        res.json({ success: true, message: 'Evaluation triggered' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admissions/admin/results/publish - Publish results
router.post('/admin/results/publish', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { examId, resultStatus = 'PROVISIONAL' } = req.body;
        // Get all results for exam
        const results = await dbPostgres_1.admissionDB.getExamResults({ examId });
        for (const result of results) {
            await dbPostgres_1.admissionDB.updateExamResult(result.id, { resultStatus, publishedAt: new Date().toISOString() });
        }
        res.json({ success: true, message: `Published ${results.length} results` });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ============================================
// COUNSELING - Student Routes
// ============================================
// GET /api/admissions/counseling/rounds/:examId - Get counseling rounds
router.get('/counseling/rounds/:examId', auth_1.authenticate, async (req, res) => {
    try {
        const { examId: rawExamId } = req.params;
        const examId = Array.isArray(rawExamId) ? rawExamId[0] : rawExamId;
        const rounds = await dbPostgres_1.admissionDB.getCounselingRounds(examId);
        res.json({ success: true, data: rounds });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/admissions/counseling/choices - Get my choices
router.get('/counseling/choices', auth_1.authenticate, async (req, res) => {
    try {
        const { counselingRoundId } = req.query;
        const forms = await dbPostgres_1.admissionDB.getAdmissionForms({ email: req.user.email, status: 'CONFIRMED' });
        if (forms.length === 0) {
            res.json({ success: true, data: [] });
            return;
        }
        const form = forms[0];
        const roundId = counselingRoundId || (await dbPostgres_1.admissionDB.getCounselingRounds(form.exam_id))[0]?.id;
        if (!roundId) {
            res.json({ success: true, data: [] });
            return;
        }
        const choices = await dbPostgres_1.admissionDB.getStudentChoices(form.id, roundId);
        res.json({ success: true, data: choices });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admissions/counseling/choices - Save choices
router.post('/counseling/choices', auth_1.authenticate, async (req, res) => {
    try {
        const { counselingRoundId, choices } = req.body;
        const forms = await dbPostgres_1.admissionDB.getAdmissionForms({ email: req.user.email, status: 'CONFIRMED' });
        if (forms.length === 0) {
            res.status(404).json({ success: false, error: 'No confirmed application found' });
            return;
        }
        const form = forms[0];
        // Delete existing choices for this round
        const existing = await dbPostgres_1.admissionDB.getStudentChoices(form.id, counselingRoundId);
        // Note: In production, you'd want to delete old choices first
        // Create new choices
        const created = [];
        for (const choice of choices) {
            const createdChoice = await dbPostgres_1.admissionDB.createStudentChoice({
                formId: form.id,
                counselingRoundId,
                ...choice
            });
            created.push(createdChoice);
        }
        res.json({ success: true, data: created, message: 'Choices saved' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admissions/counseling/choices/lock - Lock choices
router.post('/counseling/choices/lock', auth_1.authenticate, async (req, res) => {
    try {
        const { counselingRoundId } = req.body;
        const forms = await dbPostgres_1.admissionDB.getAdmissionForms({ email: req.user.email, status: 'CONFIRMED' });
        if (forms.length === 0) {
            res.status(404).json({ success: false, error: 'No confirmed application found' });
            return;
        }
        const form = forms[0];
        await dbPostgres_1.admissionDB.lockStudentChoices(form.id, counselingRoundId, req.user.userId);
        res.json({ success: true, message: 'Choices locked successfully' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/admissions/counseling/allotment - Get my seat allotment
router.get('/counseling/allotment', auth_1.authenticate, async (req, res) => {
    try {
        const { counselingRoundId } = req.query;
        const forms = await dbPostgres_1.admissionDB.getAdmissionForms({ email: req.user.email, status: 'CONFIRMED' });
        if (forms.length === 0) {
            res.json({ success: true, data: null });
            return;
        }
        const form = forms[0];
        const roundId = counselingRoundId || (await dbPostgres_1.admissionDB.getCounselingRounds(form.exam_id))[0]?.id;
        if (!roundId) {
            res.json({ success: true, data: null });
            return;
        }
        const allotment = await dbPostgres_1.admissionDB.getSeatAllotmentByFormAndRound(form.id, roundId);
        res.json({ success: true, data: allotment });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admissions/counseling/allotment/accept - Accept seat allotment
router.post('/counseling/allotment/accept', auth_1.authenticate, async (req, res) => {
    try {
        const { allotmentId, floatOption = true, freezeOption = false, slideOption = false } = req.body;
        const allotment = await dbPostgres_1.admissionDB.getSeatAllotmentByFormAndRound(req.body.formId, req.body.counselingRoundId);
        if (!allotment) {
            res.status(404).json({ success: false, error: 'Allotment not found' });
            return;
        }
        await dbPostgres_1.admissionDB.updateSeatAllotment(allotment.id, {
            status: 'ACCEPTED',
            floatOption,
            freezeOption,
            slideOption,
            acceptedAt: new Date().toISOString()
        });
        res.json({ success: true, message: 'Seat accepted' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ============================================
// COUNSELING - Admin Routes
// ============================================
// POST /api/admissions/admin/counseling/rounds - Create counseling round
router.post('/admin/counseling/rounds', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const round = await dbPostgres_1.admissionDB.createCounselingRound(req.body);
        res.status(201).json({ success: true, data: round, message: 'Counseling round created' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/admissions/admin/counseling/rounds/:examId - List counseling rounds
router.get('/admin/counseling/rounds/:examId', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { examId: rawExamId } = req.params;
        const examId = Array.isArray(rawExamId) ? rawExamId[0] : rawExamId;
        const rounds = await dbPostgres_1.admissionDB.getCounselingRounds(examId);
        res.json({ success: true, data: rounds });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admissions/admin/institutes - Create institute
router.post('/admin/institutes', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const institute = await dbPostgres_1.admissionDB.createInstitute(req.body);
        res.status(201).json({ success: true, data: institute, message: 'Institute created' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/admissions/admin/institutes - List institutes
router.get('/admin/institutes', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { type, state } = req.query;
        const institutes = await dbPostgres_1.admissionDB.getInstitutes({ type: type, state: state });
        res.json({ success: true, data: institutes });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admissions/admin/programs - Create program
router.post('/admin/programs', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const program = await dbPostgres_1.admissionDB.createProgram(req.body);
        res.status(201).json({ success: true, data: program, message: 'Program created' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/admissions/admin/programs - List programs
router.get('/admin/programs', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { instituteId } = req.query;
        const programs = await dbPostgres_1.admissionDB.getPrograms({ instituteId: instituteId });
        res.json({ success: true, data: programs });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admissions/admin/seat-matrix - Create seat matrix
router.post('/admin/seat-matrix', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const matrix = await dbPostgres_1.admissionDB.createSeatMatrix(req.body);
        res.status(201).json({ success: true, data: matrix, message: 'Seat matrix created' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/admissions/admin/seat-matrix/:roundId - Get seat matrix for round
router.get('/admin/seat-matrix/:roundId', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { roundId: rawRoundId } = req.params;
        const roundId = Array.isArray(rawRoundId) ? rawRoundId[0] : rawRoundId;
        const matrix = await dbPostgres_1.admissionDB.getSeatMatrix(roundId);
        res.json({ success: true, data: matrix });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/admissions/admin/seat-allotments - List seat allotments
router.get('/admin/seat-allotments', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { counselingRoundId, status, instituteId } = req.query;
        const allotments = await dbPostgres_1.admissionDB.getSeatAllotments({ counselingRoundId: counselingRoundId, status: status, instituteId: instituteId });
        res.json({ success: true, data: allotments });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// POST /api/admissions/admin/seat-allotments/run - Run seat allotment algorithm
router.post('/admin/seat-allotments/run', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { counselingRoundId } = req.body;
        // Trigger seat allotment algorithm (async)
        setImmediate(() => runSeatAllotment(counselingRoundId));
        res.json({ success: true, message: 'Seat allotment started' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// GET /api/admissions/admin/counseling/seat-stats/:roundId - Get counseling seat statistics
router.get('/admin/counseling/seat-stats/:roundId', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { roundId: rawRoundId } = req.params;
        const roundId = Array.isArray(rawRoundId) ? rawRoundId[0] : rawRoundId;
        const stats = await dbPostgres_1.admissionDB.getCounselingSeatStats(roundId);
        res.json({ success: true, data: stats });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ============================================
// DOCUMENT VERIFICATION - Admin Routes
// ============================================
// GET /api/admissions/admin/documents/:formId - Get document verification status
router.get('/admin/documents/:formId', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { formId: rawFormId } = req.params;
        const formId = Array.isArray(rawFormId) ? rawFormId[0] : rawFormId;
        const { counselingRoundId } = req.query;
        const dv = await dbPostgres_1.admissionDB.getDocumentVerification(formId, counselingRoundId);
        res.json({ success: true, data: dv });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// PUT /api/admissions/admin/documents/:docId - Update document verification
router.put('/admin/documents/:docId', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { docId: rawDocId } = req.params;
        const docId = Array.isArray(rawDocId) ? rawDocId[0] : rawDocId;
        await dbPostgres_1.admissionDB.updateDocumentVerification(docId, {
            ...req.body,
            verifiedBy: req.user.userId,
            verifiedAt: new Date().toISOString()
        });
        res.json({ success: true, message: 'Document verification updated' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ============================================
// BULK IMPORT - Admin Routes
// ============================================
// POST /api/admissions/admin/bulk-import/forms - Bulk import admission forms
router.post('/admin/bulk-import/forms', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        const { forms } = req.body;
        if (!Array.isArray(forms) || forms.length === 0) {
            res.status(400).json({ success: false, error: 'Invalid forms data' });
            return;
        }
        const created = await dbPostgres_1.admissionDB.bulkCreateAdmissionForms(forms);
        res.json({ success: true, data: { imported: created.length }, message: `Imported ${created.length} forms` });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ============================================
// ANALYTICS - Admin Routes
// ============================================
// GET /api/admissions/admin/analytics/refresh - Refresh materialized views
router.post('/admin/analytics/refresh', auth_1.authenticate, role_1.requireAdmin, async (req, res) => {
    try {
        await dbPostgres_1.admissionDB.refreshAnalytics();
        res.json({ success: true, message: 'Analytics refreshed' });
    }
    catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});
// ============================================
// HELPER FUNCTIONS
// ============================================
async function evaluateOnlineExam(sessionId) {
    try {
        const session = await dbPostgres_1.admissionDB.getOnlineExamSessionById(sessionId);
        if (!session)
            return;
        const answers = await dbPostgres_1.admissionDB.getOnlineExamAnswers(sessionId);
        if (answers.length === 0)
            return;
        // Get quiz questions for the exam
        // For now, use the course's quiz questions
        const form = await dbPostgres_1.admissionDB.getAdmissionFormById(session.form_id);
        if (!form)
            return;
        const quizzes = await dbPostgres_1.lmsDB.getQuizzesByCourseId(form.exam_id);
        if (quizzes.length === 0)
            return;
        // Evaluate against first quiz (in production, match by exam)
        const quiz = quizzes[0];
        const questions = await dbPostgres_1.lmsDB.getQuestionsByQuizId(quiz.id);
        let score = 0;
        let totalMarks = 0;
        let physicsScore = 0, chemistryScore = 0, mathematicsScore = 0;
        let attemptedQuestions = 0, correctAnswers = 0, incorrectAnswers = 0;
        const questionMap = new Map(questions.map((q) => [q.id, q]));
        for (const ans of answers) {
            const question = questionMap.get(ans.question_id);
            if (!question)
                continue;
            totalMarks += Number(question.marks) || 1;
            attemptedQuestions++;
            const isCorrect = ans.selected_option && String(ans.selected_option) === String(question.correct_answer);
            if (isCorrect) {
                score += Number(question.marks) || 1;
                correctAnswers++;
                // Subject-wise scoring
                if (question.tags) {
                    const tags = typeof question.tags === 'string' ? JSON.parse(question.tags) : question.tags;
                    if (tags?.includes('physics'))
                        physicsScore += Number(question.marks) || 1;
                    else if (tags?.includes('chemistry'))
                        chemistryScore += Number(question.marks) || 1;
                    else if (tags?.includes('mathematics'))
                        mathematicsScore += Number(question.marks) || 1;
                }
            }
            else {
                incorrectAnswers++;
            }
        }
        const unansweredQuestions = questions.length - attemptedQuestions;
        const percentage = totalMarks > 0 ? Math.round((score / totalMarks) * 100) : 0;
        // Check if already has result
        let result = await dbPostgres_1.admissionDB.getExamResultByFormId(session.form_id);
        if (result) {
            await dbPostgres_1.admissionDB.updateExamResult(result.id, {
                totalQuestions: questions.length,
                attemptedQuestions,
                correctAnswers,
                incorrectAnswers,
                unansweredQuestions,
                markedForReview: answers.filter(a => a.is_marked_for_review).length,
                physicsScore,
                chemistryScore,
                mathematicsScore,
                totalScore: score,
                maxPossibleScore: totalMarks,
                percentage,
                evaluatedAt: new Date().toISOString(),
                evaluatedBy: 'system',
                resultStatus: 'PROVISIONAL'
            });
        }
        else {
            await dbPostgres_1.admissionDB.createExamResult({
                formId: session.form_id,
                sessionId: session.id,
                totalQuestions: questions.length,
                attemptedQuestions,
                correctAnswers,
                incorrectAnswers,
                unansweredQuestions,
                markedForReview: answers.filter(a => a.is_marked_for_review).length,
                physicsScore,
                chemistryScore,
                mathematicsScore,
                totalScore: score,
                maxPossibleScore: totalMarks,
                percentage,
                evaluatedAt: new Date().toISOString(),
                evaluatedBy: 'system',
                resultStatus: 'PROVISIONAL'
            });
        }
    }
    catch (err) {
        console.error('Evaluation error:', err);
    }
}
async function runSeatAllotment(counselingRoundId) {
    try {
        // This is a simplified version - in production, implement proper seat allotment algorithm
        // 1. Get all locked choices ordered by rank
        // 2. Get seat matrix
        // 3. Allot seats based on merit, category, preferences
        // 4. Create seat_allotments records
        console.log(`Running seat allotment for round ${counselingRoundId}`);
        // Get seat matrix
        const seatMatrix = await dbPostgres_1.admissionDB.getSeatMatrix(counselingRoundId);
        // Get all students with results ordered by rank
        const results = await dbPostgres_1.admissionDB.getExamResults({});
        const qualifiedResults = results.filter((r) => r.is_qualified).sort((a, b) => (a.all_india_rank || 999999) - (b.all_india_rank || 999999));
        // For each student in rank order
        for (const result of qualifiedResults) {
            const form = await dbPostgres_1.admissionDB.getAdmissionFormById(result.form_id);
            if (!form)
                continue;
            // Get student's locked choices
            const choices = await dbPostgres_1.admissionDB.getStudentChoices(form.id, counselingRoundId);
            const lockedChoices = choices.filter((c) => c.is_locked).sort((a, b) => a.choice_number - b.choice_number);
            // Try to allot seat
            for (const choice of lockedChoices) {
                const matrix = seatMatrix.find((m) => m.program_id === choice.program_id);
                if (!matrix || matrix.seats_vacant <= 0)
                    continue;
                // Check category availability
                const categoryField = `${choice.seat_category}_seats`;
                if (!matrix[categoryField] || matrix[categoryField] <= 0)
                    continue;
                // Allot seat
                await dbPostgres_1.admissionDB.createSeatAllotment({
                    formId: form.id,
                    counselingRoundId,
                    programId: choice.program_id,
                    instituteId: choice.institute_id,
                    allottedCategory: choice.seat_category,
                    choiceNumber: choice.choice_number,
                    status: 'ALLOTTED'
                });
                // Update seat matrix
                await dbPostgres_1.admissionDB.updateSeatMatrixFilled(counselingRoundId, choice.program_id, matrix.seats_filled + 1);
                break;
            }
        }
        console.log('Seat allotment completed');
    }
    catch (err) {
        console.error('Seat allotment error:', err);
    }
}
exports.default = router;
