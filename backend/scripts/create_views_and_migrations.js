const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

const client = new Client({ connectionString: 'postgresql://postgres@127.0.0.1:5432/twelve_edu' });

async function run() {
  try {
    await client.connect();
    console.log('Connected to PostgreSQL.');

    // Step 1: Create views for table name aliases
    console.log('\n=== Creating views for table name compatibility ===');
    const views = [
      { view: 'courses', table: 'lms_courses' },
      { view: 'sections', table: 'lms_sections' },
      { view: 'lessons', table: 'lms_lessons' },
      { view: 'quizzes', table: 'lms_quizzes' },
      { view: 'questions', table: 'lms_questions' },
      { view: 'assignments', table: 'lms_assignments' }
    ];

    for (const v of views) {
      try {
        // Get column names from the source table
        const colsRes = await client.query(`SELECT column_name FROM information_schema.columns WHERE table_name = $1 ORDER BY ordinal_position`, [v.table]);
        const columns = colsRes.rows.map(r => r.column_name);

        // Drop existing view if exists
        await client.query(`DROP VIEW IF EXISTS ${v.view}`);

        // Create view - for views we need to handle the column list
        const cols = columns.join(', ');
        await client.query(`CREATE VIEW ${v.view} AS SELECT ${cols} FROM ${v.table}`);
        console.log(`Created view: ${v.view} -> ${v.table}`);
      } catch (err) {
        console.error(`Error creating view ${v.view}:`, err.message);
      }
    }

    // Step 2: Try running remaining migrations with proper error handling
    const migrations = [
      '004_exam_security.sql',
      '005_proctoring_session_fixes.sql',
      '006_invigilator_assignments.sql'
    ];

    const migrationsDir = path.join(__dirname, '..', 'migrations');

    for (const migration of migrations) {
      const filePath = path.join(migrationsDir, migration);
      if (!fs.existsSync(filePath)) {
        console.log(`\nMigration ${migration} does not exist, skipping.`);
        continue;
      }

      console.log(`\n=== Processing migration: ${migration} ===`);
      let sql = fs.readFileSync(filePath, 'utf8');

      // Split by semicolons (basic approach)
      const statements = sql.split(';').filter(s => s.trim().length > 0 && !s.trim().startsWith('--'));

      for (let i = 0; i < statements.length; i++) {
        const stmt = statements[i].trim();
        if (stmt) {
          try {
            await client.query(stmt + ';');
            console.log(`  Statement ${i + 1} executed successfully`);
          } catch (err) {
            console.error(`  Statement ${i + 1} ERROR:`, err.message.substring(0, 200));
          }
        }
      }
    }

    console.log('\n=== Done ===');
  } catch (err) {
    console.error('Main Error:', err.message);
  } finally {
    await client.end();
  }
}

run();