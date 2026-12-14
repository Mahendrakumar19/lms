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
  const u = await pool.query("SELECT email, password_hash FROM users WHERE email='student@twelveedu.com'");
  console.log('Student password hash:', u.rows[0]?.password_hash);
  await pool.end();
})().catch(e => { console.error('ERR:', e.message); process.exit(1); });