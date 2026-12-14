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
  const courses = await pool.query("SELECT id, title, type FROM courses WHERE type = 'exam' OR title ILIKE '%btech%' OR title ILIKE '%entrance%' LIMIT 10");
  console.log('Exams in DB:', JSON.stringify(courses.rows, null, 2));

  const users = await pool.query("SELECT id, email, role FROM users WHERE role IN ('admin','student') LIMIT 5");
  console.log('Users:', JSON.stringify(users.rows, null, 2));

  await pool.end();
})().catch(e => { console.error('ERR:', e.message); process.exit(1); });