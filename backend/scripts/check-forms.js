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
  const forms = await pool.query('SELECT form_number, email, status FROM admission_forms WHERE exam_id = $1', ['81c371ad-2716-4c1b-a552-6be43c6ff4e8']);
  console.log('Existing forms:', forms.rows);
  await pool.end();
})().catch(e => { console.error('ERR:', e.message); process.exit(1); });