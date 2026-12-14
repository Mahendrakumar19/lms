const { pool } = require('./dist/dbPostgres');

async function testExamFlow() {
  console.log('=== Testing Complete Exam Flow ===\n');

  // 1. Check existing students with admit cards
  const students = await pool.query(`
    SELECT u.id, u.email, u.full_name, u.mobile, a.id as admit_card_id, a.roll_number, a.exam_center_id, a.exam_shift_id, a.is_downloaded, a.form_id
    FROM users u
    JOIN admit_cards a ON a.form_id = (SELECT id FROM admission_forms WHERE user_id = u.id ORDER BY created_at DESC LIMIT 1)
    WHERE u.role = 'student'
    ORDER BY u.created_at DESC
    LIMIT 10
  `);
  console.log('Students with admit cards:', students.rows.length);
  students.rows.forEach(s => console.log(' -', s.email, s.full_name, 'Admit Card:', s.admit_card_id, 'Roll:', s.roll_number, 'Downloaded:', s.is_downloaded));

  // 2. Check exam shifts
  const shifts = await pool.query(`
    SELECT es.id, es.shift_name as name, es.exam_center_id, es.shift_date, es.start_time, es.end_time, ec.name as center_name
    FROM exam_shifts es
    JOIN exam_centers ec ON ec.id = es.exam_center_id
    ORDER BY es.shift_date, es.start_time
    LIMIT 5
  `);
  console.log('\nExam shifts (first 5):', shifts.rows.length);
  shifts.rows.forEach(s => console.log(' -', s.id, s.name, s.center_name, s.shift_date, s.start_time, s.end_time));

  // 3. Check online_exam_sessions
  const sessions = await pool.query(`
    SELECT oes.id, oes.session_token, oes.status, oes.exam_shift_id, oes.admit_card_id,
           u.email, u.full_name
    FROM online_exam_sessions oes
    JOIN admit_cards ac ON ac.id = oes.admit_card_id
    JOIN admission_forms af ON af.id = ac.form_id
    JOIN users u ON u.id = af.user_id
    ORDER BY oes.created_at DESC
    LIMIT 10
  `);
  console.log('\nOnline exam sessions:', sessions.rows.length);
  sessions.rows.forEach(s => console.log(' -', s.id, s.session_token, s.status, s.email, s.full_name));

  // 4. Create a test session for a student if needed
  if (students.rows.length > 0) {
    const student = students.rows[0];
    console.log('\n=== Using student:', student.email, student.full_name, '===');

    // Check if they have an active session
    const existingSession = await pool.query(`
      SELECT * FROM online_exam_sessions
      WHERE admit_card_id = $1 AND status IN ('NOT_STARTED', 'LOGGED_IN', 'ACTIVE')
      ORDER BY created_at DESC LIMIT 1
    `, [student.admit_card_id]);

    if (existingSession.rows.length > 0) {
      const sess = existingSession.rows[0];
      console.log('Existing session:', sess.id, sess.session_token, sess.status);
      console.log('Token for exam:', sess.session_token);
    } else {
      // Create a new session
      const { v4: uuidv4 } = require('uuid');
      const sessionToken = uuidv4().replace(/-/g, '').substring(0, 32);
      const accessCode = Math.floor(100000 + Math.random() * 900000).toString();
      const now = new Date().toISOString();
      const id = uuidv4();

      await pool.query(`
        INSERT INTO online_exam_sessions (
          id, admit_card_id, exam_shift_id, session_token, access_code,
          user_agent, ip_address, timezone, proctoring_enabled,
          camera_access_granted, status, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
      `, [id, student.admit_card_id, student.exam_shift_id, sessionToken, accessCode,
         'Test Browser', '127.0.0.1', 'Asia/Kolkata', true,
         true, 'LOGGED_IN', now, now]);

      console.log('Created new session:', id, sessionToken, 'Status: LOGGED_IN');
      console.log('Token for exam:', sessionToken);
    }
  }

  // 5. Check invigilator centers and shifts
  const invigilatorCenters = await pool.query(`
    SELECT ia.id, ia.user_id as invigilator_id, ia.exam_center_id, ia.exam_shift_id,
           u.email as invigilator_email, u.full_name as invigilator_name,
           ec.name as center_name, es.shift_name as shift_name, es.shift_date, es.start_time, es.end_time
    FROM invigilator_assignments ia
    JOIN users u ON u.id = ia.user_id
    JOIN exam_centers ec ON ec.id = ia.exam_center_id
    JOIN exam_shifts es ON es.id = ia.exam_shift_id
    ORDER BY ia.id
  `);
  console.log('\nInvigilator assignments:', invigilatorCenters.rows.length);
  invigilatorCenters.rows.forEach(a => console.log(' -', a.invigilator_email, '->', a.center_name, a.shift_name, a.shift_date, a.start_time));

  // 6. Check if any students are in those centers/shifts
  if (invigilatorCenters.rows.length > 0) {
    for (const assignment of invigilatorCenters.rows) {
      const studentsInShift = await pool.query(`
        SELECT oes.id, oes.session_token, oes.status, u.email, u.full_name, ac.roll_number
        FROM online_exam_sessions oes
        JOIN admit_cards ac ON ac.id = oes.admit_card_id
        JOIN admission_forms af ON af.id = ac.form_id
        JOIN users u ON u.id = af.user_id
        WHERE oes.exam_shift_id = $1 AND oes.status IN ('LOGGED_IN', 'ACTIVE')
      `, [assignment.exam_shift_id]);

      console.log('\nStudents in shift', assignment.shift_name, 'at', assignment.center_name, ':', studentsInShift.rows.length);
      studentsInShift.rows.forEach(s => console.log(' -', s.email, s.full_name, 'Roll:', s.roll_number, 'Status:', s.status, 'Token:', s.session_token));
    }
  }

  await pool.end();
}

testExamFlow().catch(console.error);