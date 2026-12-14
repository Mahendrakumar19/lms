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
  const forms = await pool.query("SELECT form_number, exam_id FROM admission_forms");
  console.log('All forms:', forms.rows);

  const slug1 = await pool.query("SELECT slug FROM courses WHERE id = '81c371ad-2716-4c1b-a552-6be43c6ff4e8'");
  console.log('Exam 1 slug:', slug1.rows[0]?.slug);

  const slug2 = await pool.query("SELECT slug FROM courses WHERE id = 'd54fd99f-a414-49ba-a667-70e964047adf'");
  console.log('Exam 2 slug:', slug2.rows[0]?.slug);

  await pool.end();
})().catch(e => { console.error('ERR:', e.message); process.exit(1); });