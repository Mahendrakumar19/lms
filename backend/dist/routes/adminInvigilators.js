"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const auth_1 = require("../middleware/auth");
const role_1 = require("../middleware/role");
const dbPostgres_1 = require("../dbPostgres");
const router = (0, express_1.Router)();
// All routes require admin role
router.use(auth_1.authenticate);
router.use((0, role_1.requireRole)('admin'));
/**
 * Get all invigilators with assignments
 * GET /api/admin/invigilators
 */
router.get('/', async (req, res) => {
    try {
        const result = await (0, dbPostgres_1.query)(`
      SELECT
        ia.id,
        ia.user_id,
        u.full_name,
        u.email,
        u.mobile as phone,
        null as employee_id,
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
      GROUP BY ia.id, ia.user_id, u.full_name, u.email, u.mobile, ia.is_active, ia.created_at
      ORDER BY u.full_name
    `);
        res.json({ success: true, data: result });
    }
    catch (error) {
        console.error('Get invigilators error:', error);
        res.status(500).json({ success: false, error: 'Failed to load invigilators' });
    }
});
/**
 * Create invigilator assignment
 * POST /api/admin/invigilators
 */
router.post('/', async (req, res) => {
    try {
        const { user_id, employee_id, phone, is_active = true, assignments = [] } = req.body;
        if (!user_id) {
            return res.status(400).json({ success: false, error: 'user_id is required' });
        }
        // Check if user exists and is not already an invigilator
        const userCheck = await (0, dbPostgres_1.query)(`SELECT id FROM users WHERE id = $1 AND role IN ('invigilator', 'admin')`, [user_id]);
        if (userCheck.length === 0) {
            // Check if user exists with different role
            const anyUser = await (0, dbPostgres_1.query)(`SELECT id, role FROM users WHERE id = $1`, [user_id]);
            if (anyUser.length === 0) {
                return res.status(404).json({ success: false, error: 'User not found' });
            }
            // Update user role to invigilator
            await (0, dbPostgres_1.query)(`UPDATE users SET role = 'invigilator' WHERE id = $1`, [user_id]);
        }
        // Update employee_id and phone if provided
        if (employee_id || phone) {
            await (0, dbPostgres_1.query)(`UPDATE users SET employee_id = COALESCE($1, employee_id), phone = COALESCE($2, phone) WHERE id = $3`, [employee_id || null, phone || null, user_id]);
        }
        // Create assignments
        const createdAssignments = [];
        for (const assignment of assignments) {
            const { exam_center_id, exam_shift_id } = assignment;
            if (!exam_center_id || !exam_shift_id)
                continue;
            // Check if assignment already exists
            const existing = await (0, dbPostgres_1.query)(`SELECT id FROM invigilator_assignments WHERE user_id = $1 AND exam_center_id = $2 AND exam_shift_id = $3`, [user_id, exam_center_id, exam_shift_id]);
            if (existing.length === 0) {
                const result = await (0, dbPostgres_1.query)(`INSERT INTO invigilator_assignments (user_id, exam_center_id, exam_shift_id, is_active, created_by)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING *`, [user_id, exam_center_id, exam_shift_id, is_active, req.user.userId]);
                createdAssignments.push(result[0]);
            }
        }
        res.json({
            success: true,
            message: 'Invigilator created successfully',
            data: { assignments: createdAssignments }
        });
    }
    catch (error) {
        console.error('Create invigilator error:', error);
        res.status(500).json({ success: false, error: 'Failed to create invigilator' });
    }
});
/**
 * Update invigilator assignment
 * PUT /api/admin/invigilators/:id
 */
router.put('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const { employee_id, phone, is_active, assignments = [] } = req.body;
        // Get current assignment
        const current = await (0, dbPostgres_1.query)(`SELECT * FROM invigilator_assignments WHERE id = $1`, [id]);
        if (current.length === 0) {
            return res.status(404).json({ success: false, error: 'Invigilator not found' });
        }
        const currentAssignment = current[0];
        const userId = currentAssignment.user_id;
        // Update user info
        if (employee_id !== undefined || phone !== undefined) {
            await (0, dbPostgres_1.query)(`UPDATE users SET employee_id = COALESCE($1, employee_id), phone = COALESCE($2, phone) WHERE id = $3`, [employee_id || null, phone || null, userId]);
        }
        // Update assignment status
        if (is_active !== undefined) {
            await (0, dbPostgres_1.query)(`UPDATE invigilator_assignments SET is_active = $1 WHERE user_id = $2`, [is_active, userId]);
        }
        // Sync assignments
        // Get existing assignment IDs
        const existingAssignments = await (0, dbPostgres_1.query)(`SELECT id, exam_center_id, exam_shift_id FROM invigilator_assignments WHERE user_id = $1`, [userId]);
        const existingKeys = new Set(existingAssignments.map(r => `${r.exam_center_id}:${r.exam_shift_id}`));
        const newKeys = new Set(assignments.map((a) => `${a.exam_center_id}:${a.exam_shift_id}`));
        // Remove assignments not in new list
        for (const existing of existingAssignments) {
            const key = `${existing.exam_center_id}:${existing.exam_shift_id}`;
            if (!newKeys.has(key)) {
                await (0, dbPostgres_1.query)(`DELETE FROM invigilator_assignments WHERE id = $1`, [existing.id]);
            }
        }
        // Add new assignments
        for (const assignment of assignments) {
            const { exam_center_id, exam_shift_id } = assignment;
            if (!exam_center_id || !exam_shift_id)
                continue;
            const key = `${exam_center_id}:${exam_shift_id}`;
            if (!existingKeys.has(key)) {
                await (0, dbPostgres_1.query)(`INSERT INTO invigilator_assignments (user_id, exam_center_id, exam_shift_id, is_active, created_by)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (user_id, exam_center_id, exam_shift_id) DO UPDATE SET is_active = $4`, [userId, exam_center_id, exam_shift_id, is_active !== undefined ? is_active : true, req.user.userId]);
            }
        }
        res.json({ success: true, message: 'Invigilator updated successfully' });
    }
    catch (error) {
        console.error('Update invigilator error:', error);
        res.status(500).json({ success: false, error: 'Failed to update invigilator' });
    }
});
/**
 * Delete invigilator assignment
 * DELETE /api/admin/invigilators/:id
 */
router.delete('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        // Delete all assignments for this invigilator
        const result = await (0, dbPostgres_1.query)(`DELETE FROM invigilator_assignments WHERE id = $1 RETURNING user_id`, [id]);
        if (result.length === 0) {
            return res.status(404).json({ success: false, error: 'Invigilator not found' });
        }
        res.json({ success: true, message: 'Invigilator removed successfully' });
    }
    catch (error) {
        console.error('Delete invigilator error:', error);
        res.status(500).json({ success: false, error: 'Failed to delete invigilator' });
    }
});
/**
 * Get all users with invigilator role potential
 * GET /api/admin/users
 */
router.get('/users', async (req, res) => {
    try {
        const { role } = req.query;
        let sqlQuery = `
      SELECT id, full_name, email, mobile as phone, NULL as employee_id, role
      FROM users
      WHERE role IN ('invigilator', 'student')
    `;
        const params = [];
        if (role) {
            sqlQuery += ` AND role = $1`;
            params.push(role);
        }
        sqlQuery += ` ORDER BY full_name`;
        const result = await (0, dbPostgres_1.query)(sqlQuery, params);
        res.json({ success: true, data: result });
    }
    catch (error) {
        console.error('Get users error:', error);
        res.status(500).json({ success: false, error: 'Failed to load users' });
    }
});
/**
 * Get all exam centers
 * GET /api/admissions/admin/centers/all
 */
router.get('/centers/all', async (req, res) => {
    try {
        const result = await (0, dbPostgres_1.query)(`
      SELECT id, code, name, city, state, total_capacity, is_active
      FROM exam_centers
      WHERE is_active = true
      ORDER BY city, code
    `);
        res.json({ success: true, data: result });
    }
    catch (error) {
        console.error('Get all centers error:', error);
        res.status(500).json({ success: false, error: 'Failed to load centers' });
    }
});
/**
 * Get all exam shifts
 * GET /api/admissions/admin/shifts/all
 */
router.get('/shifts/all', async (req, res) => {
    try {
        const result = await (0, dbPostgres_1.query)(`
      SELECT es.id, es.exam_center_id, es.shift_name, es.shift_date, es.start_time, es.end_time,
             ec.code as center_code, ec.name as center_name
      FROM exam_shifts es
      JOIN exam_centers ec ON ec.id = es.exam_center_id
      WHERE es.is_active = true
      ORDER BY es.shift_date, es.start_time
    `);
        res.json({ success: true, data: result });
    }
    catch (error) {
        console.error('Get all shifts error:', error);
        res.status(500).json({ success: false, error: 'Failed to load shifts' });
    }
});
exports.default = router;
