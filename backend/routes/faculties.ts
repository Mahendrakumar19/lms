import { Router, Response } from 'express';
import { lmsDB } from '../dbPostgres';
import { requireAdmin } from '../middleware/role';
import { authenticate, optionalAuth, AuthRequest } from '../middleware/auth';

const router = Router();

// GET /api/faculties - List all faculty members (tenant-scoped when authenticated, default-org when anonymous)
router.get('/', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const orgId = req.user?.organizationId || 'default-org';
    const faculty = await lmsDB.getFaculty(orgId);
    res.json({ success: true, data: faculty });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/faculties/:id - Get faculty member by ID (tenant-scoped)
router.get('/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { id: rawId } = req.params;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;
    const orgId = req.user?.organizationId || 'default-org';
    const existing = await lmsDB.getFacultyById(id);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Faculty not found' });
    }
    if (existing.organizationId !== orgId) {
      return res.status(403).json({ success: false, error: 'Forbidden: cross-organization access denied' });
    }
    res.json({ success: true, data: existing });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/faculties - Admin create faculty
router.post('/', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const orgId = req.user?.organizationId || 'default-org';
    const { organizationId: _ignored, ...safeBody } = req.body || {};
    const faculty = await lmsDB.createFaculty({ ...safeBody, organizationId: orgId });
    res.status(201).json({ success: true, data: faculty });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/faculties/:id - Admin update faculty
router.put('/:id', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { id: rawId } = req.params;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;
    const orgId = req.user?.organizationId || 'default-org';

    const existing = await lmsDB.getFacultyById(id);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Faculty not found' });
    }
    if (existing.organizationId !== orgId) {
      return res.status(403).json({ success: false, error: 'Forbidden: cross-organization access denied' });
    }

    const { organizationId: _ignored, ...safeBody } = req.body || {};
    const updated = await lmsDB.updateFaculty(id, safeBody, orgId);
    if (updated === 0) {
      return res.status(404).json({ success: false, error: 'Faculty not found' });
    }
    res.json({ success: true, message: 'Faculty updated successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/faculties/:id - Admin delete faculty
router.delete('/:id', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { id: rawId } = req.params;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;
    const orgId = req.user?.organizationId || 'default-org';

    const existing = await lmsDB.getFacultyById(id);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Faculty not found' });
    }
    if (existing.organizationId !== orgId) {
      return res.status(403).json({ success: false, error: 'Forbidden: cross-organization access denied' });
    }

    const deleted = await lmsDB.deleteFaculty(id, orgId);
    if (deleted === 0) {
      return res.status(404).json({ success: false, error: 'Faculty not found' });
    }
    res.json({ success: true, message: 'Faculty deleted successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
