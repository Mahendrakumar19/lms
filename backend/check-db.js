const { pool } = require('./dist/dbPostgres');

async function check() {
  const tables = await pool.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name`);
  console.log('Tables:', tables.rows.map(r => r.table_name).join(', '));

  const courses = await pool.query('SELECT * FROM courses');
  console.log('Courses:', courses.rows.length);

  const quizzes = await pool.query('SELECT * FROM quizzes');
  console.log('Quizzes:', quizzes.rows.length);

  const questions = await pool.query('SELECT * FROM questions');
  console.log('Questions:', questions.rows.length);

  const users = await pool.query('SELECT id, email, role, full_name FROM users');
  console.log('Users:', users.rows.length);
  users.rows.forEach(u => console.log(' -', u.email, u.role, u.full_name));

  const enrollments = await pool.query('SELECT * FROM enrollments');
  console.log('Enrollments:', enrollments.rows.length);

  const examSessions = await pool.query('SELECT * FROM online_exam_sessions');
  console.log('Online exam sessions:', examSessions.rows.length);

  const proctorLogs = await pool.query('SELECT * FROM proctor_audit_logs');
  console.log('Proctor audit logs:', proctorLogs.rows.length);

  const centers = await pool.query('SELECT * FROM exam_centers');
  console.log('Exam centers:', centers.rows.length);

  const shifts = await pool.query('SELECT * FROM exam_center_shifts');
  console.log('Exam center shifts:', shifts.rows.length);

  const admissions = await pool.query('SELECT * FROM admissions');
  console.log('Admissions:', admissions.rows.length);

  await pool.end();
}

check().catch(console.error);