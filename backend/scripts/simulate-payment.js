require('dotenv').config();
const { v4: uuidv4 } = require('uuid');
const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME || 'twelve_edu',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD,
});

(async () => {
  // Get the form
  const formResult = await pool.query('SELECT * FROM admission_forms WHERE form_number = $1', ['BTECH000001']);
  const form = formResult.rows[0];
  console.log('Form:', form.form_number, 'Status:', form.status, 'User ID:', form.user_id);

  // Create a payment record
  const paymentId = uuidv4();
  await pool.query(`
    INSERT INTO payments (id, user_id, course_id, amount, fee, tax, status, method, email, contact, currency)
    VALUES ($1, $2, $3, $4, $5, 0, 'PAID', 'test', $6, $7, 'INR')
  `, [paymentId, form.user_id, form.exam_id, 1500, 1500, form.email, form.mobile]);

  // Update the form
  await pool.query(`
    UPDATE admission_forms
    SET payment_status = 'PAID', status = 'CONFIRMED', application_fee = 1500, payment_id = $1, updated_at = NOW()
    WHERE id = $2
  `, [paymentId, form.id]);

  console.log('Payment created:', paymentId);
  console.log('Form updated to CONFIRMED');

  await pool.end();
})().catch(e => { console.error('ERR:', e.message); process.exit(1); });