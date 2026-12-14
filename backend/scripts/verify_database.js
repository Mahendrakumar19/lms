const { Client } = require('pg');
const client = new Client({ connectionString: 'postgresql://postgres@127.0.0.1:5432/twelve_edu' });

const REQUIRED_TABLES = [
  // Core auth tables
  'users', 'sessions', 'otps',

  // LMS core tables
  'courses', 'sections', 'lessons', 'quizzes', 'questions', 'assignments',
  'enrollments', 'course_progress', 'quiz_attempts', 'assignment_submissions',
  'payments', 'faculty',

  // Admin/system tables
  'system_settings', 'error_logs', 'audit_logs',

  // Proctoring/exam security tables
  'exam_sessions', 'proctor_audit_logs', 'exam_question_papers', 'seb_configs',

  // Admissions tables
  'exam_centers', 'exam_shifts', 'admission_forms', 'admit_cards',
  'seat_allotments', 'seat_matrix', 'counseling_rounds', 'counseling_seat_stats',
  'student_choices', 'admission_stats', 'center_allocation_stats', 'document_verification',
  'student_stats',

  // Live classes tables
  'live_classes', 'live_class_sessions', 'live_class_registrations',

  // Chat/communication tables
  'chat_messages', 'notifications',

  // Additional tables
  'programs', 'institutes', 'online_exam_sessions', 'online_exam_answers',
  'exam_attendance', 'exam_results', 'proctor_events', 'invigilator_assignments',
  'exam_schedules'
];

async function verify() {
  try {
    await client.connect();

    console.log('=== Database Verification Report ===\n');

    const res = await client.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename");
    const existingTables = new Set(res.rows.map(r => r.tablename));

    let missingCount = 0;
    let presentCount = 0;

    console.log('Table Status:');
    console.log('--------------');

    for (const table of REQUIRED_TABLES) {
      if (existingTables.has(table)) {
        presentCount++;
        // Count rows
        const countRes = await client.query(`SELECT COUNT(*) FROM ${table}`);
        console.log(`  ✓ ${table.padEnd(40)} (${countRes.rows[0].count} rows)`);
      } else {
        missingCount++;
        console.log(`  ✗ ${table.padEnd(40)} MISSING`);
      }
    }

    // Check for lms_* tables (should be renamed to snake_case)
    const lmsRes = await client.query("SELECT tablename FROM pg_tables WHERE tablename LIKE 'lms_%'");
    if (lmsRes.rows.length > 0) {
      console.log('\n⚠️  Warning: Found lms_* tables (should be renamed):');
      for (const row of lmsRes.rows) {
        console.log(`    - ${row.tablename}`);
      }
    }

    // Check column naming consistency
    console.log('\nColumn Naming Check:');
    console.log('---------------------');

    const snakeCaseTables = ['courses', 'sections', 'lessons', 'quizzes', 'questions', 'assignments', 'users', 'system_settings'];

    for (const table of snakeCaseTables) {
      const colRes = await client.query(
        "SELECT column_name FROM information_schema.columns WHERE table_name = $1 AND column_name ~ '[A-Z]' ORDER BY column_name",
        [table]
      );
      if (colRes.rows.length > 0) {
        console.log(`  ⚠️  ${table} has camelCase columns: ${colRes.rows.map(r => r.column_name).join(', ')}`);
      }
    }

    // System settings check
    console.log('\nSystem Settings:');
    console.log('---------------');
    const settingsRes = await client.query("SELECT COUNT(*) FROM system_settings");
    console.log(`  Total settings: ${settingsRes.rows[0].count}`);

    const categories = await client.query("SELECT category, COUNT(*) as count FROM system_settings GROUP BY category ORDER BY category");
    for (const row of categories.rows) {
      console.log(`    - ${row.category}: ${row.count} settings`);
    }

    console.log('\n=== Verification Complete ===');
    console.log(`Present: ${presentCount}/${REQUIRED_TABLES.length}`);
    if (missingCount > 0) console.log(`Missing: ${missingCount} tables`);

  } catch (err) {
    console.error('Error:', err.message);
  } finally {
    await client.end();
  }
}

verify();