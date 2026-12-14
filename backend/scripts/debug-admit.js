require('dotenv').config();
const { Pool } = require('pg');
const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME || 'twelve_edu',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD,
});

(async () => {
  const centerId = 'be76b2af-04c4-43bd-b05c-73e51f6af6f5';
  const shiftId = 'c3369512-ca16-48da-b3f6-7735599c3454';
  const examId = '81c371ad-2716-4c1b-a552-6be43c6ff4e8';

  // Check center
  const center = await pool.query('SELECT * FROM exam_centers WHERE id = $1', [centerId]);
  console.log('Center:', center.rows[0] ? 'FOUND' : 'NOT FOUND');

  // Check shift
  const shift = await pool.query('SELECT * FROM exam_shifts WHERE id = $1', [shiftId]);
  console.log('Shift:', shift.rows[0] ? 'FOUND' : 'NOT FOUND');

  // Check exam
  const exam = await pool.query('SELECT * FROM courses WHERE id = $1', [examId]);
  console.log('Exam:', exam.rows[0] ? 'FOUND' : 'NOT FOUND');

  // Check capacity
  const cards = await pool.query('SELECT * FROM admit_cards WHERE exam_center_id = $1 AND exam_shift_id = $2', [centerId, shiftId]);
  console.log('Current cards:', cards.rows.length);

  // Check form
  const form = await pool.query("SELECT * FROM admission_forms WHERE id = $1", ['dd017654-899c-4361-9008-a9eef7e98db4']);
  console.log('Form:', form.rows[0] ? 'FOUND' : 'NOT FOUND');

  await pool.end();
})().catch(e => { console.error('ERR:', e.message); process.exit(1); });