import { Router, Response, NextFunction } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth';
import { requireRole } from '../middleware/role';
import { inOrg, orgOf, checkOwner, loadManagedUser } from '../services/tenant';
import { examSecurityDB, systemDB, query } from '../dbPostgres';

const router = Router();

// Every exam center and shift in an assignment list must belong to the caller's organization.
async function assignmentsInOrg(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const assignments = req.body?.assignments;
    for (const a of Array.isArray(assignments) ? assignments : []) {
      if (!a?.exam_center_id || !a?.exam_shift_id) continue;
      const failure = (await checkOwner('center', a.exam_center_id, orgOf(req))).failure
        || (await checkOwner('shift', a.exam_shift_id, orgOf(req))).failure;
      if (failure) {
        res.status(failure.status).json(failure.body);
        return;
      }
    }
    next();
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
}

// All routes require admin role
router.use(authenticate);
router.use(requireRole('admin'));

/**
 * Get all invigilators with assignments
 * GET /api/admin/invigilators
 */
router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const result = await query(`
      SELECT
        ia.id,
        ia.user_id,
        u.full_name,
        u.email,
        u.mobile as phone,
        u.employee_id,
        ia.is_active,
        ia.created_at,
        COALESCE(
          json_agg(
            json_build_object(
              'exam_center_id', ec.id,
              'center_code', ec.code,
              'center_name', ec.name,
              'exam_shift_id', es.id,
              'shift_name', es.shift_name,
              'shift_date', es.shift_date
            )
          ) FILTER (WHERE ec.id IS NOT NULL),
          '[]'
        ) as assigned_centers
      FROM invigilator_assignments ia
      JOIN users u ON u.id = ia.user_id
      LEFT JOIN exam_centers ec ON ec.id = ia.exam_center_id
      LEFT JOIN exam_shifts es ON es.id = ia.exam_shift_id
      WHERE COALESCE(u.organization_id, 'default-org') = $1
      GROUP BY ia.id, ia.user_id, u.full_name, u.email, u.mobile, u.employee_id, ia.is_active, ia.created_at
      ORDER BY u.full_name
    `, [orgOf(req)]);

    res.json({ success: true, data: result });
  } catch (error: any) {
    console.error('Get invigilators error:', error);
    res.status(500).json({ success: false, error: 'Failed to load invigilators' });
  }
});

/**
 * Create invigilator assignment
 * POST /api/admin/invigilators
 */
router.post('/', assignmentsInOrg, async (req: AuthRequest, res: Response) => {
  try {
    const { user_id, employee_id, phone, is_active = true, assignments = [] } = req.body;

    if (!user_id) {
      return res.status(400).json({ success: false, error: 'user_id is required' });
    }

    const { failure } = await loadManagedUser(req, user_id);
    if (failure) {
      return res.status(failure.status).json(failure.body);
    }

    // Check if user exists and is not already an invigilator
    const userCheck = await query(
      `SELECT id FROM users WHERE id = $1 AND role IN ('invigilator', 'admin')`,
      [user_id]
    );

    if (userCheck.length === 0) {
      // Check if user exists with different role
      const anyUser = await query(`SELECT id, role FROM users WHERE id = $1`, [user_id]);
      if (anyUser.length === 0) {
        return res.status(404).json({ success: false, error: 'User not found' });
      }
      // Update user role to invigilator
      await query(`UPDATE users SET role = 'invigilator' WHERE id = $1`, [user_id]);
    }

    // Update employee_id and phone if provided
    if (employee_id || phone) {
      await query(
        `UPDATE users SET employee_id = COALESCE($1, employee_id), mobile = COALESCE($2, mobile) WHERE id = $3`,
        [employee_id || null, phone || null, user_id]
      );
    }

    // Create assignments
    const createdAssignments = [];
    for (const assignment of assignments) {
      const { exam_center_id, exam_shift_id } = assignment;
      if (!exam_center_id || !exam_shift_id) continue;

      // Check if assignment already exists
      const existing = await query(
        `SELECT id FROM invigilator_assignments WHERE user_id = $1 AND exam_center_id = $2 AND exam_shift_id = $3`,
        [user_id, exam_center_id, exam_shift_id]
      );

      if (existing.length === 0) {
        const result = await query(
          `INSERT INTO invigilator_assignments (user_id, exam_center_id, exam_shift_id, is_active, created_by)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING *`,
          [user_id, exam_center_id, exam_shift_id, is_active, req.user!.userId]
        );
        createdAssignments.push(result[0]);
      }
    }

    res.json({
      success: true,
      message: 'Invigilator created successfully',
      data: { assignments: createdAssignments }
    });
  } catch (error: any) {
    console.error('Create invigilator error:', error);
    res.status(500).json({ success: false, error: 'Failed to create invigilator' });
  }
});

/**
 * Update invigilator assignment
 * PUT /api/admin/invigilators/:id
 */
router.put('/:id', inOrg('invigilatorAssignment', 'params.id'), assignmentsInOrg, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { employee_id, phone, is_active, assignments = [] } = req.body;

    // Get current assignment
    const current = await query(
      `SELECT * FROM invigilator_assignments WHERE id = $1`,
      [id]
    );

    if (current.length === 0) {
      return res.status(404).json({ success: false, error: 'Invigilator not found' });
    }

    const currentAssignment = current[0];
    const userId = currentAssignment.user_id;

    // Update user info
    if (employee_id !== undefined || phone !== undefined) {
      await query(
        `UPDATE users SET employee_id = COALESCE($1, employee_id), mobile = COALESCE($2, mobile) WHERE id = $3`,
        [employee_id || null, phone || null, userId]
      );
    }

    // Update assignment status
    if (is_active !== undefined) {
      await query(
        `UPDATE invigilator_assignments SET is_active = $1 WHERE user_id = $2`,
        [is_active, userId]
      );
    }

    // Sync assignments
    // Get existing assignment IDs
    const existingAssignments = await query(
      `SELECT id, exam_center_id, exam_shift_id FROM invigilator_assignments WHERE user_id = $1`,
      [userId]
    );

    const existingKeys = new Set(
      existingAssignments.map(r => `${r.exam_center_id}:${r.exam_shift_id}`)
    );

    const newKeys = new Set(
      assignments.map((a: any) => `${a.exam_center_id}:${a.exam_shift_id}`)
    );

    // Remove assignments not in new list
    for (const existing of existingAssignments) {
      const key = `${existing.exam_center_id}:${existing.exam_shift_id}`;
      if (!newKeys.has(key)) {
        await query(
          `DELETE FROM invigilator_assignments WHERE id = $1`,
          [existing.id]
        );
      }
    }

    // Add new assignments
    for (const assignment of assignments) {
      const { exam_center_id, exam_shift_id } = assignment;
      if (!exam_center_id || !exam_shift_id) continue;

      const key = `${exam_center_id}:${exam_shift_id}`;
      if (!existingKeys.has(key)) {
        await query(
          `INSERT INTO invigilator_assignments (user_id, exam_center_id, exam_shift_id, is_active, created_by)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (user_id, exam_center_id, exam_shift_id) DO UPDATE SET is_active = $4`,
          [userId, exam_center_id, exam_shift_id, is_active !== undefined ? is_active : true, req.user!.userId]
        );
      }
    }

    res.json({ success: true, message: 'Invigilator updated successfully' });
  } catch (error: any) {
    console.error('Update invigilator error:', error);
    res.status(500).json({ success: false, error: 'Failed to update invigilator' });
  }
});

/**
 * Delete invigilator assignment
 * DELETE /api/admin/invigilators/:id
 */
router.delete('/:id', inOrg('invigilatorAssignment', 'params.id'), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;

    // Delete all assignments for this invigilator
    const result = await query(
      `DELETE FROM invigilator_assignments WHERE id = $1 RETURNING user_id`,
      [id]
    );

    if (result.length === 0) {
      return res.status(404).json({ success: false, error: 'Invigilator not found' });
    }

    res.json({ success: true, message: 'Invigilator removed successfully' });
  } catch (error: any) {
    console.error('Delete invigilator error:', error);
    res.status(500).json({ success: false, error: 'Failed to delete invigilator' });
  }
});

/**
 * Get all users with invigilator role potential
 * GET /api/admin/users
 */
router.get('/users', async (req: AuthRequest, res: Response) => {
  try {
    const { role } = req.query;

    let sqlQuery = `
      SELECT id, full_name, email, mobile as phone, employee_id, role
      FROM users
      WHERE role IN ('invigilator', 'student')
        AND COALESCE(organization_id, 'default-org') = $1
    `;
    const params: any[] = [orgOf(req)];

    if (role) {
      sqlQuery += ` AND role = $2`;
      params.push(role);
    }

    sqlQuery += ` ORDER BY full_name`;

    const result = await query(sqlQuery, params);
    res.json({ success: true, data: result });
  } catch (error: any) {
    console.error('Get users error:', error);
    res.status(500).json({ success: false, error: 'Failed to load users' });
  }
});

/**
 * Get all exam centers
 * GET /api/admissions/admin/centers/all
 */
router.get('/centers/all', async (req: AuthRequest, res: Response) => {
  try {
    const result = await query(`
      SELECT id, code, name, city, state, total_capacity, is_active
      FROM exam_centers
      WHERE is_active = true
        AND exam_id IN (SELECT id FROM courses WHERE COALESCE(organization_id, 'default-org') = $1)
      ORDER BY city, code
    `, [orgOf(req)]);
    res.json({ success: true, data: result });
  } catch (error: any) {
    console.error('Get all centers error:', error);
    res.status(500).json({ success: false, error: 'Failed to load centers' });
  }
});

/**
 * Get all exam shifts
 * GET /api/admissions/admin/shifts/all
 */
router.get('/shifts/all', async (req: AuthRequest, res: Response) => {
  try {
    const result = await query(`
      SELECT es.id, es.exam_center_id, es.shift_name, es.shift_date, es.start_time, es.end_time,
             ec.code as center_code, ec.name as center_name
      FROM exam_shifts es
      JOIN exam_centers ec ON ec.id = es.exam_center_id
      WHERE es.is_active = true
        AND es.exam_id IN (SELECT id FROM courses WHERE COALESCE(organization_id, 'default-org') = $1)
      ORDER BY es.shift_date, es.start_time
    `, [orgOf(req)]);
    res.json({ success: true, data: result });
  } catch (error: any) {
    console.error('Get all shifts error:', error);
    res.status(500).json({ success: false, error: 'Failed to load shifts' });
  }
});

export default router;