const { Client } = require('pg');
const client = new Client({ connectionString: 'postgresql://postgres@127.0.0.1:5432/twelve_edu' });

async function getColumns(table) {
  const res = await client.query(
    "SELECT column_name, data_type FROM information_schema.columns WHERE table_name = $1 ORDER BY ordinal_position",
    [table]
  );
  return res.rows;
}

async function run() {
  try {
    await client.connect();

    const tables = ['lms_courses', 'lms_sections', 'lms_lessons', 'lms_quizzes', 'lms_questions', 'lms_assignments'];

    for (const table of tables) {
      console.log(`\n=== ${table} ===`);
      const cols = await getColumns(table);
      cols.forEach(c => console.log(`  ${c.column_name} (${c.data_type})`));
    }
  } catch (err) {
    console.error('Error:', err.message);
  } finally {
    await client.end();
  }
}

run();