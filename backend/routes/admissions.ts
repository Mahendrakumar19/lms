import { requireControl } from '../middleware/systemControls';
import { Router, Request, Response } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth';
import { requireRole, requireSuperAdmin, requireAdmin, requireStudent } from '../middleware/role';
import { lmsDB, admissionDB, analyticsDB, systemDB } from '../dbPostgres';
import { admissionRateLimiters } from '../middleware/rateLimiter';
import { v4 as uuidv4 } from 'uuid';
import { orgOf, belongsToOrg, crossOrg, loadCourseInOrg, inOrg, checkOwner, isStaff as isStaffUser } from '../services/tenant';
import { verifyHmacSignature } from '../services/razorpayWebhook';
import { razorpay } from '../services/razorpay';
import { evaluatePending, evaluateSession, resultVisible, startById } from '../services/admissionExam';
import { LiveExamError } from '../services/liveExam';

const router = Router();

const centerPreferencesInOrg = [1, 2, 3].map((n) => inOrg('center', `body.examCenterPreference${n}`, { optional: true }));

// Applicants fill in their details; the state of the application and its payment is set by the server
// (or by an admin through the review route). Students also cannot file a form under another email.
function applicantFields(req: AuthRequest): any {
  const {
    id, userId, formNumber, status, applicationFee, paymentId, paymentStatus,
    reviewedBy, reviewedAt, rejectionReason, submittedAt, confirmedAt, ...fields
  } = req.body || {};
  if (!isStaffUser(req) && fields.email !== undefined) fields.email = req.user!.email;
  return fields;
}

// ============================================
// PUBLIC ROUTES (no auth) - must be declared before parameterized routes
// ============================================

// GET /api/admissions/public/exam/:examId - Get exam details + centers + rounds (for admission form page)
router.get('/public/exam/:examId', async (req: Request, res: Response) => {
  try {
    const { examId: rawExamId } = req.params;
    const examId = Array.isArray(rawExamId) ? rawExamId[0] : rawExamId;

    const exam = await lmsDB.getCourseById(examId);
    if (!exam || !exam.isPublished || !belongsToOrg(exam, orgOf(req))) {
      res.status(404).json({ success: false, error: 'Exam not found' });
      return;
    }

    // Get exam centers
    const centers = await admissionDB.getExamCenters(exam.id);
    const activeCenters = centers.filter((c: any) => c.is_active);

    // Get counseling rounds
    const rounds = await admissionDB.getCounselingRounds(exam.id);

    res.json({
      success: true,
      data: {
        exam,
        centers: activeCenters,
        counselingRounds: rounds
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admissions/forms - Create/Update admission form (Draft)
router.post('/forms', authenticate, requireControl('admissions'), admissionRateLimiters.createForm, ...centerPreferencesInOrg, inOrg('course', 'body.examId'), async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.userId;
    const data = { ...applicantFields(req), examId: res.locals.owner.courseId };
    if (!isStaffUser(req)) data.email = req.user!.email;

    // Check if user already has a form for this exam
    const existingForms = await admissionDB.getAdmissionForms({ examId: data.examId, email: req.user!.email });
    if (existingForms.length > 0) {
      // Update existing draft
      const form = existingForms[0];
      if (form.status !== 'DRAFT') {
        res.status(400).json({ success: false, error: 'Application already submitted' });
        return;
      }
      await admissionDB.updateAdmissionForm(form.id, { ...data, userId });
      const updated = await admissionDB.getAdmissionFormById(form.id);
      res.json({ success: true, data: updated, message: 'Draft updated' });
      return;
    }

    // Create new form
    const form = await admissionDB.createAdmissionForm({ ...data, userId });
    res.status(201).json({ success: true, data: form, message: 'Draft created' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admissions/forms/me - Get my admission forms
router.get('/forms/me', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const forms = await admissionDB.getAdmissionForms({ email: req.user!.email, organizationId: orgOf(req) });
    res.json({ success: true, data: forms });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admissions/forms/:formId - Get single admission form
router.get('/forms/:formId', authenticate, inOrg('form', 'params.formId'), async (req: AuthRequest, res: Response) => {
  try {
    const { formId: rawFormId } = req.params;
    const formId = Array.isArray(rawFormId) ? rawFormId[0] : rawFormId;

    const form = await admissionDB.getAdmissionFormById(formId);
    if (!form) {
      res.status(404).json({ success: false, error: 'Form not found' });
      return;
    }

    // Authorization: student can only see their own, admin can see all
    if (req.user!.role !== 'admin' && req.user!.role !== 'faculty' && form.email !== req.user!.email) {
      res.status(403).json({ success: false, error: 'Not authorized' });
      return;
    }

    res.json({ success: true, data: form });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/admissions/forms/:formId - Update admission form (only if DRAFT)
router.put('/forms/:formId', authenticate, admissionRateLimiters.updateForm, ...centerPreferencesInOrg, inOrg('form', 'params.formId'), async (req: AuthRequest, res: Response) => {
  try {
    const { formId: rawFormId } = req.params;
    const formId = Array.isArray(rawFormId) ? rawFormId[0] : rawFormId;

    const form = await admissionDB.getAdmissionFormById(formId);
    if (!form) {
      res.status(404).json({ success: false, error: 'Form not found' });
      return;
    }

    if (form.status !== 'DRAFT') {
      res.status(400).json({ success: false, error: 'Cannot update submitted form' });
      return;
    }

    // Authorization
    if (req.user!.role !== 'admin' && req.user!.role !== 'faculty' && form.email !== req.user!.email) {
      res.status(403).json({ success: false, error: 'Not authorized' });
      return;
    }

    await admissionDB.updateAdmissionForm(formId, applicantFields(req));
    const updated = await admissionDB.getAdmissionFormById(formId);
    res.json({ success: true, data: updated, message: 'Form updated' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admissions/forms/:formId/submit - Submit admission form
router.post('/forms/:formId/submit', authenticate, requireControl('admissions'), admissionRateLimiters.submitForm, inOrg('form', 'params.formId'), async (req: AuthRequest, res: Response) => {
  try {
    const { formId: rawFormId } = req.params;
    const formId = Array.isArray(rawFormId) ? rawFormId[0] : rawFormId;

    const form = await admissionDB.getAdmissionFormById(formId);
    if (!form) {
      res.status(404).json({ success: false, error: 'Form not found' });
      return;
    }

    if (form.status !== 'DRAFT') {
      res.status(400).json({ success: false, error: 'Form already submitted' });
      return;
    }

    // Authorization
    if (req.user!.role !== 'admin' && req.user!.role !== 'faculty' && form.email !== req.user!.email) {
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

    // The fee is billed against the exam, so it must belong to the caller's organization
    const examCheck = await loadCourseInOrg(form.exam_id, orgOf(req));
    if (examCheck.failure) {
      res.status(examCheck.failure.status).json(examCheck.failure.body);
      return;
    }

    // Submit form
    await admissionDB.submitAdmissionForm(formId);

    // Create payment record for application fee
    const payment = await lmsDB.createPayment({
      userId: req.user!.userId,
      organizationId: orgOf(req),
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
    await admissionDB.updateAdmissionForm(formId, { paymentId: payment.id, paymentStatus: 'PENDING' });

    const updated = await admissionDB.getAdmissionFormById(formId);
    res.json({ success: true, data: updated, message: 'Form submitted. Proceed to payment.', payment });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admissions/forms/:formId/payment-success - Mark payment as successful
router.post('/forms/:formId/payment-success', authenticate, inOrg('form', 'params.formId'), async (req: AuthRequest, res: Response) => {
  try {
    const { formId: rawFormId } = req.params;
    const formId = Array.isArray(rawFormId) ? rawFormId[0] : rawFormId;
    const { paymentId, razorpayPaymentId, razorpaySignature, offline } = req.body;

    const form = await admissionDB.getAdmissionFormById(formId);
    if (!form) {
      res.status(404).json({ success: false, error: 'Form not found' });
      return;
    }

    // Only the recorded payer or an organization admin can confirm the fee.
    const payment = form.payment_id ? await lmsDB.getPaymentById(form.payment_id) : null;
    if (!payment) {
      res.status(404).json({ success: false, error: 'Payment not found for this form' });
      return;
    }
    if (!belongsToOrg(payment, orgOf(req))) {
      const denied = crossOrg();
      res.status(denied.status).json(denied.body);
      return;
    }
    const isAdmin = req.user!.role === 'admin';
    if ((!isAdmin && payment.user_id !== req.user!.userId) || payment.course_id !== form.exam_id || (paymentId && paymentId !== payment.id)) {
      res.status(403).json({ success: false, error: 'Payment does not belong to this application', code: 'PAY_FORBIDDEN' });
      return;
    }

    if (offline === true) {
      if (!isAdmin) {
        res.status(403).json({ success: false, error: 'Only an organization administrator can confirm an offline fee.' });
        return;
      }
    } else {
      if (typeof razorpayPaymentId !== 'string' || !verifyHmacSignature(
        `${payment.razorpay_order_id}|${razorpayPaymentId}`, razorpaySignature, process.env.RAZORPAY_KEY_SECRET)) {
        res.status(400).json({ success: false, error: 'Payment signature verification failed', code: 'PAY_INVALID_SIGNATURE' });
        return;
      }
      const captured = await razorpay.payments.fetch(razorpayPaymentId);
      if (captured.status !== 'captured' || captured.order_id !== payment.razorpay_order_id ||
          Number(captured.amount) !== Number(payment.amount) || captured.currency !== payment.currency) {
        res.status(409).json({ success: false, error: 'No matching captured payment was found.' });
        return;
      }
    }

    const confirmed = await admissionDB.confirmFormPayment(formId, payment.id, orgOf(req),
      offline === true ? null : { id: razorpayPaymentId, signature: razorpaySignature });
    if (!confirmed) {
      res.status(409).json({ success: false, error: 'Application payment cannot be confirmed in its current state.' });
      return;
    }

    const updated = await admissionDB.getAdmissionFormById(formId);
    res.json({ success: true, data: updated, message: 'Payment confirmed. Application confirmed!' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// ADMISSION FORM - Admin Routes
// ============================================

// GET /api/admissions/admin/forms - List all forms with filters
router.get('/admin/forms', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { examId, status, category, page = 1, limit = 50 } = req.query;

    const filters: any = { organizationId: orgOf(req) };
    if (examId) filters.examId = examId;
    if (status) filters.status = status;
    if (category) filters.category = category;
    filters.limit = parseInt(limit as string);
    filters.offset = (parseInt(page as string) - 1) * parseInt(limit as string);

    const [forms, total] = await Promise.all([
      admissionDB.getAdmissionForms(filters),
      admissionDB.getAdmissionFormCount(filters)
    ]);

    res.json({
      success: true,
      data: forms,
      pagination: { page: parseInt(page as string), limit: parseInt(limit as string), total, totalPages: Math.ceil(total / parseInt(limit as string)) }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/admissions/admin/forms/:formId/review - Review application
router.put('/admin/forms/:formId/review', authenticate, requireAdmin, inOrg('form', 'params.formId'), async (req: AuthRequest, res: Response) => {
  try {
    const { formId: rawFormId } = req.params;
    const formId = Array.isArray(rawFormId) ? rawFormId[0] : rawFormId;
    const { status, rejectionReason } = req.body;

    const form = await admissionDB.getAdmissionFormById(formId);
    if (!form) {
      res.status(404).json({ success: false, error: 'Form not found' });
      return;
    }

    const validStatuses = ['UNDER_REVIEW', 'DOCUMENTS_VERIFIED', 'PAYMENT_PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED'];
    if (!validStatuses.includes(status)) {
      res.status(400).json({ success: false, error: 'Invalid status' });
      return;
    }

    await admissionDB.reviewAdmissionForm(formId, req.user!.userId, status, rejectionReason);
    const updated = await admissionDB.getAdmissionFormById(formId);
    res.json({ success: true, data: updated, message: `Form ${status.toLowerCase()}` });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admissions/admin/stats/:examId - Get admission statistics
router.get('/admin/stats/:examId', authenticate, requireAdmin, inOrg('course', 'params.examId'), async (req: AuthRequest, res: Response) => {
  try {
    const { examId: rawExamId } = req.params;
    const examId = Array.isArray(rawExamId) ? rawExamId[0] : rawExamId;

    const stats = await admissionDB.getAdmissionStats(examId);
    res.json({ success: true, data: stats || {} });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// EXAM CENTERS - Admin Routes
// ============================================

// GET /api/admissions/admin/centers/all - List ALL exam centers (across all exams)
router.get('/admin/centers/all', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const centers = await admissionDB.getExamCenters(null, false, orgOf(req)); // null examId = all centers
    res.json({ success: true, data: centers });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admissions/admin/centers/:examId - List exam centers for specific exam
router.get('/admin/centers/:examId', authenticate, requireAdmin, inOrg('course', 'params.examId'), async (req: AuthRequest, res: Response) => {
  try {
    const { examId: rawExamId } = req.params;
    const examId = Array.isArray(rawExamId) ? rawExamId[0] : rawExamId;

    const centers = await admissionDB.getExamCenters(examId, false);
    res.json({ success: true, data: centers });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admissions/admin/centers - Create exam center
router.post('/admin/centers', authenticate, requireAdmin, inOrg('course', 'body.examId'), async (req: AuthRequest, res: Response) => {
  try {
    const center = await admissionDB.createExamCenter(req.body);
    res.status(201).json({ success: true, data: center, message: 'Center created' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/admissions/admin/centers/:centerId - Update exam center
router.put('/admin/centers/:centerId', authenticate, requireAdmin, inOrg('center', 'params.centerId'), async (req: AuthRequest, res: Response) => {
  try {
    const { centerId: rawCenterId } = req.params;
    const centerId = Array.isArray(rawCenterId) ? rawCenterId[0] : rawCenterId;

    await admissionDB.updateExamCenter(centerId, req.body);
    const updated = await admissionDB.getExamCenterById(centerId);
    res.json({ success: true, data: updated, message: 'Center updated' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// EXAM SHIFTS - Admin Routes
// ============================================

// GET /api/admissions/admin/shifts/all - List ALL exam shifts (across all exams)
router.get('/admin/shifts/all', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const shifts = await admissionDB.getExamShifts(undefined, undefined, orgOf(req)); // null examId = all shifts
    res.json({ success: true, data: shifts });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admissions/admin/shifts/:examId - List exam shifts for specific exam
router.get('/admin/shifts/:examId', authenticate, requireAdmin, inOrg('course', 'params.examId'), async (req: AuthRequest, res: Response) => {
  try {
    const { examId: rawExamId } = req.params;
    const examId = Array.isArray(rawExamId) ? rawExamId[0] : rawExamId;

    const shifts = await admissionDB.getExamShifts(examId);
    res.json({ success: true, data: shifts });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admissions/admin/shifts - Create exam shift
router.post('/admin/shifts', authenticate, requireAdmin, inOrg('course', 'body.examId'), inOrg('center', 'body.examCenterId'), async (req: AuthRequest, res: Response) => {
  try {
    const shift = await admissionDB.createExamShift(req.body);
    res.status(201).json({ success: true, data: shift, message: 'Shift created' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// ADMIT CARDS - Student Routes
// ============================================

// GET /api/admissions/admit-card/me - Get my admit card
router.get('/admit-card/me', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    // Find confirmed admission form
    const forms = await admissionDB.getAdmissionForms({ email: req.user!.email, status: 'CONFIRMED', organizationId: orgOf(req) });
    if (forms.length === 0) {
      res.status(404).json({ success: false, error: 'No confirmed application found' });
      return;
    }

    // Get admit card for the first confirmed form
    const form = forms[0];
    const admitCard = await admissionDB.getAdmitCardByFormId(form.id);

    if (!admitCard) {
      res.status(404).json({ success: false, error: 'Admit card not generated yet' });
      return;
    }

    res.json({ success: true, data: admitCard });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admissions/admit-card/download - Mark admit card as downloaded
router.post('/admit-card/download', authenticate, inOrg('admitCard', 'body.admitCardId'), async (req: AuthRequest, res: Response) => {
  try {
    const { admitCardId } = req.body;

    const admitCard = await admissionDB.getAdmitCardById(admitCardId);
    if (!admitCard) {
      res.status(404).json({ success: false, error: 'Admit card not found' });
      return;
    }

    // Authorization
    const form = await admissionDB.getAdmissionFormById(admitCard.form_id);
    if (req.user!.role !== 'admin' && req.user!.role !== 'faculty' && form?.email !== req.user!.email) {
      res.status(403).json({ success: false, error: 'Not authorized' });
      return;
    }

    await admissionDB.markAdmitCardDownloaded(admitCardId, req.user!.userId);
    res.json({ success: true, message: 'Download recorded' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// ADMIT CARDS - Admin Routes
// ============================================

// POST /api/admissions/admin/admit-cards/generate - Generate admit cards for confirmed applications
router.post('/admin/admit-cards/generate', authenticate, requireAdmin, inOrg('course', 'body.examId'), inOrg('center', 'body.centerId'), inOrg('shift', 'body.shiftId'), async (req: AuthRequest, res: Response) => {
  try {
    const { examId, centerId, shiftId } = req.body;

    // Get confirmed forms
    const forms = await admissionDB.getAdmissionForms({ examId, status: 'CONFIRMED' });

    // Filter forms without admit cards
    const formsWithoutCards = [];
    for (const form of forms) {
      const existing = await admissionDB.getAdmitCardByFormId(form.id);
      if (!existing) formsWithoutCards.push(form);
    }

    if (formsWithoutCards.length === 0) {
      res.json({ success: true, data: { generated: 0 }, message: 'All admit cards already generated' });
      return;
    }

    // Get center and shift details
    const center = await admissionDB.getExamCenterById(centerId);
    const shift = await admissionDB.getExamShiftById(shiftId);
    const exam = await lmsDB.getCourseById(examId);

    if (!center || !shift || !exam) {
      res.status(400).json({ success: false, error: 'Invalid center, shift, or exam' });
      return;
    }
    if (shift.exam_center_id !== center.id || shift.exam_id !== exam.id) {
      res.status(400).json({ success: false, error: 'The shift does not belong to this exam and center' });
      return;
    }

    // Check capacity
    const currentAllocated = await admissionDB.getAdmitCards({ examCenterId: centerId, examShiftId: shiftId });
    if (currentAllocated.length + formsWithoutCards.length > (center.total_capacity || 500)) {
      res.status(400).json({ success: false, error: 'Center capacity exceeded' });
      return;
    }

    // Generate admit cards
    const generated = [];
    for (const form of formsWithoutCards) {
      const card = await admissionDB.createAdmitCard({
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
    await admissionDB.incrementCenterAllocation(centerId, generated.length);
    await admissionDB.updateExamShiftAllocatedCount(shiftId, (shift.allocated_count || 0) + generated.length);

    res.json({ success: true, data: { generated: generated.length, cards: generated }, message: `Generated ${generated.length} admit cards` });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admissions/admin/admit-cards - List admit cards
router.get('/admin/admit-cards', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { examCenterId, examShiftId, isDownloaded, page = 1, limit = 50 } = req.query;

    const filters: any = { organizationId: orgOf(req) };
    if (examCenterId) filters.examCenterId = examCenterId;
    if (examShiftId) filters.examShiftId = examShiftId;
    if (isDownloaded !== undefined) filters.isDownloaded = isDownloaded === 'true';
    filters.limit = parseInt(limit as string);
    filters.offset = (parseInt(page as string) - 1) * parseInt(limit as string);

    const cards = await admissionDB.getAdmitCards(filters);
    res.json({ success: true, data: cards });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admissions/admin/admit-cards/center-stats - Center allocation statistics
router.get('/admin/admit-cards/center-stats', authenticate, requireAdmin, inOrg('course', 'query.examId'), async (req: AuthRequest, res: Response) => {
  try {
    const { examId } = req.query;
    const stats = await admissionDB.getCenterAllocationStats(examId as string);
    res.json({ success: true, data: stats });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admissions/admin/centers/auto-allot - Automatic center allotment based on preferences
router.post('/admin/centers/auto-allot', authenticate, requireAdmin, inOrg('course', 'body.examId'), async (req: AuthRequest, res: Response) => {
  try {
    const { examId } = req.body;

    if (!examId) {
      res.status(400).json({ success: false, error: 'examId is required' });
      return;
    }

    // Read Bihar offline settings from admin-controlled system settings
    const offlineMode = await systemDB.getSettingValue('admission.center_allotment.offline_mode', false);
    const offlineCenters = await systemDB.getSettingValue('admission.center_allotment.offline_centers', []);
    const strategy = await systemDB.getSettingValue('admission.center_allotment.strategy', 'preference_first');

    const { autoAllotCenters } = require('../scripts/auto-allot-centers');
    const results = await autoAllotCenters(examId, {
      strategy,
      shiftPreference: null,
      examMode: offlineMode === true ? 'offline' : 'online',
      offlineModeCenters: offlineCenters || null
    });

    res.json({ success: true, data: results, message: `Allotted ${results.allotted} students, ${results.failed} failed` });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admissions/admin/centers/auto-allot/preview - Preview allotment without committing
router.get('/admin/centers/auto-allot/preview', authenticate, requireAdmin, inOrg('course', 'query.examId'), async (req: AuthRequest, res: Response) => {
  try {
    const { examId } = req.query;

    if (!examId) {
      res.status(400).json({ success: false, error: 'examId is required' });
      return;
    }

    // Read Bihar offline settings from admin-controlled system settings
    const offlineMode = await systemDB.getSettingValue('admission.center_allotment.offline_mode', false);
    const offlineCenters = await systemDB.getSettingValue('admission.center_allotment.offline_centers', []);
    const strategy = await systemDB.getSettingValue('admission.center_allotment.strategy', 'preference_first');

    const { autoAllotCenters } = require('../scripts/auto-allot-centers');
    const results = await autoAllotCenters(examId as string, {
      strategy,
      shiftPreference: null,
      examMode: offlineMode === true ? 'offline' : 'online',
      offlineModeCenters: offlineCenters || null,
      dryRun: true
    });

    res.json({ success: true, data: results, message: `Preview: ${results.allotted} would be allotted, ${results.failed} would fail` });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// EXAM ATTENDANCE (Offline) - Admin/Invigilator Routes
// ============================================

// POST /api/admissions/attendance/checkin - Student check-in
router.post('/attendance/checkin', authenticate, requireRole('admin', 'faculty', 'invigilator'), inOrg('admitCardNumber', 'body.admitCardNumber'), async (req: AuthRequest, res: Response) => {
  try {
    const { admitCardNumber, checkInMethod, biometricData, livePhotoUrl, faceMatchScore, idProofType, idProofNumber } = req.body;

    const admitCard = await admissionDB.getAdmitCardByNumber(admitCardNumber);
    if (!admitCard) {
      res.status(404).json({ success: false, error: 'Invalid admit card' });
      return;
    }

    // Check if already checked in
    const existing = await admissionDB.getExamAttendanceByAdmitCardId(admitCard.id);
    if (existing) {
      res.status(400).json({ success: false, error: 'Already checked in', data: existing });
      return;
    }

    const attendance = await admissionDB.createExamAttendance({
      admitCardId: admitCard.id,
      formId: admitCard.form_id,
      examShiftId: admitCard.exam_shift_id,
      checkInTime: new Date().toISOString(),
      checkInMethod: checkInMethod || 'qr_scan',
      verifiedBy: req.user!.userId,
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
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admissions/attendance/shift/:shiftId - Get attendance for shift
router.get('/attendance/shift/:shiftId', authenticate, requireAdmin, inOrg('shift', 'params.shiftId'), async (req: AuthRequest, res: Response) => {
  try {
    const { shiftId: rawShiftId } = req.params;
    const shiftId = Array.isArray(rawShiftId) ? rawShiftId[0] : rawShiftId;

    const attendance = await admissionDB.getExamAttendanceByShift(shiftId);
    res.json({ success: true, data: attendance });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// ONLINE EXAM SESSIONS - Student Routes
// ============================================

// GET /api/admissions/online/session/me - Get my online exam session
router.get('/online/session/me', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    // Find confirmed admission form
    const forms = await admissionDB.getAdmissionForms({ email: req.user!.email, status: 'CONFIRMED', organizationId: orgOf(req) });
    if (forms.length === 0) {
      res.status(404).json({ success: false, error: 'No confirmed application found' });
      return;
    }

    const form = forms[0];
    const admitCard = await admissionDB.getAdmitCardByFormId(form.id);

    if (!admitCard) {
      res.status(404).json({ success: false, error: 'Admit card not generated' });
      return;
    }

    const session = await admissionDB.getOnlineExamSessionByAdmitCardId(admitCard.id);

    if (!session) {
      // Create session if not exists
      const newSession = await admissionDB.createOnlineExamSession({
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
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admissions/online/session/start - Start exam session
router.post('/online/session/start', authenticate, inOrg('onlineSession', 'body.sessionId'), async (req: AuthRequest, res: Response) => {
  try {
    const { sessionId } = req.body;

    const session = await admissionDB.getOnlineExamSessionById(sessionId);
    if (!session) {
      res.status(404).json({ success: false, error: 'Session not found' });
      return;
    }

    // Authorization
    const form = await admissionDB.getAdmissionFormById(session.form_id);
    if (form?.email !== req.user!.email) {
      res.status(403).json({ success: false, error: 'Not authorized' });
      return;
    }

    // Same rules as the exam page: shift window, end time set by the server, resume if already started
    await startById({ userId: req.user!.userId, email: req.user!.email, organizationId: orgOf(req) }, sessionId, { ip: req.ip, userAgent: req.get('User-Agent') });

    const updated = await admissionDB.getOnlineExamSessionById(sessionId);
    res.json({ success: true, data: updated, message: 'Exam started' });
  } catch (err: any) {
    res.status(err instanceof LiveExamError ? err.status : 500).json({ success: false, error: err.message });
  }
});

// POST /api/admissions/online/session/heartbeat - Session heartbeat with proctor data
router.post('/online/session/heartbeat', authenticate, inOrg('onlineSession', 'body.sessionId'), async (req: AuthRequest, res: Response) => {
  try {
    const { sessionId, proctorData, answers, timeRemaining } = req.body;

    const session = await admissionDB.getOnlineExamSessionById(sessionId);
    if (!session) {
      res.status(404).json({ success: false, error: 'Session not found' });
      return;
    }

    // Authorization
    const form = await admissionDB.getAdmissionFormById(session.form_id);
    if (form?.email !== req.user!.email) {
      res.status(403).json({ success: false, error: 'Not authorized' });
      return;
    }

    if (session.status !== 'IN_PROGRESS' || (session.exam_start_time && new Date(session.scheduled_end_time) < new Date())) {
      res.status(400).json({ success: false, error: 'This exam is not in progress.' });
      return;
    }

    // Update session with proctor data
    const updates: any = {
      lastHeartbeatAt: new Date().toISOString(),
      timeRemainingSeconds: timeRemaining || session.time_remaining_seconds
    };

    if (proctorData) {
      if (proctorData.fullscreenExited) updates.fullscreenExitsCount = (session.fullscreen_exits_count || 0) + 1;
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

      if (proctorData.faceDetected !== undefined) updates.faceDetected = proctorData.faceDetected;
      if (proctorData.faceMissing) updates.faceMissingDurationSeconds = (session.face_missing_duration_seconds || 0) + (proctorData.missingDuration || 0);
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
        updates.warningCount = (session.warning_count || 0) + proctorData.violations.filter((v: any) => v.severity === 'warning').length;
        updates.criticalViolationCount = (session.critical_violation_count || 0) + proctorData.violations.filter((v: any) => v.severity === 'critical').length;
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

    await admissionDB.updateOnlineExamSession(sessionId, updates);

    // Save answers if provided
    if (answers && answers.length > 0) {
      let seq = 0;
      for (const ans of answers) {
        await admissionDB.saveOnlineExamAnswer({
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

    if (updates.autoSubmitted) await evaluateSession(sessionId).catch(err => console.error('Exam evaluation failed:', err.message));

    const updated = await admissionDB.getOnlineExamSessionById(sessionId);
    res.json({ success: true, data: updated, autoSubmit: updates.autoSubmitted || false });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admissions/online/session/submit - Submit exam
router.post('/online/session/submit', authenticate, inOrg('onlineSession', 'body.sessionId'), async (req: AuthRequest, res: Response) => {
  try {
    const { sessionId, answers, timeSpentSeconds } = req.body;

    const session = await admissionDB.getOnlineExamSessionById(sessionId);
    if (!session) {
      res.status(404).json({ success: false, error: 'Session not found' });
      return;
    }

    // Authorization
    const form = await admissionDB.getAdmissionFormById(session.form_id);
    if (form?.email !== req.user!.email) {
      res.status(403).json({ success: false, error: 'Not authorized' });
      return;
    }

    if (['COMPLETED', 'AUTO_SUBMITTED', 'TERMINATED', 'EXPIRED'].includes(session.status)) {
      res.status(400).json({ success: false, error: session.status === 'TERMINATED' ? 'This exam was ended by the invigilator' : 'Exam already submitted' });
      return;
    }

    // Save final answers, unless the exam time ended before they were sent
    const late = session.exam_start_time && new Date(session.scheduled_end_time).getTime() + 15000 < Date.now();
    if (answers && answers.length > 0 && !late) {
      await admissionDB.syncOnlineExamAnswers(sessionId, answers);
    }

    // Update session
    await admissionDB.updateOnlineExamSession(sessionId, {
      status: 'COMPLETED',
      examEndTime: new Date().toISOString(),
      timeRemainingSeconds: 0
    });

    // The submission stands even if marking fails; publishing marks whatever is still unmarked
    await evaluateSession(sessionId).catch(err => console.error('Exam evaluation failed:', err.message));

    const updated = await admissionDB.getOnlineExamSessionById(sessionId);
    res.json({ success: true, data: updated, message: 'Exam submitted. Results will be available shortly.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// ONLINE EXAM SESSIONS - Admin/Proctor Routes
// ============================================

// GET /api/admissions/admin/online/sessions - List online exam sessions
router.get('/admin/online/sessions', authenticate, requireAdmin, inOrg('shift', 'query.examShiftId'), async (req: AuthRequest, res: Response) => {
  try {
    const { examShiftId, status, page = 1, limit = 50 } = req.query;

    const sessions = await admissionDB.getOnlineExamSessionsByShift(examShiftId as string);
    let filtered = sessions;

    if (status) {
      filtered = sessions.filter((s: any) => s.status === status);
    }

    res.json({ success: true, data: filtered });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admissions/admin/online/sessions/:sessionId/terminate - Terminate session
router.post('/admin/online/sessions/:sessionId/terminate', authenticate, requireAdmin, inOrg('onlineSession', 'params.sessionId'), async (req: AuthRequest, res: Response) => {
  try {
    const { sessionId: rawSessionId } = req.params;
    const sessionId = Array.isArray(rawSessionId) ? rawSessionId[0] : rawSessionId;
    const { reason } = req.body;

    await admissionDB.updateOnlineExamSession(sessionId, {
      status: 'TERMINATED',
      terminatedBy: req.user!.userId,
      terminatedAt: new Date().toISOString(),
      terminationReason: reason
    });

    res.json({ success: true, message: 'Session terminated' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// EXAM RESULTS - Student Routes
// ============================================

// GET /api/admissions/results/me - Get my exam result
router.get('/results/me', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const forms = await admissionDB.getAdmissionForms({ email: req.user!.email, status: 'CONFIRMED', organizationId: orgOf(req) });
    if (forms.length === 0) {
      res.status(404).json({ success: false, error: 'No confirmed application found' });
      return;
    }

    const form = forms[0];
    const result = await admissionDB.getExamResultByFormId(form.id);

    if (!result) {
      res.status(404).json({ success: false, error: 'Result not available yet' });
      return;
    }

    // Only show if published
    if (!await resultVisible(result)) {
      res.status(404).json({ success: false, error: 'Result not published yet' });
      return;
    }

    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// EXAM RESULTS - Admin Routes
// ============================================

// GET /api/admissions/admin/results - List all results
router.get('/admin/results', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { examId, isQualified, resultStatus, page = 1, limit = 50 } = req.query;

    const filters: any = { organizationId: orgOf(req) };
    if (examId) filters.examId = examId;
    if (isQualified !== undefined) filters.isQualified = isQualified === 'true';
    if (resultStatus) filters.resultStatus = resultStatus;
    filters.limit = parseInt(limit as string);
    filters.offset = (parseInt(page as string) - 1) * parseInt(limit as string);

    const results = await admissionDB.getExamResults(filters);
    res.json({ success: true, data: results });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admissions/admin/results/evaluate/:sessionId - Evaluate online exam
router.post('/admin/results/evaluate/:sessionId', authenticate, requireAdmin, inOrg('onlineSession', 'params.sessionId'), async (req: AuthRequest, res: Response) => {
  try {
    const { sessionId: rawSessionId } = req.params;
    const sessionId = Array.isArray(rawSessionId) ? rawSessionId[0] : rawSessionId;

    await evaluateSession(sessionId, req.user!.userId);
    res.json({ success: true, message: 'Evaluation triggered' });
  } catch (err: any) {
    res.status(err instanceof LiveExamError ? err.status : 500).json({ success: false, error: err.message });
  }
});

// POST /api/admissions/admin/results/publish - Publish results
router.post('/admin/results/publish', authenticate, requireAdmin, inOrg('course', 'body.examId'), async (req: AuthRequest, res: Response) => {
  try {
    const { examId, resultStatus = 'PROVISIONAL' } = req.body;

    // Mark anyone who finished or ran out of time without a result, then get all results for exam
    const notEvaluated = await evaluatePending(examId, req.user!.userId);
    const results = await admissionDB.getExamResults({ examId });

    for (const result of results) {
      await admissionDB.updateExamResult(result.id, { resultStatus, publishedAt: new Date().toISOString() });
    }

    res.json({ success: true, message: `Published ${results.length} results`, data: { published: results.length, notEvaluated } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// COUNSELING - Student Routes
// ============================================

// GET /api/admissions/counseling/rounds/:examId - Get counseling rounds
router.get('/counseling/rounds/:examId', authenticate, inOrg('course', 'params.examId'), async (req: AuthRequest, res: Response) => {
  try {
    const { examId: rawExamId } = req.params;
    const examId = Array.isArray(rawExamId) ? rawExamId[0] : rawExamId;

    const rounds = await admissionDB.getCounselingRounds(examId);
    res.json({ success: true, data: rounds });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admissions/counseling/choices - Get my choices
router.get('/counseling/choices', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { counselingRoundId } = req.query;

    const forms = await admissionDB.getAdmissionForms({ email: req.user!.email, status: 'CONFIRMED', organizationId: orgOf(req) });
    if (forms.length === 0) {
      res.json({ success: true, data: [] });
      return;
    }

    const form = forms[0];
    const roundId = counselingRoundId as string || (await admissionDB.getCounselingRounds(form.exam_id))[0]?.id;

    if (!roundId) {
      res.json({ success: true, data: [] });
      return;
    }

    const choices = await admissionDB.getStudentChoices(form.id, roundId);
    res.json({ success: true, data: choices });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admissions/counseling/choices - Save choices
router.post('/counseling/choices', authenticate, inOrg('round', 'body.counselingRoundId'), async (req: AuthRequest, res: Response) => {
  try {
    const { counselingRoundId, choices } = req.body;

    const forms = await admissionDB.getAdmissionForms({ email: req.user!.email, status: 'CONFIRMED', organizationId: orgOf(req) });
    if (forms.length === 0) {
      res.status(404).json({ success: false, error: 'No confirmed application found' });
      return;
    }

    const form = forms.find((f: any) => f.exam_id === res.locals.owner.courseId);
    if (!form) {
      res.status(404).json({ success: false, error: 'No confirmed application found for this round' });
      return;
    }

    // Delete existing choices for this round
    const existing = await admissionDB.getStudentChoices(form.id, counselingRoundId);
    // Note: In production, you'd want to delete old choices first

    // Create new choices
    const created = [];
    for (const choice of choices) {
      const createdChoice = await admissionDB.createStudentChoice({
        choiceNumber: choice.choiceNumber,
        programId: choice.programId,
        instituteId: choice.instituteId,
        seatCategory: choice.seatCategory,
        formId: form.id,
        counselingRoundId
      });
      created.push(createdChoice);
    }

    res.json({ success: true, data: created, message: 'Choices saved' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admissions/counseling/choices/lock - Lock choices
router.post('/counseling/choices/lock', authenticate, inOrg('round', 'body.counselingRoundId'), async (req: AuthRequest, res: Response) => {
  try {
    const { counselingRoundId } = req.body;

    const forms = await admissionDB.getAdmissionForms({ email: req.user!.email, status: 'CONFIRMED', organizationId: orgOf(req) });
    if (forms.length === 0) {
      res.status(404).json({ success: false, error: 'No confirmed application found' });
      return;
    }

    const form = forms[0];
    await admissionDB.lockStudentChoices(form.id, counselingRoundId, req.user!.userId);

    res.json({ success: true, message: 'Choices locked successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admissions/counseling/allotment - Get my seat allotment
router.get('/counseling/allotment', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { counselingRoundId } = req.query;

    const forms = await admissionDB.getAdmissionForms({ email: req.user!.email, status: 'CONFIRMED', organizationId: orgOf(req) });
    if (forms.length === 0) {
      res.json({ success: true, data: null });
      return;
    }

    const form = forms[0];
    const roundId = counselingRoundId as string || (await admissionDB.getCounselingRounds(form.exam_id))[0]?.id;

    if (!roundId) {
      res.json({ success: true, data: null });
      return;
    }

    const allotment = await admissionDB.getSeatAllotmentByFormAndRound(form.id, roundId);
    res.json({ success: true, data: allotment });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admissions/counseling/allotment/accept - Accept seat allotment
router.post('/counseling/allotment/accept', authenticate, inOrg('form', 'body.formId'), async (req: AuthRequest, res: Response) => {
  try {
    const { floatOption = true, freezeOption = false, slideOption = false } = req.body;

    const form = await admissionDB.getAdmissionFormById(req.body.formId);
    if (req.user!.role !== 'admin' && form?.email !== req.user!.email) {
      res.status(403).json({ success: false, error: 'Not authorized' });
      return;
    }

    const allotment = await admissionDB.getSeatAllotmentByFormAndRound(req.body.formId, req.body.counselingRoundId);
    if (!allotment) {
      res.status(404).json({ success: false, error: 'Allotment not found' });
      return;
    }

    await admissionDB.updateSeatAllotment(allotment.id, {
      status: 'ACCEPTED',
      floatOption,
      freezeOption,
      slideOption,
      acceptedAt: new Date().toISOString()
    });

    res.json({ success: true, message: 'Seat accepted' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// COUNSELING - Admin Routes
// ============================================

// POST /api/admissions/admin/counseling/rounds - Create counseling round
router.post('/admin/counseling/rounds', authenticate, requireAdmin, inOrg('course', 'body.examId'), async (req: AuthRequest, res: Response) => {
  try {
    const round = await admissionDB.createCounselingRound(req.body);
    res.status(201).json({ success: true, data: round, message: 'Counseling round created' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admissions/admin/counseling/rounds/:examId - List counseling rounds
router.get('/admin/counseling/rounds/:examId', authenticate, requireAdmin, inOrg('course', 'params.examId'), async (req: AuthRequest, res: Response) => {
  try {
    const { examId: rawExamId } = req.params;
    const examId = Array.isArray(rawExamId) ? rawExamId[0] : rawExamId;

    const rounds = await admissionDB.getCounselingRounds(examId);
    res.json({ success: true, data: rounds });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admissions/admin/institutes - Create institute
router.post('/admin/institutes', authenticate, requireSuperAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const institute = await admissionDB.createInstitute(req.body);
    res.status(201).json({ success: true, data: institute, message: 'Institute created' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admissions/admin/institutes - List institutes
router.get('/admin/institutes', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { type, state } = req.query;
    const institutes = await admissionDB.getInstitutes({ type: type as string, state: state as string });
    res.json({ success: true, data: institutes });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admissions/admin/programs - Create program
router.post('/admin/programs', authenticate, requireSuperAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const program = await admissionDB.createProgram(req.body);
    res.status(201).json({ success: true, data: program, message: 'Program created' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admissions/admin/programs - List programs
router.get('/admin/programs', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { instituteId } = req.query;
    const programs = await admissionDB.getPrograms({ instituteId: instituteId as string });
    res.json({ success: true, data: programs });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admissions/admin/seat-matrix - Create seat matrix
router.post('/admin/seat-matrix', authenticate, requireAdmin, inOrg('round', 'body.counselingRoundId'), async (req: AuthRequest, res: Response) => {
  try {
    const matrix = await admissionDB.createSeatMatrix(req.body);
    res.status(201).json({ success: true, data: matrix, message: 'Seat matrix created' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admissions/admin/seat-matrix/:roundId - Get seat matrix for round
router.get('/admin/seat-matrix/:roundId', authenticate, requireAdmin, inOrg('round', 'params.roundId'), async (req: AuthRequest, res: Response) => {
  try {
    const { roundId: rawRoundId } = req.params;
    const roundId = Array.isArray(rawRoundId) ? rawRoundId[0] : rawRoundId;

    const matrix = await admissionDB.getSeatMatrix(roundId);
    res.json({ success: true, data: matrix });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admissions/admin/seat-allotments - List seat allotments
router.get('/admin/seat-allotments', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { counselingRoundId, status, instituteId } = req.query;
    const allotments = await admissionDB.getSeatAllotments({ organizationId: orgOf(req), counselingRoundId: counselingRoundId as string, status: status as string, instituteId: instituteId as string });
    res.json({ success: true, data: allotments });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admissions/admin/seat-allotments/run - Run seat allotment algorithm
router.post('/admin/seat-allotments/run', authenticate, requireAdmin, inOrg('round', 'body.counselingRoundId'), async (req: AuthRequest, res: Response) => {
  try {
    const { counselingRoundId } = req.body;

    // Trigger seat allotment algorithm (async)
    setImmediate(() => runSeatAllotment(counselingRoundId));

    res.json({ success: true, message: 'Seat allotment started' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admissions/admin/counseling/seat-stats/:roundId - Get counseling seat statistics
router.get('/admin/counseling/seat-stats/:roundId', authenticate, requireAdmin, inOrg('round', 'params.roundId'), async (req: AuthRequest, res: Response) => {
  try {
    const { roundId: rawRoundId } = req.params;
    const roundId = Array.isArray(rawRoundId) ? rawRoundId[0] : rawRoundId;

    const stats = await admissionDB.getCounselingSeatStats(roundId);
    res.json({ success: true, data: stats });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// DOCUMENT VERIFICATION - Admin Routes
// ============================================

// GET /api/admissions/admin/documents/:formId - Get document verification status
router.get('/admin/documents/:formId', authenticate, requireAdmin, inOrg('form', 'params.formId'), async (req: AuthRequest, res: Response) => {
  try {
    const { formId: rawFormId } = req.params;
    const formId = Array.isArray(rawFormId) ? rawFormId[0] : rawFormId;
    const { counselingRoundId } = req.query;

    const dv = await admissionDB.getDocumentVerification(formId, counselingRoundId as string);
    res.json({ success: true, data: dv });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/admissions/admin/documents/:docId - Update document verification
router.put('/admin/documents/:docId', authenticate, requireAdmin, inOrg('document', 'params.docId'), async (req: AuthRequest, res: Response) => {
  try {
    const { docId: rawDocId } = req.params;
    const docId = Array.isArray(rawDocId) ? rawDocId[0] : rawDocId;

    await admissionDB.updateDocumentVerification(docId, {
      ...req.body,
      verifiedBy: req.user!.userId,
      verifiedAt: new Date().toISOString()
    });

    res.json({ success: true, message: 'Document verification updated' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// BULK IMPORT - Admin Routes
// ============================================

// POST /api/admissions/admin/bulk-import/forms - Bulk import admission forms
router.post('/admin/bulk-import/forms', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { forms } = req.body;

    if (!Array.isArray(forms) || forms.length === 0) {
      res.status(400).json({ success: false, error: 'Invalid forms data' });
      return;
    }

    for (const examId of new Set<any>(forms.map((f: any) => f?.examId))) {
      const { failure } = await checkOwner('course', examId, orgOf(req));
      if (failure) {
        res.status(failure.status).json(failure.body);
        return;
      }
    }

    const created = await admissionDB.bulkCreateAdmissionForms(forms);
    res.json({ success: true, data: { imported: created.length }, message: `Imported ${created.length} forms` });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// ANALYTICS - Admin Routes
// ============================================

// GET /api/admissions/admin/analytics/refresh - Refresh materialized views
router.post('/admin/analytics/refresh', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    await admissionDB.refreshAnalytics();
    res.json({ success: true, message: 'Analytics refreshed' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// HELPER FUNCTIONS
// ============================================

async function runSeatAllotment(counselingRoundId: string): Promise<void> {
  try {
    // This is a simplified version - in production, implement proper seat allotment algorithm
    // 1. Get all locked choices ordered by rank
    // 2. Get seat matrix
    // 3. Allot seats based on merit, category, preferences
    // 4. Create seat_allotments records

    console.log(`Running seat allotment for round ${counselingRoundId}`);

    // Get seat matrix
    const seatMatrix = await admissionDB.getSeatMatrix(counselingRoundId);

    // Get all students with results ordered by rank
    // Only candidates of this round's own exam: unfiltered, every organization's results would compete here.
    const round = await admissionDB.getCounselingRoundById(counselingRoundId);
    if (!round) return;
    const results = await admissionDB.getExamResults({ examId: round.exam_id });
    const qualifiedResults = results.filter((r: any) => r.is_qualified).sort((a, b) => (a.all_india_rank || 999999) - (b.all_india_rank || 999999));

    // For each student in rank order
    for (const result of qualifiedResults) {
      const form = await admissionDB.getAdmissionFormById(result.form_id);
      if (!form) continue;

      // Get student's locked choices
      const choices = await admissionDB.getStudentChoices(form.id, counselingRoundId);
      const lockedChoices = choices.filter((c: any) => c.is_locked).sort((a, b) => a.choice_number - b.choice_number);

      // Try to allot seat
      for (const choice of lockedChoices) {
        const matrix = seatMatrix.find((m: any) => m.program_id === choice.program_id);
        if (!matrix || matrix.seats_vacant <= 0) continue;

        // Check category availability
        const categoryField = `${choice.seat_category}_seats`;
        if (!matrix[categoryField] || matrix[categoryField] <= 0) continue;

        // Allot seat
        await admissionDB.createSeatAllotment({
          formId: form.id,
          counselingRoundId,
          programId: choice.program_id,
          instituteId: choice.institute_id,
          allottedCategory: choice.seat_category,
          choiceNumber: choice.choice_number,
          status: 'ALLOTTED'
        });

        // Update seat matrix
        await admissionDB.updateSeatMatrixFilled(counselingRoundId, choice.program_id, matrix.seats_filled + 1);
        break;
      }
    }

    console.log('Seat allotment completed');
  } catch (err) {
    console.error('Seat allotment error:', err);
  }
}

export default router;
