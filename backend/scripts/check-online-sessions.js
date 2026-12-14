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
  const cols = await pool.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'online_exam_sessions' ORDER BY ordinal_position");
  console.log('online_exam_sessions columns count:', cols.rows.length);
  cols.rows.forEach((c, i) => console.log(`${i+1}. ${c.column_name}`));

  await pool.end();
})().catch(e => { console.error('ERR:', e.message); process.exit(1); });