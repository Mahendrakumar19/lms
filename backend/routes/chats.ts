import { Router, Response } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth';
import { lmsDB } from '../dbPostgres';
import { inOrg, enrolledOrStaff } from '../services/tenant';

const router = Router();

// GET /api/chats/:courseId/messages - Get recent messages for a course chat room
router.get('/:courseId/messages', authenticate, inOrg('course', 'params.courseId'), enrolledOrStaff, async (req: AuthRequest, res: Response) => {
  try {
    const courseId = res.locals.owner.courseId;
    const limit = Number(req.query.limit) || 50;
    const messages = await lmsDB.getChatMessages(courseId, limit);
    res.json({ success: true, data: messages });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/chats/:courseId/messages - Post a chat message
router.post('/:courseId/messages', authenticate, inOrg('course', 'params.courseId'), enrolledOrStaff, async (req: AuthRequest, res: Response) => {
  const courseId = res.locals.owner.courseId;
  const { message } = req.body || {};

  if (typeof message !== 'string' || !message.trim()) {
    res.status(400).json({ success: false, error: 'Message cannot be empty.' });
    return;
  }

  try {
    const msg = await lmsDB.createChatMessage({
      courseId,
      userId: req.user!.userId,
      message: message.trim()
    });

    res.status(201).json({ success: true, data: msg });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
