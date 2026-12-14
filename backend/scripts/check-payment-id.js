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
  const form = await pool.query("SELECT payment_id FROM admission_forms WHERE id = $1", ['dd017654-899c-4361-9008-a9eef7e98db4']);
  console.log('Form payment_id:', form.rows[0]);

  const payment = await pool.query("SELECT id, razorpay_order_id FROM payments WHERE id = $1", ['55913a02-2f73-4457-8ba5-d1399e32d30a']);
  console.log('Payment:', payment.rows[0]);

  await pool.end();
})().catch(e => { console.error('ERR:', e.message); process.exit(1); });