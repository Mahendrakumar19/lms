const { Pool } = require('pg');
const pool = new Pool({ host: 'localhost', port: 5432, database: 'twelve_edu', user: 'postgres', password: 'postgres' });

async function enroll() {
  try {
    const result = await pool.query(
      'INSERT INTO enrollments (id, user_id, course_id, payment_order_id, amount_paid, status, enrolled_at) VALUES (gen_random_uuid(), $1, $2, NULL, 0, \'ACTIVE\', NOW()) RETURNING *',
      ['71fabadd-ed64-41e8-b2b9-dc2d80ee296f', '36c40896-ac79-4d18-aff7-35e29d620a0e']
    );
    console.log('Enrolled:', JSON.stringify(result.rows, null, 2));
  } catch (e) {
    console.error('Error:', e.message);
  } finally {
    await pool.end();
    process.exit(0);
  }
}

enroll();