"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const auth_1 = require("../middleware/auth");
const role_1 = require("../middleware/role");
const dbPostgres_1 = require("../dbPostgres");
const socket_1 = require("../socket");
const router = (0, express_1.Router)();
// All routes require authentication and invigilator/admin role
router.use(auth_1.authenticate);
router.use((0, role_1.requireRole)('admin', 'invigilator'));
/**
 * Get centers assigned to this invigilator
 * GET /api/invigilator/centers
 */
router.get('/centers', async (req, res) => {
    try {
        const userId = req.user.userId;
        const userRole = req.user.role;
        let centers;
        if (userRole === 'admin') {
            // Admin sees all centers with active shifts
            const rows = await (0, dbPostgres_1.query)(`
        SELECT
          ec.id, ec.code, ec.name, ec.city, ec.state,
          es.id as shift_id, es.shift_name, es.shift_date, es.start_time, es.end_time,
          es.reporting_time, es.gate_closing_time, es.capacity, es.allocated_count
        FROM exam_centers ec
        JOIN exam_shifts es ON es.exam_center_id = ec.id
        WHERE ec.is_active = true AND es.is_active = true
        AND es.shift_date >= CURRENT_DATE
        ORDER BY es.shift_date, es.start_time, ec.code
      `);
            centers = rows.map(row => ({
                id: row.id,
                code: row.code,
                name: row.name,
                city: row.city,
                shift: {
                    id: row.shift_id,
                    shift_name: row.shift_name,
                    shift_date: row.shift_date,
                    start_time: row.start_time,
                    end_time: row.end_time,
                    reporting_time: row.reporting_time,
                    gate_closing_time: row.gate_closing_time,
                    capacity: row.capacity,
                    allocated_count: row.allocated_count,
                }
            }));
        }
        else {
            // Invigilator sees only assigned centers
            const rows = await (0, dbPostgres_1.query)(`
        SELECT
          ec.id, ec.code, ec.name, ec.city, ec.state,
          es.id as shift_id, es.shift_name, es.shift_date, es.start_time, es.end_time,
          es.reporting_time, es.gate_closing_time, es.capacity, es.allocated_count
        FROM exam_centers ec
        JOIN exam_shifts es ON es.exam_center_id = ec.id
        JOIN invigilator_assignments ia ON ia.exam_center_id = ec.id AND ia.exam_shift_id = es.id
        WHERE ia.user_id = $1 AND ec.is_active = true AND es.is_active = true
        AND es.shift_date >= CURRENT_DATE
        ORDER BY es.shift_date, es.start_time, ec.code
      `, [userId]);
            centers = rows.map(row => ({
                id: row.id,
                code: row.code,
                name: row.name,
                city: row.city,
                shift: {
                    id: row.shift_id,
                    shift_name: row.shift_name,
                    shift_date: row.shift_date,
                    start_time: row.start_time,
                    end_time: row.end_time,
                    reporting_time: row.reporting_time,
                    gate_closing_time: row.gate_closing_time,
                    capacity: row.capacity,
                    allocated_count: row.allocated_count,
                }
            }));
        }
        res.json({ success: true, data: centers });
    }
    catch (error) {
        console.error('Get invigilator centers error:', error);
        res.status(500).json({ success: false, error: 'Failed to load centers' });
    }
});
/**
 * Get students for a center/shift
 * GET /api/invigilator/students/:centerId
 */
router.get('/students/:centerId', async (req, res) => {
    try {
        const { centerId } = req.params;
        const { shiftId } = req.query;
        const userId = req.user.userId;
        const userRole = req.user.role;
        // Verify access
        if (userRole !== 'admin') {
            const accessCheck = await (0, dbPostgres_1.query)(`SELECT 1 FROM invigilator_assignments WHERE user_id = $1 AND exam_center_id = $2 AND (exam_shift_id = $3 OR $3 IS NULL)`, [userId, centerId, shiftId || null]);
            if (accessCheck.length === 0) {
                return res.status(403).json({ success: false, error: 'Not authorized for this center' });
            }
        }
        let sqlQuery = `
      SELECT
        oes.id as session_id,
        oes.form_id as user_id,
        u.full_name as student_name,
        u.email as student_email,
        af.roll_number as student_roll,
        ec.code as center_code,
        es.shift_name,
        oes.status,
        oes.violation_count as violations,
        oes.last_heartbeat_at as last_seen,
        COALESCE((
          SELECT key::int FROM jsonb_object_keys(oes.draft_answers) as key LIMIT 1
        ), 0) as current_question,
        90 as total_questions,
        CASE
          WHEN oes.status = 'COMPLETED' OR oes.status = 'AUTO_SUBMITTED' THEN 100
          WHEN oes.status = 'IN_PROGRESS' THEN
            COALESCE((
              SELECT key::int FROM jsonb_object_keys(oes.draft_answers) as key LIMIT 1
            ) * 100 / 90, 0)
          ELSE 0
        END as progress,
        oes.browser_fingerprint as device_fingerprint,
        oes.ip_address,
        false as location_verified,
        oes.camera_access_granted as camera_active,
        oes.mic_access_granted as microphone_active,
        oes.screen_share_active as seb_verified,
        oes.warning_count as warnings
      FROM online_exam_sessions oes
      JOIN admit_cards ac ON ac.id = oes.admit_card_id
      JOIN admission_forms af ON af.id = oes.form_id
      JOIN users u ON u.id = af.user_id
      JOIN exam_centers ec ON ec.id = ac.exam_center_id
      JOIN exam_shifts es ON es.id = ac.exam_shift_id
      WHERE ac.exam_center_id = $1
    `;
        const params = [centerId];
        if (shiftId) {
            sqlQuery += ` AND ac.exam_shift_id = $2`;
            params.push(shiftId);
        }
        sqlQuery += ` ORDER BY u.full_name`;
        const rows = await (0, dbPostgres_1.query)(sqlQuery, params);
        const students = rows.map(row => ({
            session_id: row.session_id,
            user_id: row.user_id,
            student_name: row.student_name,
            student_email: row.student_email,
            student_roll: row.student_roll,
            center_code: row.center_code,
            shift_name: row.shift_name,
            status: row.status,
            violations: row.violations,
            last_seen: row.last_seen,
            current_question: row.current_question,
            total_questions: row.total_questions,
            progress: row.progress,
            device_fingerprint: row.device_fingerprint,
            ip_address: row.ip_address,
            location_verified: row.location_verified,
            camera_active: row.camera_active,
            microphone_active: row.microphone_active,
            seb_verified: row.seb_verified,
            warnings: row.warnings || [],
        }));
        // Get stats
        const statsResult = await (0, dbPostgres_1.query)(`
      SELECT
        COUNT(*) as total_allotted,
        COUNT(*) FILTER (WHERE oes.status = 'LOGGED_IN') as checked_in,
        COUNT(*) FILTER (WHERE oes.status = 'IN_PROGRESS') as in_exam,
        COUNT(*) FILTER (WHERE oes.status IN ('COMPLETED', 'AUTO_SUBMITTED')) as completed,
        COUNT(*) FILTER (WHERE oes.violation_count >= 3) as violations,
        COUNT(*) FILTER (WHERE oes.status = 'TERMINATED') as disconnected,
        COUNT(*) FILTER (WHERE oes.status = 'NOT_STARTED') as absent
      FROM online_exam_sessions oes
      JOIN admit_cards ac ON ac.id = oes.admit_card_id
      WHERE ac.exam_center_id = $1 ${shiftId ? 'AND ac.exam_shift_id = $2' : ''}
    `, params);
        const stats = statsResult[0];
        res.json({ success: true, data: { students, stats } });
    }
    catch (error) {
        console.error('Get invigilator students error:', error);
        res.status(500).json({ success: false, error: 'Failed to load students' });
    }
});
/**
 * Manual check-in for a student
 * POST /api/invigilator/checkin/:sessionId
 */
router.post('/checkin/:sessionId', async (req, res) => {
    try {
        const { sessionId } = req.params;
        const userId = req.user.userId;
        const userRole = req.user.role;
        // Get session and verify access
        const sessionResult = await (0, dbPostgres_1.query)(`
      SELECT
        oes.*,
        ac.exam_center_id as center_id,
        es.id as shift_id,
        es.exam_id as exam_id,
        u.id as user_id,
        u.full_name as student_name,
        u.email as student_email,
        af.roll_number as student_roll,
        ec.code as center_code,
        es.shift_name
      FROM online_exam_sessions oes
      JOIN admit_cards ac ON ac.id = oes.admit_card_id
      JOIN exam_centers ec ON ec.id = ac.exam_center_id
      JOIN exam_shifts es ON es.id = ac.exam_shift_id
      JOIN admission_forms af ON af.id = oes.form_id
      JOIN users u ON u.id = af.user_id
      WHERE oes.id = $1
    `, [sessionId]);
        if (sessionResult.length === 0) {
            return res.status(404).json({ success: false, error: 'Session not found' });
        }
        const session = sessionResult[0];
        if (userRole !== 'admin') {
            const accessCheck = await (0, dbPostgres_1.query)(`SELECT 1 FROM invigilator_assignments WHERE user_id = $1 AND exam_center_id = $2 AND exam_shift_id = $3`, [userId, session.center_id, session.shift_id]);
            if (accessCheck.length === 0) {
                return res.status(403).json({ success: false, error: 'Not authorized' });
            }
        }
        if (session.status !== 'NOT_STARTED' && session.status !== 'LOGGED_IN' && session.status !== 'absent') {
            return res.status(400).json({ success: false, error: `Cannot check in: current status is ${session.status}` });
        }
        // Update session status - use IN_PROGRESS as the checked-in status
        console.log('[CHECKIN] Updating session:', sessionId);
        await (0, dbPostgres_1.query)(`
      UPDATE online_exam_sessions
      SET status = 'IN_PROGRESS', last_heartbeat_at = NOW(), login_time = NOW()
      WHERE id = $1
    `, [sessionId]);
        console.log('[CHECKIN] Session updated');
        // Log to audit - proctor_audit_logs uses attempt_id (which is oes.id)
        console.log('[CHECKIN] Inserting audit log:', sessionId, session.user_id, session.exam_id);
        await (0, dbPostgres_1.query)(`
      INSERT INTO proctor_audit_logs (attempt_id, user_id, exam_id, event_type, severity, message, metadata, violation_count_at_event, time_elapsed_seconds)
      VALUES ($1, $2, $3, 'manual_checkin', 'info', 'Manual check-in by invigilator', $4, $5, $6)
    `, [sessionId, session.user_id, session.exam_id, JSON.stringify({ invigilator_id: userId, timestamp: new Date().toISOString() }), session.violation_count || 0, 0]);
        console.log('[CHECKIN] Audit log inserted');
        // Emit real-time update
        const io = (0, socket_1.getIO)();
        io.to(`invigilator:${session.center_id}`).emit('student:checkin', {
            session_id: sessionId,
            user_id: session.user_id,
            student_name: session.student_name,
            student_email: session.student_email,
            student_roll: session.student_roll,
            center_code: session.center_code,
            shift_name: session.shift_name,
            status: 'checked_in',
            violations: 0,
            last_seen: new Date().toISOString(),
            current_question: 0,
            total_questions: session.total_questions,
            progress: 0,
            device_fingerprint: session.device_fingerprint,
            ip_address: session.ip_address,
            location_verified: session.location_verified,
            camera_active: false,
            microphone_active: false,
            seb_verified: session.seb_verified,
            warnings: [],
        });
        // Also emit to admin room
        io.to('admin:invigilator').emit('student:status_update', { session_id: sessionId, status: 'checked_in' });
        res.json({ success: true, message: 'Student checked in successfully' });
    }
    catch (error) {
        console.error('Manual checkin error:', error);
        res.status(500).json({ success: false, error: 'Failed to check in student' });
    }
});
/**
 * Force submit a student's exam
 * POST /api/invigilator/force-submit/:sessionId
 */
router.post('/force-submit/:sessionId', async (req, res) => {
    try {
        const { sessionId } = req.params;
        const { reason = 'Force submitted by invigilator' } = req.body;
        const userId = req.user.userId;
        const userRole = req.user.role;
        // Get session and verify access
        const sessionResult = await (0, dbPostgres_1.query)(`
      SELECT
        oes.*,
        ac.exam_center_id as center_id,
        es.id as shift_id,
        es.exam_id as exam_id
      FROM online_exam_sessions oes
      JOIN admit_cards ac ON ac.id = oes.admit_card_id
      JOIN exam_centers ec ON ec.id = ac.exam_center_id
      JOIN exam_shifts es ON es.id = ac.exam_shift_id
      WHERE oes.id = $1
    `, [sessionId]);
        if (sessionResult.length === 0) {
            return res.status(404).json({ success: false, error: 'Session not found' });
        }
        const session = sessionResult[0];
        if (userRole !== 'admin') {
            const accessCheck = await (0, dbPostgres_1.query)(`SELECT 1 FROM invigilator_assignments WHERE user_id = $1 AND exam_center_id = $2 AND exam_shift_id = $3`, [userId, session.center_id, session.shift_id]);
            if (accessCheck.length === 0) {
                return res.status(403).json({ success: false, error: 'Not authorized' });
            }
        }
        if (session.status !== 'IN_PROGRESS') {
            return res.status(400).json({ success: false, error: `Cannot force submit: current status is ${session.status}` });
        }
        // Calculate time elapsed (from exam_start_time or login_time)
        const startTime = session.exam_start_time || session.login_time;
        const timeElapsedSeconds = startTime ? Math.floor((Date.now() - new Date(startTime).getTime()) / 1000) : 0;
        // Update session status
        await (0, dbPostgres_1.query)(`
      UPDATE online_exam_sessions
      SET status = 'COMPLETED', last_heartbeat_at = NOW(), exam_end_time = NOW(), auto_submitted = true, auto_submit_reason = $1
      WHERE id = $2
    `, [reason, sessionId]);
        // Log to audit - proctor_audit_logs uses attempt_id (which is oes.id)
        await (0, dbPostgres_1.query)(`
      INSERT INTO proctor_audit_logs (attempt_id, user_id, exam_id, event_type, severity, message, metadata, violation_count_at_event, time_elapsed_seconds)
      VALUES ($1, $2, $3, 'force_submit', 'warning', 'Force submitted by invigilator', $4, $5, $6)
    `, [sessionId, session.user_id, session.exam_id, JSON.stringify({ invigilator_id: userId, reason, timestamp: new Date().toISOString() }), session.violation_count || 0, timeElapsedSeconds]);
        // Emit real-time update
        const io = (0, socket_1.getIO)();
        io.to(`invigilator:${session.center_id}`).emit('student:status_update', { session_id: sessionId, status: 'completed' });
        io.to('admin:invigilator').emit('student:status_update', { session_id: sessionId, status: 'completed' });
        res.json({ success: true, message: 'Exam force submitted successfully' });
    }
    catch (error) {
        console.error('Force submit error:', error);
        res.status(500).json({ success: false, error: 'Failed to force submit exam' });
    }
});
/**
 * Disconnect a student (kick from exam)
 * POST /api/invigilator/disconnect/:sessionId
 */
router.post('/disconnect/:sessionId', async (req, res) => {
    try {
        const { sessionId } = req.params;
        const { reason = 'Disconnected by invigilator' } = req.body;
        const userId = req.user.userId;
        const userRole = req.user.role;
        // Get session and verify access
        const sessionResult = await (0, dbPostgres_1.query)(`
      SELECT
        oes.*,
        ac.exam_center_id as center_id,
        es.id as shift_id,
        es.exam_id as exam_id
      FROM online_exam_sessions oes
      JOIN admit_cards ac ON ac.id = oes.admit_card_id
      JOIN exam_centers ec ON ec.id = ac.exam_center_id
      JOIN exam_shifts es ON es.id = ac.exam_shift_id
      WHERE oes.id = $1
    `, [sessionId]);
        if (sessionResult.length === 0) {
            return res.status(404).json({ success: false, error: 'Session not found' });
        }
        const session = sessionResult[0];
        if (userRole !== 'admin') {
            const accessCheck = await (0, dbPostgres_1.query)(`SELECT 1 FROM invigilator_assignments WHERE user_id = $1 AND exam_center_id = $2 AND exam_shift_id = $3`, [userId, session.center_id, session.shift_id]);
            if (accessCheck.length === 0) {
                return res.status(403).json({ success: false, error: 'Not authorized' });
            }
        }
        // Update session status
        await (0, dbPostgres_1.query)(`
      UPDATE online_exam_sessions
      SET status = 'TERMINATED', last_heartbeat_at = NOW(), disconnected_reason = $1, disconnected_by = $2
      WHERE id = $3
    `, [reason, userId, sessionId]);
        // Calculate time elapsed (from login_time or exam_start_time)
        const startTime = session.exam_start_time || session.login_time;
        const timeElapsedSeconds = startTime ? Math.floor((Date.now() - new Date(startTime).getTime()) / 1000) : 0;
        // Log to audit - proctor_audit_logs uses attempt_id (which is oes.id)
        await (0, dbPostgres_1.query)(`
      INSERT INTO proctor_audit_logs (attempt_id, user_id, exam_id, event_type, severity, message, metadata, violation_count_at_event, time_elapsed_seconds)
      VALUES ($1, $2, $3, 'manual_disconnect', 'warning', 'Disconnected by invigilator', $4, $5, $6)
    `, [sessionId, session.user_id, session.exam_id, JSON.stringify({ invigilator_id: userId, reason, timestamp: new Date().toISOString() }), session.violation_count || 0, timeElapsedSeconds]);
        // Emit real-time update
        const io = (0, socket_1.getIO)();
        io.to(`invigilator:${session.center_id}`).emit('student:status_update', { session_id: sessionId, status: 'disconnected' });
        io.to('admin:invigilator').emit('student:status_update', { session_id: sessionId, status: 'disconnected' });
        // Also emit to student's socket to force disconnect
        io.to(`proctor:${sessionId}`).emit('force_disconnect', { reason });
        res.json({ success: true, message: 'Student disconnected successfully' });
    }
    catch (error) {
        console.error('Disconnect student error:', error);
        res.status(500).json({ success: false, error: 'Failed to disconnect student' });
    }
});
/**
 * Get all violation logs for a center/shift
 * GET /api/invigilator/violations/:centerId
 */
router.get('/violations/:centerId', async (req, res) => {
    try {
        const { centerId } = req.params;
        const { shiftId } = req.query;
        const userId = req.user.userId;
        const userRole = req.user.role;
        // Verify access
        if (userRole !== 'admin') {
            const accessCheck = await (0, dbPostgres_1.query)(`SELECT 1 FROM invigilator_assignments WHERE user_id = $1 AND exam_center_id = $2 AND (exam_shift_id = $3 OR $3 IS NULL)`, [userId, centerId, shiftId || null]);
            if (accessCheck.length === 0) {
                return res.status(403).json({ success: false, error: 'Not authorized for this center' });
            }
        }
        // For B.Tech entrance exam (online_exam_sessions), violations are stored
        // directly in the online_exam_sessions table columns.
        // The proctor_events/proctor_audit_logs tables are for the regular quiz system.
        let sqlQuery = `
      SELECT
        oes.id as session_id,
        u.full_name as student_name,
        af.roll_number as student_roll,
        u.email as student_email,
        ec.code as center_code,
        es.shift_name,
        oes.violation_count,
        oes.warning_count,
        oes.critical_violation_count,
        oes.fullscreen_exits_count,
        oes.tab_switches_count,
        oes.copy_paste_attempts,
        oes.right_click_attempts,
        oes.devtools_opened_count,
        oes.multiple_faces_detected_count,
        oes.face_missing_duration_seconds,
        oes.looking_away_count,
        oes.last_face_detected_at,
        oes.last_multiple_faces_at,
        oes.last_fullscreen_exit_at,
        oes.last_tab_switch_at,
        oes.auto_submitted,
        oes.auto_submit_reason,
        oes.status,
        oes.last_heartbeat_at as last_seen
      FROM online_exam_sessions oes
      JOIN admit_cards ac ON ac.id = oes.admit_card_id
      JOIN admission_forms af ON af.id = oes.form_id
      JOIN users u ON u.id = af.user_id
      JOIN exam_centers ec ON ec.id = ac.exam_center_id
      JOIN exam_shifts es ON es.id = ac.exam_shift_id
      WHERE ac.exam_center_id = $1
      AND (oes.violation_count > 0 OR oes.warning_count > 0 OR oes.critical_violation_count > 0
           OR oes.fullscreen_exits_count > 0 OR oes.tab_switches_count > 0
           OR oes.copy_paste_attempts > 0 OR oes.right_click_attempts > 0
           OR oes.devtools_opened_count > 0 OR oes.multiple_faces_detected_count > 0
           OR oes.face_missing_duration_seconds > 0 OR oes.looking_away_count > 0
           OR oes.auto_submitted = true)
    `;
        const params = [centerId];
        if (shiftId) {
            sqlQuery += ` AND ac.exam_shift_id = $2`;
            params.push(shiftId);
        }
        sqlQuery += ` ORDER BY oes.last_heartbeat_at DESC NULLS LAST`;
        const violationsResult = await (0, dbPostgres_1.query)(sqlQuery, params);
        res.json({ success: true, data: { logs: violationsResult, events: [] } });
    }
    catch (error) {
        console.error('Get violations error:', error);
        res.status(500).json({ success: false, error: 'Failed to load violations' });
    }
});
/**
 * Get violation details for a session
 * GET /api/invigilator/violations/session/:sessionId
 */
router.get('/violations/session/:sessionId', async (req, res) => {
    try {
        const { sessionId } = req.params;
        const userId = req.user.userId;
        const userRole = req.user.role;
        // Verify access
        const sessionResult = await (0, dbPostgres_1.query)(`
      SELECT
        oes.*,
        ac.exam_center_id as center_id,
        ac.exam_shift_id as shift_id
      FROM online_exam_sessions oes
      JOIN admit_cards ac ON ac.id = oes.admit_card_id
      JOIN exam_centers ec ON ec.id = ac.exam_center_id
      JOIN exam_shifts es ON es.id = ac.exam_shift_id
      WHERE oes.id = $1
    `, [sessionId]);
        if (sessionResult.length === 0) {
            return res.status(404).json({ success: false, error: 'Session not found' });
        }
        const session = sessionResult[0];
        if (userRole !== 'admin') {
            const accessCheck = await (0, dbPostgres_1.query)(`SELECT 1 FROM invigilator_assignments WHERE user_id = $1 AND exam_center_id = $2 AND exam_shift_id = $3`, [userId, session.center_id, session.shift_id]);
            if (accessCheck.length === 0) {
                return res.status(403).json({ success: false, error: 'Not authorized' });
            }
        }
        // Get violation logs - proctor_audit_logs uses attempt_id, not session_id
        const violationsResult = await (0, dbPostgres_1.query)(`
      SELECT * FROM proctor_audit_logs
      WHERE attempt_id = $1 AND event_type IN ('face_missing', 'multiple_faces', 'tab_switch', 'devtools_open', 'copy_paste', 'vpn_detected', 'fullscreen_exit', 'manual_disconnect', 'force_submit')
      ORDER BY created_at DESC
    `, [sessionId]);
        res.json({ success: true, data: violationsResult });
    }
    catch (error) {
        console.error('Get violations error:', error);
        res.status(500).json({ success: false, error: 'Failed to load violations' });
    }
});
/**
 * Export attendance CSV
 * GET /api/invigilator/export/:centerId
 */
router.get('/export/:centerId', async (req, res) => {
    try {
        const { centerId } = req.params;
        const { shiftId } = req.query;
        const userId = req.user.userId;
        const userRole = req.user.role;
        if (userRole !== 'admin') {
            const accessCheck = await (0, dbPostgres_1.query)(`SELECT 1 FROM invigilator_assignments WHERE user_id = $1 AND exam_center_id = $2 AND (exam_shift_id = $3 OR $3 IS NULL)`, [userId, centerId, shiftId || null]);
            if (accessCheck.length === 0) {
                return res.status(403).json({ success: false, error: 'Not authorized' });
            }
        }
        let sqlQuery = `
      SELECT
        u.full_name as student_name, af.roll_number, u.email,
        oes.status, oes.violation_count as violations,
        CASE
          WHEN oes.status = 'COMPLETED' OR oes.status = 'AUTO_SUBMITTED' THEN 100
          WHEN oes.status = 'IN_PROGRESS' AND oes.draft_answers IS NOT NULL THEN COALESCE((SELECT key::int FROM jsonb_object_keys(oes.draft_answers) AS key ORDER BY key::int DESC LIMIT 1) * 100 / 90, 0)
          ELSE 0
        END as progress,
        CASE
          WHEN oes.status = 'IN_PROGRESS' AND oes.draft_answers IS NOT NULL THEN COALESCE((SELECT key::int FROM jsonb_object_keys(oes.draft_answers) AS key ORDER BY key::int DESC LIMIT 1), 0)
          ELSE 0
        END as current_question,
        90 as total_questions,
        oes.login_time as checkin_time,
        oes.exam_start_time as start_time,
        oes.exam_end_time as end_time,
        oes.camera_access_granted as camera_active,
        oes.mic_access_granted as microphone_active,
        oes.screen_share_active as seb_verified,
        false as location_verified,
        ec.code as center_code, es.shift_name, es.shift_date
      FROM online_exam_sessions oes
      JOIN admit_cards ac ON ac.id = oes.admit_card_id
      JOIN admission_forms af ON af.id = oes.form_id
      JOIN users u ON u.id = af.user_id
      JOIN exam_centers ec ON ec.id = ac.exam_center_id
      JOIN exam_shifts es ON es.id = ac.exam_shift_id
      WHERE ac.exam_center_id = $1
    `;
        const params = [centerId];
        if (shiftId) {
            sqlQuery += ` AND ac.exam_shift_id = $2`;
            params.push(shiftId);
        }
        sqlQuery += ` ORDER BY u.full_name`;
        const rows = await (0, dbPostgres_1.query)(sqlQuery, params);
        // Generate CSV
        const headers = [
            'Student Name', 'Roll Number', 'Email', 'Center', 'Shift', 'Date',
            'Status', 'Violations', 'Progress %', 'Question', 'Total Questions',
            'Check-in Time', 'Start Time', 'End Time',
            'Camera', 'Microphone', 'SEB Verified', 'Location Verified'
        ];
        const csvRows = rows.map(row => [
            row.student_name, row.roll_number, row.student_email,
            row.center_code, row.shift_name, row.shift_date,
            row.status, row.violations, row.progress, row.current_question, row.total_questions,
            row.checkin_time ? new Date(row.checkin_time).toLocaleString() : '',
            row.start_time ? new Date(row.start_time).toLocaleString() : '',
            row.end_time ? new Date(row.end_time).toLocaleString() : '',
            row.camera_active ? 'Yes' : 'No',
            row.microphone_active ? 'Yes' : 'No',
            row.seb_verified ? 'Yes' : 'No',
            row.location_verified ? 'Yes' : 'No',
        ]);
        const csv = [headers.join(','), ...csvRows.map(r => r.map(v => `"${v}"`).join(','))].join('\n');
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="attendance-${centerId}-${new Date().toISOString().split('T')[0]}.csv"`);
        res.send(csv);
    }
    catch (error) {
        console.error('Export attendance error:', error);
        res.status(500).json({ success: false, error: 'Failed to export attendance' });
    }
});
/**
 * Broadcast message to all students in a center/shift
 * POST /api/invigilator/broadcast
 */
router.post('/broadcast', async (req, res) => {
    try {
        const { centerId, shiftId, message, type = 'info' } = req.body;
        const userId = req.user.userId;
        const userRole = req.user.role;
        if (!centerId || !message) {
            return res.status(400).json({ success: false, error: 'centerId and message are required' });
        }
        if (userRole !== 'admin') {
            const accessCheck = await (0, dbPostgres_1.query)(`SELECT 1 FROM invigilator_assignments WHERE user_id = $1 AND exam_center_id = $2 AND (exam_shift_id = $3 OR $3 IS NULL)`, [userId, centerId, shiftId || null]);
            if (accessCheck.length === 0) {
                return res.status(403).json({ success: false, error: 'Not authorized' });
            }
        }
        // Emit to all students in the center/shift
        const io = (0, socket_1.getIO)();
        const room = shiftId ? `proctor:center:${centerId}:shift:${shiftId}` : `proctor:center:${centerId}`;
        io.to(room).emit('broadcast_message', {
            message,
            type, // info, warning, alert
            from: 'invigilator',
            timestamp: new Date().toISOString(),
        });
        // Log - proctor_audit_logs uses attempt_id, for broadcasts we use a special marker
        await (0, dbPostgres_1.query)(`
      INSERT INTO proctor_audit_logs (attempt_id, user_id, exam_id, event_type, severity, message, metadata, violation_count_at_event, time_elapsed_seconds)
      VALUES ($1, $2, $3, 'broadcast', 'info', 'Broadcast message sent', $4, 0, 0)
    `, ['broadcast', userId, 'system', JSON.stringify({ centerId, shiftId, message, type })]);
        res.json({ success: true, message: 'Broadcast sent' });
    }
    catch (error) {
        console.error('Broadcast error:', error);
        res.status(500).json({ success: false, error: 'Failed to send broadcast' });
    }
});
/**
 * Control exam (start/pause/resume/end) for a center/shift
 * POST /api/invigilator/control
 */
router.post('/control', async (req, res) => {
    try {
        const { centerId, shiftId, action } = req.body; // start, pause, resume, end
        const userId = req.user.userId;
        const userRole = req.user.role;
        if (!centerId || !action) {
            return res.status(400).json({ success: false, error: 'centerId and action are required' });
        }
        if (userRole !== 'admin') {
            const accessCheck = await (0, dbPostgres_1.query)(`SELECT 1 FROM invigilator_assignments WHERE user_id = $1 AND exam_center_id = $2 AND (exam_shift_id = $3 OR $3 IS NULL)`, [userId, centerId, shiftId || null]);
            if (accessCheck.length === 0) {
                return res.status(403).json({ success: false, error: 'Not authorized' });
            }
        }
        const validActions = ['start', 'pause', 'resume', 'end'];
        if (!validActions.includes(action)) {
            return res.status(400).json({ success: false, error: 'Invalid action' });
        }
        // Emit to all students in the center/shift
        const io = (0, socket_1.getIO)();
        const room = shiftId ? `proctor:center:${centerId}:shift:${shiftId}` : `proctor:center:${centerId}`;
        io.to(room).emit('exam_control', { action, timestamp: new Date().toISOString() });
        // Update shift status if needed
        if (shiftId) {
            if (action === 'start') {
                await (0, dbPostgres_1.query)(`UPDATE exam_shifts SET status = 'in_progress' WHERE id = $1`, [shiftId]);
            }
            else if (action === 'end') {
                await (0, dbPostgres_1.query)(`UPDATE exam_shifts SET status = 'completed' WHERE id = $1`, [shiftId]);
            }
        }
        // Log - proctor_audit_logs uses attempt_id
        await (0, dbPostgres_1.query)(`
      INSERT INTO proctor_audit_logs (attempt_id, user_id, exam_id, event_type, severity, message, metadata, violation_count_at_event, time_elapsed_seconds)
      VALUES ($1, $2, $3, 'exam_control', 'info', 'Exam control action', $4, 0, 0)
    `, ['exam_control', userId, 'system', JSON.stringify({ centerId, shiftId, action })]);
        res.json({ success: true, message: `Exam ${action} signal sent` });
    }
    catch (error) {
        console.error('Exam control error:', error);
        res.status(500).json({ success: false, error: 'Failed to control exam' });
    }
});
exports.default = router;
