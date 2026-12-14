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
  await pool.query("DELETE FROM admission_forms WHERE form_number = 'BTECH000001'");
  console.log('Deleted existing form');
  await pool.end();
})().catch(e => { console.error('ERR:', e.message); process.exit(1); });