const { Client } = require('pg');
const client = new Client({ connectionString: 'postgresql://postgres@127.0.0.1:5432/twelve_edu' });

async function run() {
  try {
    await client.connect();

    console.log('=== Checking primary keys ===\n');

    const tables = ['users', 'courses', 'quizzes', 'questions', 'assignments', 'sections', 'lessons'];

    for (const table of tables) {
      const pkRes = await client.query(`
        SELECT k.column_name
        FROM information_schema.table_constraints tc
        JOIN information_schema.key_column_usage k
          ON tc.constraint_name = k.constraint_name
          AND tc.table_schema = k.table_schema
        WHERE tc.table_name = $1 AND tc.constraint_type = 'PRIMARY KEY'
      `, [table]);
      console.log(`${table}: PK on [${pkRes.rows.map(r => r.column_name).join(', ')}]`);
    }

    console.log('\n=== Checking column types ===');

    for (const table of tables) {
      const colsRes = await client.query(`
        SELECT column_name, data_type, is_nullable, column_default
        FROM information_schema.columns
        WHERE table_name = $1 AND column_name IN ('id')
        ORDER BY ordinal_position
      `, [table]);
      console.log(`\n${table}.id:`);
      colsRes.rows.forEach(r => {
        console.log(`  ${r.column_name}: ${r.data_type} ${r.is_nullable === 'NO' ? 'NOT NULL' : ''} ${r.column_default ? 'DEFAULT ' + r.column_default : ''}`);
      });
    }

  } catch (err) {
    console.error('Error:', err.message);
  } finally {
    await client.end();
  }
}

run();