const { Client } = require('pg');
const client = new Client({ connectionString: 'postgresql://postgres@127.0.0.1:5432/twelve_edu' });

async function run() {
  try {
    await client.connect();
    console.log('Connected to PostgreSQL.');
    const res = await client.query("SELECT table_name, table_type FROM information_schema.tables WHERE table_schema='public' ORDER BY table_name;");
    console.log('Existing tables:');
    res.rows.forEach(r => console.log(` - ${r.table_name} (${r.table_type})`));
  } catch (err) {
    console.error('DB Error:', err.message);
  } finally {
    await client.end();
  }
}

run();
