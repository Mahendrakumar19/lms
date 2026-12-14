require('dotenv').config();
const { v4: uuidv4 } = require('uuid');
const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME || 'twelve_edu',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD,
});

async function resetAndTest() {
  const examId = '36c40896-ac79-4d18-aff7-35e29d620a0e';

  // Delete all existing admit cards to start fresh
  await pool.query('DELETE FROM admit_cards WHERE form_id IN (SELECT id FROM admission_forms WHERE exam_id = $1)', [examId]);
  await pool.query('UPDATE exam_centers SET allocated_capacity = 0 WHERE exam_id = $1', [examId]);
  await pool.query('UPDATE exam_shifts SET allocated_count = 0 WHERE exam_id = $1', [examId]);

  console.log('Reset complete - all forms now need allocation');

  const forms = await pool.query('SELECT COUNT(*) as cnt FROM admission_forms WHERE exam_id = $1 AND status = \'CONFIRMED\'', [examId]);
  console.log('Forms to allocate:', forms.rows[0].cnt);

  await pool.end();
}

resetAndTest().catch(e => console.error(e));