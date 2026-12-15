import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { authenticate, AuthRequest } from '../middleware/auth';
import { requireStudent, requireAdmin, requireFaculty } from '../middleware/role';
import { lmsDB, examSecurityDB, systemDB } from '../dbPostgres';
import { v4 as uuidv4 } from 'uuid';

const router = Router();

// Normalize Express 5 params
const param = (v: string | string[]): string => (Array.isArray(v) ? v[0] : v);

// ============================================
// LIVE CLASS SCHEMAS
// ============================================

const LiveClassSchema = z.object({
  courseId: z.string().uuid(),
  title: z.string().min(1, 'Title is required'),
  description: z.string().optional(),
  startTime: z.string().datetime(),
  endTime: z.string().datetime(),
  instructorId: z.string().uuid().optional(),
  meetingType: z.enum(['zoom', 'teams', 'meet', 'custom', 'embedded']),
  meetingUrl: z.string().url().optional(),
  meetingId: z.string().optional(),
  meetingPassword: z.string().optional(),
  maxParticipants: z.number().int().min(1).max(10000).default(500),
  isRecordable: z.boolean().default(true),
  isRecorded: z.boolean().default(false),
  recordingUrl: z.string().url().optional(),
  enableChat: z.boolean().default(true),
  enableQna: z.boolean().default(true),
  enablePolling: z.boolean().default(false),
  breakoutRooms: z.boolean().default(false),
  waitingRoom: z.boolean().default(true),
  allowDownload: z.boolean().default(false),
  notifications: z.object({
    joinReminder: z.boolean().default(true),
    startReminder: z.boolean().default(true),
    endReminder: z.boolean().default(true)
  }).default({ joinReminder: true, startReminder: true, endReminder: true }),
  tags: z.array(z.string()).optional(),
  isPublished: z.boolean().default(false),
  accessLevel: z.enum(['public', 'enrolled', 'specific_users']).default('enrolled'),
  allowedUserIds: z.array(z.string().uuid()).optional()
});

const ScheduleSchema = z.object({
  liveClassId: z.string().uuid(),
  startTime: z.string().datetime(),
  endTime: z.string().datetime()
});

// ============================================
// LIVE CLASS ENDPOINTS
// ============================================

// GET /api/lms/live-classes - Public list of published live classes
router.get('/live-classes', async (req, res) => {
  try {
    const { courseId, upcomingOnly = 'false', limit = '100', page = '1' } = req.query;

    const courses = await lmsDB.getCourses(false);

    let liveClasses: any[] = [];

    if (courseId) {
      liveClasses = await lmsDB.getLiveClassesByCourseId(courseId as string);
    } else {
      const pageNum = parseInt(page as string, 10);
      const limitNum = Math.min(parseInt(limit as string, 10), 100);
      for (const course of courses) {
        const courseClasses = await lmsDB.getLiveClassesByCourseId(course.id);
        liveClasses.push(...courseClasses);
      }
      liveClasses = liveClasses.slice((pageNum - 1) * limitNum, pageNum * limitNum);
    }

    // Filter published and upcoming if requested
    const now = new Date().toISOString();
    const filtered = liveClasses.filter(lc => {
      if (!lc.isPublished && lc.isPublished !== 1) return false;
      if (upcomingOnly === 'true' && lc.startTime < now) return false;
      return true;
    });

    res.json({
      success: true,
      data: filtered,
      pagination: {
        page: parseInt(page as string, 10),
        limit: parseInt(limit as string, 10),
        total: liveClasses.length
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/live-classes/upcoming - Get upcoming live classes for enrolled courses
router.get('/live-classes/upcoming', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.userId;
    const now = new Date().toISOString();

    // Get user's enrolled courses
    const enrollments = await lmsDB.getUserEnrollments(userId, req.user!.organizationId || 'default-org');
    const courseIds = enrollments.map(e => e.courseId);

    // Get live classes for enrolled courses
    const liveClasses = await lmsDB.getLiveClassesByCourseIds(courseIds);

    // Filter upcoming and published
    const upcoming = liveClasses.filter(lc => {
      if (!lc.isPublished && lc.isPublished !== 1) return false;
      if (lc.startTime < now) return false;
      return true;
    });

    res.json({
      success: true,
      data: upcoming,
      count: upcoming.length
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/live-classes/:id - Get single live class details
router.get('/live-classes/:id', async (req, res) => {
  try {
    const id = param(req.params.id);
    const liveClass = await lmsDB.getLiveClassById(id);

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
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/lms/live-classes - Admin/Faculty: Create a new live class
router.post('/live-classes', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = LiveClassSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: parsed.error.issues[0].message });
      return;
    }

    const data = parsed.data;

    // Verify user has access to the course
    const user = req.user!;
    const hasAccess = user.role === 'admin' ||
      user.role === 'faculty' ||
      await lmsDB.isEnrolled(user.userId, data.courseId);

    if (!hasAccess && user.role !== 'admin' && user.role !== 'faculty') {
      res.status(403).json({ success: false, error: 'You do not have access to this course.', code: 'LC_403' });
      return;
    }

    const id = uuidv4();
    const now = new Date().toISOString();
    const liveClass = await lmsDB.createLiveClass({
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
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/lms/live-classes/:id - Update live class
router.put('/live-classes/:id', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const id = param(req.params.id);
    const parsed = LiveClassSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: parsed.error.issues[0].message });
      return;
    }

    const liveClass = await lmsDB.updateLiveClass(id, parsed.data);
    if (!liveClass) {
      res.status(404).json({ success: false, error: 'Live class not found.', code: 'LC_001' });
      return;
    }

    res.json({ success: true, data: liveClass, message: 'Live class updated successfully.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/lms/live-classes/:id - Delete live class
router.delete('/live-classes/:id', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const id = param(req.params.id);
    const deleted = await lmsDB.deleteLiveClass(id);

    if (!deleted) {
      res.status(404).json({ success: false, error: 'Live class not found.', code: 'LC_001' });
      return;
    }

    res.json({ success: true, message: 'Live class deleted successfully.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// LIVE CLASS REGISTRATION ENDPOINTS
// ============================================

// POST /api/lms/live-classes/:id/register - Register for live class
router.post('/live-classes/:id/register', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const id = param(req.params.id);
    const userId = req.user!.userId;

    // Check if live class exists
    const liveClass = await lmsDB.getLiveClassById(id);
    if (!liveClass) {
      res.status(404).json({ success: false, error: 'Live class not found.', code: 'LC_001' });
      return;
    }

    if (!liveClass.isPublished && liveClass.isPublished !== 1) {
      res.status(403).json({ success: false, error: 'Live class is not open for registration.', code: 'LC_403' });
      return;
    }

    // Check if already registered
    const existingRegistration = await lmsDB.getLiveClassRegistration(userId, id);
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
    const registrations = await lmsDB.getLiveClassRegistrations(id);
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
      const enrolled = await lmsDB.isEnrolled(userId, liveClass.courseId);
      if (!enrolled) {
        res.status(403).json({
          success: false,
          error: 'You must be enrolled in the course to register for this live class.',
          code: 'LC_403'
        });
        return;
      }
    } else if (liveClass.accessLevel === 'specific_users') {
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
    const registration = await lmsDB.createLiveClassRegistration(userId, id);

    // Send notification if enabled
    const notifications = liveClass.notifications || {};
    if (notifications.joinReminder !== false) {
      await systemDB.logAudit({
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
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/live-classes/me - Get my live class registrations
router.get('/live-classes/me', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.userId;
    const registrations = await lmsDB.getLiveClassRegistrationsByUser(userId);

    res.json({
      success: true,
      data: registrations,
      count: registrations.length
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/lms/live-classes/:id/unregister - Unregister from live class
router.post('/live-classes/:id/unregister', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const id = param(req.params.id);
    const userId = req.user!.userId;

    const unregistered = await lmsDB.unregisterFromLiveClass(userId, id);
    if (!unregistered) {
      res.status(404).json({ success: false, error: 'Registration not found.', code: 'LC_404' });
      return;
    }

    res.json({ success: true, message: 'Successfully unregistered from live class.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/live-classes/:id/attendees - Get attendees for a live class (Admin only)
router.get('/live-classes/:id/attendees', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const id = param(req.params.id);
    const { status = 'registered', limit = '100', page = '1' } = req.query;

    const attendees = await lmsDB.getLiveClassAttendees(id, status as string, parseInt(limit as string, 10), parseInt(page as string, 10));

    res.json({
      success: true,
      data: attendees,
      pagination: {
        page: parseInt(page as string, 10),
        limit: parseInt(limit as string, 10)
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// LIVE CLASS SESSION ENDPOINTS
// ============================================

// POST /api/lms/live-classes/:id/join - Join a live class session
router.post('/live-classes/:id/join', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const id = param(req.params.id);
    const userId = req.user!.userId;

    // Check registration
    const registration = await lmsDB.getLiveClassRegistration(userId, id);
    if (!registration) {
      res.status(403).json({
        success: false,
        error: 'You must register for this live class first.',
        code: 'LC_JOIN_403'
      });
      return;
    }

    // Get live class details
    const liveClass = await lmsDB.getLiveClassById(id);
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
    const sessionId = uuidv4();
    const session = await lmsDB.createLiveClassSession({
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
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/lms/live-classes/:id/leave - Leave a live class session
router.post('/live-classes/:id/leave', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const id = param(req.params.id);
    const userId = req.user!.userId;

    const left = await lmsDB.leaveLiveClassSession(id, userId);
    if (!left) {
      res.status(404).json({ success: false, error: 'Session not found.', code: 'LC_SESSION_404' });
      return;
    }

    res.json({ success: true, message: 'Successfully left live class.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/lms/live-classes/:id/session - Get current session info
router.get('/live-classes/:id/session', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const id = param(req.params.id);
    const userId = req.user!.userId;

    const session = await lmsDB.getCurrentLiveClassSession(id, userId);
    if (!session) {
      res.status(404).json({ success: false, error: 'No active session found.', code: 'LC_SESSION_404' });
      return;
    }

    res.json({ success: true, data: session });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;