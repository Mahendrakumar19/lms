import { Router, Response, NextFunction } from 'express';
import { authenticate, optionalAuth, AuthRequest } from '../middleware/auth';
import { inOrg, checkOwner, orgOf } from '../services/tenant';

const router = Router();

// Replies hang from a thread, and the thread from a course: the course decides the organization.
async function threadInOrg(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const store = (await import('../db')).getLocalStore();
    const thread = store.forumThreads?.find((t: any) => t.id === req.params.threadId);
    if (!thread) {
      res.status(404).json({ success: false, error: 'Thread not found' });
      return;
    }
    const { failure } = await checkOwner('course', thread.courseId, orgOf(req));
    if (failure) {
      res.status(failure.status).json(failure.body);
      return;
    }
    next();
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
}

// GET /api/forums/:courseId/threads - List discussion threads
router.get('/:courseId/threads', optionalAuth, inOrg('course', 'params.courseId'), async (req: AuthRequest, res: Response) => {
  try {
    const courseId = res.locals.owner.courseId;
    const store = (await import('../db')).getLocalStore();
    if (!store.forumThreads) store.forumThreads = [];

    const threads = store.forumThreads.filter((t: any) => t.courseId === courseId);
    res.json({ success: true, data: threads });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/forums/:courseId/threads - Create a discussion thread
router.post('/:courseId/threads', authenticate, inOrg('course', 'params.courseId'), async (req: AuthRequest, res: Response) => {
  try {
    const courseId = res.locals.owner.courseId;
    const { title, content, tags } = req.body;

    if (!title || !content) {
      res.status(400).json({ success: false, error: 'Title and content are required' });
      return;
    }

    const store = (await import('../db')).getLocalStore();
    if (!store.forumThreads) store.forumThreads = [];

    const thread = {
      id: `th-${Date.now()}`,
      courseId,
      userId: req.user!.userId,
      userName: req.user!.email.split('@')[0],
      title,
      content,
      tags: tags || [],
      repliesCount: 0,
      createdAt: new Date().toISOString()
    };

    store.forumThreads.unshift(thread);
    (await import('../db')).saveLocalStore(store);

    res.status(201).json({ success: true, data: thread });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/forums/threads/:threadId/replies
router.get('/threads/:threadId/replies', optionalAuth, threadInOrg, async (req: AuthRequest, res: Response) => {
  try {
    const { threadId } = req.params;
    const store = (await import('../db')).getLocalStore();
    if (!store.forumReplies) store.forumReplies = [];

    const replies = store.forumReplies.filter((r: any) => r.threadId === threadId);
    res.json({ success: true, data: replies });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/forums/threads/:threadId/replies
router.post('/threads/:threadId/replies', authenticate, threadInOrg, async (req: AuthRequest, res: Response) => {
  try {
    const { threadId } = req.params;
    const { content } = req.body;

    if (!content) {
      res.status(400).json({ success: false, error: 'Reply content cannot be empty' });
      return;
    }

    const store = (await import('../db')).getLocalStore();
    if (!store.forumReplies) store.forumReplies = [];

    const reply = {
      id: `rep-${Date.now()}`,
      threadId,
      userId: req.user!.userId,
      userName: req.user!.email.split('@')[0],
      role: req.user!.role,
      content,
      createdAt: new Date().toISOString()
    };

    store.forumReplies.push(reply);

    // Increment thread replies count
    const t = store.forumThreads?.find((x: any) => x.id === threadId);
    if (t) t.repliesCount = (t.repliesCount || 0) + 1;

    (await import('../db')).saveLocalStore(store);

    res.status(201).json({ success: true, data: reply });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
