const { Pool } = require('pg');
const pool = new Pool({ host: 'localhost', port: 5432, database: 'twelve_edu', user: 'postgres', password: 'postgres' });

async function check() {
  try {
    const result = await pool.query('SELECT * FROM enrollments WHERE user_id = $1', ['71fabadd-ed64-41e8-b2b9-dc2d80ee296f']);
    console.log('Enrollments:', JSON.stringify(result.rows, null, 2));

    const courses = await pool.query('SELECT * FROM courses WHERE id = $1', ['36c40896-ac79-4d18-aff7-35e29d620a0e']);
    console.log('Course:', JSON.stringify(courses.rows, null, 2));

    const quizzes = await pool.query('SELECT * FROM quizzes WHERE course_id = $1', ['36c40896-ac79-4d18-aff7-35e29d620a0e']);
    console.log('Quizzes:', JSON.stringify(quizzes.rows, null, 2));
  } catch (e) {
    console.error('Error:', e.message);
  } finally {
    await pool.end();
    process.exit(0);
  }
}

check();