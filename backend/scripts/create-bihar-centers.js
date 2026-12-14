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

// Bihar Test Centers Configuration
const BIHAR_CENTERS = [
  { code: 'PATNA01', name: 'Patna College Center', city: 'Patna', state: 'Bihar', pincode: '800001', capacity: 500, latitude: 25.6074, longitude: 85.1358 },
  { code: 'PATNA02', name: 'J.M. College Patna', city: 'Patna', state: 'Bihar', pincode: '800004', capacity: 400, latitude: 25.5961, longitude: 85.1292 },
  { code: 'BGEL01', name: 'Bhagalpur College', city: 'Bhagalpur', state: 'Bihar', pincode: '835101', capacity: 300, latitude: 25.3515, longitude: 86.3486 },
  { code: 'GAUA01', name: 'Gaya College', city: 'Gaya', state: 'Bihar', pincode: '852101', capacity: 350, latitude: 24.3894, longitude: 88.3523 },
  { code: 'MUZF01', name: 'Muzaffarpur College', city: 'Muzaffarpur', state: 'Bihar', pincode: '842001', capacity: 250, latitude: 26.1269, longitude: 85.3647 },
  { code: 'RCHG01', name: 'Rajgir College', city: 'Rajgir', state: 'Bihar', pincode: '845401', capacity: 200, latitude: 25.3671, longitude: 85.2189 },
  { code: 'BUXA01', name: 'Buxar College', city: 'Buxar', state: 'Bihar', pincode: '845434', capacity: 150, latitude: 25.5500, longitude: 85.3167 },
  { code: 'SAHI01', name: 'Saharsa College', city: 'Saharsa', state: 'Bihar', pincode: '852141', capacity: 200, latitude: 25.9333, longitude: 86.1500 },
  { code: 'KHEJ01', name: 'Keshodpur College', city: 'Keshodpur', state: 'Bihar', pincode: '845431', capacity: 150, latitude: 25.2500, longitude: 85.3000 },
  { code: 'DHAN01', name: 'Dhanbad Campus', city: 'Dhanbad', state: 'Bihar', pincode: '826001', capacity: 450, latitude: 23.7212, longitude: 86.3983 },
  { code: 'BARA01', name: 'Barauni College', city: 'Barauni', state: 'Bihar', pincode: '851101', capacity: 200, latitude: 26.3667, longitude: 86.2833 },
  { code: 'JAUH01', name: 'Jauhansa College', city: 'Jauhansa', state: 'Bihar', pincode: '852211', capacity: 150, latitude: 26.4667, longitude: 85.4000 },
];

async function createBiharCenters() {
  console.log('=== CREATING BIHAR TEST CENTERS ===\n');

  // Create exam if not exists (using BTECH exam ID)
  const examId = '36c40896-ac79-4d18-aff7-35e29d620a0e';

  // Check if exam exists
  const examCheck = await pool.query('SELECT id FROM courses WHERE id = $1', [examId]);
  if (!examCheck.rows.length) {
    console.log('Creating B.Tech exam...');
    await pool.query(`
      INSERT INTO courses (id, title, description, duration_minutes, created_at, updated_at)
      VALUES ($1, 'B.Tech Entrance Exam 2025', 'Admission Test for B.Tech Programs', 180, NOW(), NOW())
    `, [examId]);
  }

  console.log('Exam ID:', examId);

  // Create centers
  for (const center of BIHAR_CENTERS) {
    try {
      await pool.query(`
        INSERT INTO exam_centers (
          id, exam_id, code, name, city, state, pincode, latitude, longitude,
          total_capacity, allocated_capacity, is_active, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 0, true, NOW(), NOW())
        ON CONFLICT (id) DO UPDATE SET
          total_capacity = EXCLUDED.total_capacity,
          is_active = EXCLUDED.is_active,
          updated_at = NOW()
      `, [
        uuidv4(), examId, center.code, center.name, center.city, center.state,
        center.pincode, center.latitude, center.longitude, center.capacity
      ]);
      console.log(`✓ Created/Updated: ${center.code} - ${center.name} (${center.city})`);
    } catch (e) {
      console.error(`✗ Failed: ${center.code} - ${e.message}`);
    }
  }

  // Create shifts for each center
  const shifts = [
    { name: 'Morning', startTime: '09:00:00', endTime: '12:00:00', reportingTime: '08:30:00', gateClosingTime: '08:55:00' },
    { name: 'Afternoon', startTime: '14:00:00', endTime: '17:00:00', reportingTime: '13:30:00', gateClosingTime: '13:55:00' }
  ];

  // Use exam_date 2025-12-20 for shifts
  const examDate = '2025-12-20';

  const centers = await pool.query('SELECT id, code FROM exam_centers WHERE exam_id = $1 AND is_active = true', [examId]);

  for (const center of centers.rows) {
    for (const shift of shifts) {
      try {
        await pool.query(`
          INSERT INTO exam_shifts (
            id, exam_id, exam_center_id, shift_name, shift_date,
            start_time, end_time, reporting_time, gate_closing_time,
            capacity, allocated_count, is_active, created_at, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 0, true, NOW(), NOW())
          ON CONFLICT (id) DO UPDATE SET
            capacity = EXCLUDED.capacity,
            is_active = EXCLUDED.is_active,
            updated_at = NOW()
        `, [
          uuidv4(), examId, center.id, shift.name, examDate,
          shift.startTime, shift.endTime, shift.reportingTime, shift.gateClosingTime,
          Math.floor(center.code.includes('01') ? 300 : 250) // Dynamic capacity
        ]);
        console.log(`  ✓ Shift: ${center.code} - ${shift.name}`);
      } catch (e) {
        console.error(`  ✗ Failed shift: ${center.code} - ${shift.name}: ${e.message}`);
      }
    }
  }

  console.log('\n=== BIHAR CENTERS CREATED SUCCESSFULLY ===');

  // Print summary
  const summary = await pool.query('SELECT code, name, city, total_capacity FROM exam_centers WHERE exam_id = $1', [examId]);
  console.log('\nBihar Test Centers:');
  summary.rows.forEach(c => console.log(`  ${c.code} - ${c.name} (${c.city}) - Cap: ${c.total_capacity}`));

  await pool.end();
}

createBiharCenters().catch(e => { console.error('Error:', e); process.exit(1); });