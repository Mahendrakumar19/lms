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
  const constraints = await pool.query(`
    SELECT conname, pg_get_constraintdef(oid) as def
    FROM pg_constraint
    WHERE conrelid = 'admission_forms'::regclass AND contype = 'c'
  `);
  console.log('Check constraints on admission_forms:');
  constraints.rows.forEach(c => console.log(' - ' + c.conname + ': ' + c.def));
  await pool.end();
})().catch(e => { console.error('ERR:', e.message); process.exit(1); });