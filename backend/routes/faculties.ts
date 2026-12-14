import { Router, Request, Response } from 'express';
import { lmsDB } from '../dbPostgres';
import { requireAdmin } from '../middleware/role';
import { authenticate } from '../middleware/auth';

const router = Router();

// GET /api/faculties - List all faculty members
router.get('/', async (req, res) => {
  try {
    const faculty = await lmsDB.getFaculty();
    res.json({ success: true, data: faculty });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/faculties - Admin create faculty
router.post('/', authenticate, requireAdmin, async (req: Request, res: Response) => {
  try {
    const faculty = await lmsDB.createFaculty(req.body);
    res.status(201).json({ success: true, data: faculty });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/faculties/:id - Admin update faculty
router.put('/:id', authenticate, requireAdmin, async (req: Request, res: Response) => {
  try {
    const { id: rawId } = req.params;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;
    await lmsDB.updateFaculty(id, req.body);
    res.json({ success: true, message: 'Faculty updated successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/faculties/:id - Admin delete faculty
router.delete('/:id', authenticate, requireAdmin, async (req: Request, res: Response) => {
  try {
    const { id: rawId } = req.params;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;
    await lmsDB.deleteFaculty(id);
    res.json({ success: true, message: 'Faculty deleted successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
