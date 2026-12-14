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
  const centers = await pool.query('SELECT id FROM exam_centers WHERE exam_id = $1 LIMIT 1', ['36c40896-ac79-4d18-aff7-35e29d620a0e']);
  console.log('Center ID:', centers.rows[0]?.id);
  await pool.end();
})().catch(e => { console.error('ERR:', e.message); process.exit(1); });