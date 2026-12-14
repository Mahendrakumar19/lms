import { Router, Response } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth';
import { lmsDB } from '../dbPostgres';

const router = Router();

// GET /api/chats/:courseId/messages - Get recent messages for a course chat room
router.get('/:courseId/messages', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { courseId: rawCourseId } = req.params;
    const courseId = Array.isArray(rawCourseId) ? rawCourseId[0] : rawCourseId;
    const limit = Number(req.query.limit) || 50;
    const messages = await lmsDB.getChatMessages(courseId, limit);
    res.json({ success: true, data: messages });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/chats/:courseId/messages - Post a chat message
router.post('/:courseId/messages', authenticate, async (req: AuthRequest, res: Response) => {
  const { courseId: rawCourseId } = req.params;
  const courseId = Array.isArray(rawCourseId) ? rawCourseId[0] : rawCourseId;
  const { message } = req.body;

  if (!message || !message.trim()) {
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
