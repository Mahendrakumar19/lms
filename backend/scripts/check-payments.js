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
  const cols = await pool.query("SELECT column_name, is_nullable, column_default FROM information_schema.columns WHERE table_name = 'payments' ORDER BY ordinal_position");
  console.log('Payments columns:');
  cols.rows.forEach(c => console.log(' - ' + c.column_name + ': nullable=' + c.is_nullable + ', default=' + c.column_default));
  await pool.end();
})().catch(e => { console.error('ERR:', e.message); process.exit(1); });