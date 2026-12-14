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
  const examId = '36c40896-ac79-4d18-aff7-35e29d620a0e';

  const round = await pool.query('SELECT id FROM counseling_rounds WHERE exam_id = $1', [examId]);
  console.log('Counseling round:', round.rows[0]?.id);

  const seatMatrix = await pool.query('SELECT * FROM seat_matrix WHERE counseling_round_id = $1', [round.rows[0].id]);
  console.log('Seat matrix rows:', seatMatrix.rows.length);

  seatMatrix.rows.slice(0, 3).forEach(r => {
    console.log('  Program:', r.program_id, 'General:', r.general_seats, 'EWS:', r.ews_seats, 'OBC:', r.obc_ncl_seats, 'SC:', r.sc_seats, 'ST:', r.st_seats, 'Filled:', r.seats_filled, 'Vacant:', r.seats_vacant);
  });

  const centers = await pool.query('SELECT * FROM exam_centers WHERE exam_id = $1', [examId]);
  console.log('Centers:', centers.rows.length);

  const shifts = await pool.query('SELECT * FROM exam_shifts WHERE exam_id = $1', [examId]);
  console.log('Shifts:', shifts.rows.length);

  await pool.end();
})().catch(e => { console.error('ERR:', e.message); process.exit(1); });