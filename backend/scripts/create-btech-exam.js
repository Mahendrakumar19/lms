require('dotenv').config();
const { Pool } = require('pg');
const { v4: uuidv4 } = require('uuid');
const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME || 'twelve_edu',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD,
});

(async () => {
  const adminId = '37a5fe6a-fc27-4f72-b6f5-65e2f0fc35c3';
  const examId = uuidv4();
  const slug = 'btech-entrance-2025-' + Date.now();

  await pool.query(`
    INSERT INTO courses (id, title, type, description, slug, fee, is_published, created_at, updated_at)
    VALUES ($1, $2, $3, $4, $5, $6, true, NOW(), NOW())
  `, [examId, 'B.Tech Entrance Exam 2025', 'test_series', 'National level B.Tech entrance examination for admission to engineering programs', slug, 1500]);

  console.log('Created exam:', examId);

  // Create exam centers
  const centers = [
    { code: 'DEL001', name: 'Delhi Center 1', city: 'New Delhi', state: 'Delhi', pincode: '110001', total_capacity: 500, computer_count: 500 },
    { code: 'DEL002', name: 'Delhi Center 2', city: 'New Delhi', state: 'Delhi', pincode: '110002', total_capacity: 500, computer_count: 500 },
    { code: 'MUM001', name: 'Mumbai Center 1', city: 'Mumbai', state: 'Maharashtra', pincode: '400001', total_capacity: 600, computer_count: 600 },
    { code: 'BLR001', name: 'Bangalore Center 1', city: 'Bangalore', state: 'Karnataka', pincode: '560001', total_capacity: 400, computer_count: 400 },
    { code: 'CHN001', name: 'Chennai Center 1', city: 'Chennai', state: 'Tamil Nadu', pincode: '600001', total_capacity: 300, computer_count: 300 },
    { code: 'KOL001', name: 'Kolkata Center 1', city: 'Kolkata', state: 'West Bengal', pincode: '700001', total_capacity: 300, computer_count: 300 },
    { code: 'HYD001', name: 'Hyderabad Center 1', city: 'Hyderabad', state: 'Telangana', pincode: '500001', total_capacity: 400, computer_count: 400 },
    { code: 'PUN001', name: 'Pune Center 1', city: 'Pune', state: 'Maharashtra', pincode: '411001', total_capacity: 300, computer_count: 300 },
  ];

  const centerIds = [];
  for (const c of centers) {
    const result = await pool.query(`
      INSERT INTO exam_centers (id, exam_id, code, name, city, state, pincode, total_capacity, computer_count, type, is_active)
      VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, 'online', true)
      RETURNING id
    `, [examId, c.code, c.name, c.city, c.state, c.pincode, c.total_capacity, c.computer_count]);
    centerIds.push(result.rows[0].id);
  }
  console.log('Created', centers.length, 'exam centers');

  // Create exam shifts (per center, per date)
  const examDate = new Date();
  examDate.setDate(examDate.getDate() + 15); // 15 days from now
  const shiftDate = examDate.toISOString().split('T')[0];

  const shifts = [
    { shift_name: 'Morning Shift', start_time: '09:00', end_time: '12:00', reporting_time: '08:00', gate_closing_time: '08:30', capacity: 10000 },
    { shift_name: 'Afternoon Shift', start_time: '14:00', end_time: '17:00', reporting_time: '13:00', gate_closing_time: '13:30', capacity: 10000 },
  ];

  const shiftIds = [];
  for (const centerId of centerIds) {
    for (const s of shifts) {
      const result = await pool.query(`
        INSERT INTO exam_shifts (id, exam_id, exam_center_id, shift_date, shift_name, start_time, end_time, reporting_time, gate_closing_time, capacity, is_active)
        VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, true)
        RETURNING id
      `, [examId, centerId, shiftDate, s.shift_name, s.start_time, s.end_time, s.reporting_time, s.gate_closing_time, s.capacity]);
      shiftIds.push(result.rows[0].id);
    }
  }
  console.log('Created', shiftIds.length, 'exam shifts');

  // Use existing institutes (Bihar BPPIA connected colleges)
  const instituteCodes = ['MIT', 'BCE', 'GCE', 'DCE', 'LNJPIT', 'BCEG', 'SIT', 'MITM', 'BEC', 'NCE'];

  const instituteIds = [];
  for (const code of instituteCodes) {
    const result = await pool.query(`SELECT id, code, city FROM institutes WHERE code = $1`, [code]);
    if (result.rows.length > 0) {
      instituteIds.push({ id: result.rows[0].id, code: result.rows[0].code, city: result.rows[0].city });
    }
  }
  console.log('Found', instituteIds.length, 'existing institutes');

  // Create programs
  const programs = [
    { institute_code: 'MIT', name: 'Computer Science & Engineering', code: 'CSE', duration: 4, total_seats: 60 },
    { institute_code: 'MIT', name: 'Electronics & Communication Engineering', code: 'ECE', duration: 4, total_seats: 60 },
    { institute_code: 'MIT', name: 'Mechanical Engineering', code: 'ME', duration: 4, total_seats: 60 },
    { institute_code: 'MIT', name: 'Civil Engineering', code: 'CE', duration: 4, total_seats: 60 },
    { institute_code: 'BCE', name: 'Computer Science & Engineering', code: 'CSE', duration: 4, total_seats: 60 },
    { institute_code: 'BCE', name: 'Electronics & Communication Engineering', code: 'ECE', duration: 4, total_seats: 60 },
    { institute_code: 'BCE', name: 'Electrical Engineering', code: 'EE', duration: 4, total_seats: 60 },
    { institute_code: 'BCE', name: 'Mechanical Engineering', code: 'ME', duration: 4, total_seats: 60 },
    { institute_code: 'GCE', name: 'Computer Science & Engineering', code: 'CSE', duration: 4, total_seats: 60 },
    { institute_code: 'GCE', name: 'Electronics & Communication Engineering', code: 'ECE', duration: 4, total_seats: 60 },
    { institute_code: 'GCE', name: 'Mechanical Engineering', code: 'ME', duration: 4, total_seats: 60 },
    { institute_code: 'GCE', name: 'Civil Engineering', code: 'CE', duration: 4, total_seats: 60 },
    { institute_code: 'DCE', name: 'Computer Science & Engineering', code: 'CSE', duration: 4, total_seats: 60 },
    { institute_code: 'DCE', name: 'Electronics & Communication Engineering', code: 'ECE', duration: 4, total_seats: 60 },
    { institute_code: 'DCE', name: 'Mechanical Engineering', code: 'ME', duration: 4, total_seats: 60 },
    { institute_code: 'DCE', name: 'Civil Engineering', code: 'CE', duration: 4, total_seats: 60 },
    { institute_code: 'LNJPIT', name: 'Computer Science & Engineering', code: 'CSE', duration: 4, total_seats: 60 },
    { institute_code: 'LNJPIT', name: 'Electronics & Communication Engineering', code: 'ECE', duration: 4, total_seats: 60 },
    { institute_code: 'LNJPIT', name: 'Mechanical Engineering', code: 'ME', duration: 4, total_seats: 60 },
    { institute_code: 'BCEG', name: 'Computer Science & Engineering', code: 'CSE', duration: 4, total_seats: 60 },
    { institute_code: 'BCEG', name: 'Electronics & Communication Engineering', code: 'ECE', duration: 4, total_seats: 60 },
    { institute_code: 'BCEG', name: 'Mechanical Engineering', code: 'ME', duration: 4, total_seats: 60 },
    { institute_code: 'BCEG', name: 'Civil Engineering', code: 'CE', duration: 4, total_seats: 60 },
    { institute_code: 'SIT', name: 'Computer Science & Engineering', code: 'CSE', duration: 4, total_seats: 60 },
    { institute_code: 'SIT', name: 'Electronics & Communication Engineering', code: 'ECE', duration: 4, total_seats: 60 },
    { institute_code: 'SIT', name: 'Mechanical Engineering', code: 'ME', duration: 4, total_seats: 60 },
    { institute_code: 'MITM', name: 'Computer Science & Engineering', code: 'CSE', duration: 4, total_seats: 60 },
    { institute_code: 'MITM', name: 'Electronics & Communication Engineering', code: 'ECE', duration: 4, total_seats: 60 },
    { institute_code: 'MITM', name: 'Mechanical Engineering', code: 'ME', duration: 4, total_seats: 60 },
    { institute_code: 'BEC', name: 'Computer Science & Engineering', code: 'CSE', duration: 4, total_seats: 60 },
    { institute_code: 'BEC', name: 'Electronics & Communication Engineering', code: 'ECE', duration: 4, total_seats: 60 },
    { institute_code: 'BEC', name: 'Mechanical Engineering', code: 'ME', duration: 4, total_seats: 60 },
    { institute_code: 'NCE', name: 'Computer Science & Engineering', code: 'CSE', duration: 4, total_seats: 60 },
    { institute_code: 'NCE', name: 'Electronics & Communication Engineering', code: 'ECE', duration: 4, total_seats: 60 },
    { institute_code: 'NCE', name: 'Mechanical Engineering', code: 'ME', duration: 4, total_seats: 60 },
    { institute_code: 'NCE', name: 'Civil Engineering', code: 'CE', duration: 4, total_seats: 60 },
  ];

  // Create counseling round first
  const roundId = uuidv4();
  await pool.query(`
    INSERT INTO counseling_rounds (id, exam_id, round_number, round_name, round_type, registration_start, registration_end, choice_filling_start, choice_filling_end, seat_allotment_date, result_publication_date, reporting_start, reporting_end, is_active)
    VALUES ($1, $2, 1, 'Round 1', 'regular', NOW() + INTERVAL '1 day', NOW() + INTERVAL '10 days', NOW() + INTERVAL '11 days', NOW() + INTERVAL '15 days', NOW() + INTERVAL '18 days', NOW() + INTERVAL '20 days', NOW() + INTERVAL '22 days', NOW() + INTERVAL '30 days', true)
  `, [roundId, examId]);
  console.log('Created counseling round:', roundId);

  // Use existing programs
  const programIds = [];
  for (const inst of instituteIds) {
    const result = await pool.query(`SELECT id, code, total_seats FROM programs WHERE institute_id = $1 AND is_active = true`, [inst.id]);
    result.rows.forEach(p => {
      programIds.push({ id: p.id, code: p.code, institute_id: inst.id, total_seats: p.total_seats });
    });
  }
  console.log('Found', programIds.length, 'existing programs');

  // Create seat matrix for counseling round
  for (const prog of programIds) {
    // Distribution: 50% General, 10% EWS, 27% OBC-NCL, 15% SC, 7.5% ST, 5% PWD, 5% TFW
    const total = prog.total_seats;
    const general = Math.floor(total * 0.50);
    const ews = Math.floor(total * 0.10);
    const obc = Math.floor(total * 0.27);
    const sc = Math.floor(total * 0.15);
    const st = Math.floor(total * 0.075);
    const pwd = Math.floor(total * 0.05);
    const tfw = Math.floor(total * 0.05);
    const km = 0;
    const os = 0;

    await pool.query(`
      INSERT INTO seat_matrix (id, counseling_round_id, program_id, general_seats, ews_seats, obc_ncl_seats, sc_seats, st_seats, pwd_seats, tfw_seats, km_seats, os_seats, seats_filled)
      VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 0)
    `, [roundId, prog.id, general, ews, obc, sc, st, pwd, tfw, km, os]);
  }
  console.log('Created seat matrix for', programIds.length, 'programs');

  await pool.end();
  console.log('✅ B.Tech Entrance Exam 2025 setup complete!');
  console.log('Exam ID:', examId);
})().catch(e => { console.error('ERR:', e.message); process.exit(1); });