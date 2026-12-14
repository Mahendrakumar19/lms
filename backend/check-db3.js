const { pool } = require('./dist/dbPostgres');

async function check() {
  const quizzes = await pool.query('SELECT * FROM quizzes');
  console.log('Quizzes:', quizzes.rows.length);
  quizzes.rows.forEach(q => console.log(' -', q.id, q.title, q.course_id, q.is_published, q.duration_minutes));

  const questions = await pool.query('SELECT * FROM questions LIMIT 20');
  console.log('Questions:', questions.rows.length);
  questions.rows.forEach(q => console.log(' -', q.id, q.quiz_id, q.question_text?.substring(0, 50), q.type, q.marks, q.correct_answer));

  const examQuestionPapers = await pool.query('SELECT * FROM exam_question_papers');
  console.log('Exam question papers:', examQuestionPapers.rows.length);
  examQuestionPapers.rows.forEach(e => console.log(' -', e.id, e.exam_id, e.course_id, e.encrypted, e.status, e.decryptable_after));

  const examResults = await pool.query('SELECT * FROM exam_results');
  console.log('Exam results:', examResults.rows.length);
  examResults.rows.forEach(r => console.log(' -', r.id, r.student_id, r.exam_id, r.score, r.percentage, r.status));

  const examSessions = await pool.query('SELECT * FROM exam_sessions');
  console.log('Exam sessions:', examSessions.rows.length);
  examSessions.rows.forEach(s => console.log(' -', s.id, s.exam_id, s.shift_id, s.center_id, s.status));

  const systemSettings = await pool.query('SELECT * FROM system_settings');
  console.log('System settings:', systemSettings.rows.length);
  systemSettings.rows.forEach(s => console.log(' -', s.key, s.value, s.category));

  await pool.end();
}

check().catch(console.error);