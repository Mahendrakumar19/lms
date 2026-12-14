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
  console.log('Form:', form.form_number);

  // Get the user
  const userResult = await pool.query('SELECT id FROM users WHERE email = $1', [form.email]);
  const user = userResult.rows[0];
  console.log('User:', user?.id);

  // Update form with user_id
  await pool.query('UPDATE admission_forms SET user_id = $1 WHERE id = $2', [user.id, form.id]);
  console.log('Updated form with user_id');

  // Get a shift for this exam
  const shiftResult = await pool.query('SELECT id, exam_center_id, shift_name, shift_date, start_time, end_time, reporting_time, gate_closing_time FROM exam_shifts WHERE exam_id = $1 AND is_active = true LIMIT 1', [form.exam_id]);
  const shift = shiftResult.rows[0];
  console.log('Shift:', shift.id);

  // Get center info
  const centerResult = await pool.query('SELECT id, code, name, city, state, pincode FROM exam_centers WHERE id = $1', [shift.exam_center_id]);
  const center = centerResult.rows[0];
  console.log('Center:', center.code);

  // Create admit card
  const admitCardId = uuidv4();
  const examCode = 'BTECH';
  const seq = 1;
  const admitCardNumber = `ADM${examCode}${String(seq).padStart(6, '0')}`;
  const rollNumber = `${center.code}${shift.shift_name.charAt(0)}${String(seq).padStart(4, '0')}`;

  await pool.query(`
    INSERT INTO admit_cards (
      id, form_id, admit_card_number, exam_center_id, exam_shift_id, roll_number, seat_number, lab_number, system_number,
      exam_name, exam_date, shift_name, reporting_time, gate_closing_time, exam_start_time, exam_end_time,
      center_name, center_address, center_code,
      candidate_name, candidate_photo_url, candidate_signature_url, father_name, mother_name, category, dob, gender,
      qr_code_data, qr_code_url, barcode_data,
      is_downloaded, downloaded_at, download_count, is_verified, verified_at, verified_by, generated_at, created_at, updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36,$37,$38,$39)
  `, [
    admitCardId, form.id, admitCardNumber, center.id, shift.id, rollNumber,
    '1', 'Lab 1', 'SYS001',
    'B.Tech Entrance Exam 2025', shift.shift_date, shift.shift_name, shift.reporting_time, shift.gate_closing_time,
    shift.start_time, shift.end_time, center.name, `${center.city}, ${center.state} ${center.pincode}`, center.code,
    form.full_name, null, null, 'Father Name', 'Mother Name', form.category, form.dob, form.gender,
    JSON.stringify({ formId: form.id, admitCardId, rollNumber }), null, admitCardNumber,
    false, null, 0, false, null, null, new Date().toISOString(), new Date().toISOString(), new Date().toISOString()
  ]);

  console.log('Admit card created:', admitCardNumber);
  console.log('Roll number:', rollNumber);
  console.log('Admit card ID:', admitCardId);

  await pool.end();
})().catch(e => { console.error('ERR:', e.message); process.exit(1); });