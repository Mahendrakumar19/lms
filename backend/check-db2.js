const { pool } = require('./dist/dbPostgres');

async function check() {
  const examSessions = await pool.query('SELECT * FROM online_exam_sessions');
  console.log('Online exam sessions:', examSessions.rows.length);
  examSessions.rows.forEach(s => console.log(' -', s.id, s.student_id, s.exam_id, s.status, s.started_at, s.ended_at));

  const proctorLogs = await pool.query('SELECT * FROM proctor_audit_logs ORDER BY created_at DESC LIMIT 20');
  console.log('Proctor audit logs:', proctorLogs.rows.length);
  proctorLogs.rows.forEach(l => console.log(' -', l.id, l.event_type, l.severity, l.message, l.created_at));

  const shifts = await pool.query('SELECT * FROM exam_shifts');
  console.log('Exam shifts:', shifts.rows.length);
  shifts.rows.forEach(s => console.log(' -', s.id, s.name, s.start_time, s.end_time));

  const centers = await pool.query('SELECT * FROM exam_centers');
  console.log('Exam centers:', centers.rows.length);
  centers.rows.forEach(c => console.log(' -', c.id, c.name, c.district, c.city));

  const exams = await pool.query('SELECT * FROM exams');
  console.log('Exams:', exams.rows.length);
  exams.rows.forEach(e => console.log(' -', e.id, e.title, e.course_id, e.is_active));

  const quizzes = await pool.query('SELECT * FROM quizzes');
  console.log('Quizzes:', quizzes.rows.length);
  quizzes.rows.forEach(q => console.log(' -', q.id, q.title, q.course_id, q.is_published, q.duration_minutes));

  await pool.end();
}

check().catch(console.error);