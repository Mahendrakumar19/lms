const { Client } = require('pg');
const client = new Client({ connectionString: 'postgresql://postgres@127.0.0.1:5432/twelve_edu' });

async function run() {
  try {
    await client.connect();

    console.log('=== Fixing course_progress table ===\n');

    // Get current columns
    const cols = await client.query("SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'course_progress'");
    console.log('Current columns:');
    cols.rows.forEach(r => console.log(`  ${r.column_name}: ${r.data_type}`));

    // Add missing updated_at column
    await client.query('ALTER TABLE course_progress ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ');
    console.log('\nAdded updated_at column');

    // Check primary key
    const pk = await client.query(`
      SELECT k.column_name
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage k
        ON tc.constraint_name = k.constraint_name
        AND tc.table_schema = k.table_schema
      WHERE tc.table_name = 'course_progress' AND tc.constraint_type = 'PRIMARY KEY'
    `);
    console.log('Primary key:', pk.rows.map(r => r.column_name).join(', '));

    // If composite PK is wrong, we need to drop and recreate
    // For now, let's just verify the table structure
    const cols2 = await client.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'course_progress' ORDER BY ordinal_position");
    console.log('\nFinal columns:', cols2.rows.map(r => r.column_name).join(', '));

    console.log('\n=== Done ===');
  } catch (err) {
    console.error('Error:', err.message);
  } finally {
    await client.end();
  }
}

run();