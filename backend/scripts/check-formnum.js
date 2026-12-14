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
  const slug = await pool.query("SELECT slug FROM courses WHERE id = $1", ['81c371ad-2716-4c1b-a552-6be43c6ff4e8']);
  console.log('Exam slug:', slug.rows[0]?.slug);

  const count = await pool.query("SELECT COUNT(*) + 1 as seq FROM admission_forms WHERE exam_id = $1", ['81c371ad-2716-4c1b-a552-6be43c6ff4e8']);
  console.log('Next seq:', count.rows[0]?.seq);

  await pool.end();
})().catch(e => { console.error('ERR:', e.message); process.exit(1); });