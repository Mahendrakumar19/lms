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
  const cols = await pool.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'exam_centers' ORDER BY ordinal_position");
  console.log('exam_centers columns:', cols.rows.map(r => r.column_name).join(', '));

  const center = await pool.query("SELECT * FROM exam_centers WHERE id = $1", ['be76b2af-04c4-43bd-b05c-73e51f6af6f5']);
  console.log('Center:', center.rows[0]);

  await pool.end();
})().catch(e => { console.error('ERR:', e.message); process.exit(1); });