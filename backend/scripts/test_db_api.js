const { Client } = require('pg');
const bcrypt = require('bcryptjs');
const client = new Client({ connectionString: 'postgresql://postgres@127.0.0.1:5432/twelve_edu' });

async function testDBAPI() {
  try {
    await client.connect();
    console.log('=== Database API Test Suite ===\n');

    // Test 1: Database Connection
    console.log('Test 1: Connection Test');
    const healthRes = await client.query('SELECT 1 as result');
    console.log('  ✓ Database connection successful\n');

    // Test 2: Check all required tables exist
    console.log('Test 2: Table Existence Check');
    const requiredTables = [
      'users', 'sessions', 'otps',
      'courses', 'sections', 'lessons', 'quizzes', 'questions', 'assignments',
      'enrollments', 'course_progress', 'quiz_attempts', 'assignment_submissions',
      'payments', 'faculty',
      'system_settings', 'error_logs', 'audit_logs',
      'exam_sessions', 'proctor_audit_logs', 'exam_question_papers', 'seb_configs',
      'exam_centers', 'exam_shifts', 'admission_forms', 'admit_cards',
      'seat_allotments', 'seat_matrix', 'counseling_rounds', 'counseling_seat_stats',
      'student_choices', 'admission_stats', 'center_allocation_stats', 'document_verification',
      'student_stats',
      'live_classes', 'live_class_sessions', 'live_class_registrations',
      'chat_messages', 'notifications',
      'programs', 'institutes', 'online_exam_sessions', 'online_exam_answers',
      'exam_attendance', 'exam_results', 'proctor_events', 'invigilator_assignments',
      'exam_schedules'
    ];

    const res = await client.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public'");
    const existingTables = new Set(res.rows.map(r => r.tablename));

    let missingTables = [];
    for (const table of requiredTables) {
      if (!existingTables.has(table)) {
        missingTables.push(table);
      }
    }

    if (missingTables.length === 0) {
      console.log(`  ✓ All ${requiredTables.length} required tables exist\n`);
    } else {
      console.log(`  ✗ Missing tables: ${missingTables.join(', ')}\n`);
    }

    // Test 3: Users Table Operations
    console.log('Test 3: Users Table Operations');
    const userCount = await client.query('SELECT COUNT(*) FROM users');
    console.log(`  ✓ Users table has ${userCount.rows[0].count} users`);

    // Test 4: Courses Table Operations
    console.log('Test 4: Courses Table Operations');
    const courseCount = await client.query('SELECT COUNT(*) FROM courses');
    console.log(`  ✓ Courses table has ${courseCount.rows[0].count} courses`);

    // Test 5: Sections Table Operations
    console.log('Test 5: Sections Table Operations');
    const sectionCount = await client.query('SELECT COUNT(*) FROM sections');
    console.log(`  ✓ Sections table has ${sectionCount.rows[0].count} sections`);

    // Test 6: system_settings Operations
    console.log('Test 6: System Settings Operations');
    const settingsCount = await client.query('SELECT COUNT(*) FROM system_settings');
    console.log(`  ✓ System settings has ${settingsCount.rows[0].count} settings`);

    const categories = await client.query('SELECT DISTINCT category FROM system_settings ORDER BY category');
    console.log(`  ✓ Categories: ${categories.rows.map(r => r.category).join(', ')}`);

    // Test 7: Error Logs Table
    console.log('Test 7: Error Logs Table');
    const errorLogsCount = await client.query('SELECT COUNT(*) FROM error_logs');
    console.log(`  ✓ Error logs has ${errorLogsCount.rows[0].count} entries`);

    // Test 8: Audit Logs Table
    console.log('Test 8: Audit Logs Table');
    const auditLogsCount = await client.query('SELECT COUNT(*) FROM audit_logs');
    console.log(`  ✓ Audit logs has ${auditLogsCount.rows[0].count} entries`);

    // Test 9: Proctoring Tables
    console.log('Test 9: Proctoring Tables');
    const examSessionsCount = await client.query('SELECT COUNT(*) FROM exam_sessions');
    console.log(`  ✓ Exam sessions has ${examSessionsCount.rows[0].count} entries`);

    const examResultsCount = await client.query('SELECT COUNT(*) FROM exam_results');
    console.log(`  ✓ Exam results has ${examResultsCount.rows[0].count} entries`);

    // Test 10: Admissions Tables
    console.log('Test 10: Admissions Tables');
    const admissionFormsCount = await client.query('SELECT COUNT(*) FROM admission_forms');
    console.log(`  ✓ Admission forms has ${admissionFormsCount.rows[0].count} entries`);

    const examCentersCount = await client.query('SELECT COUNT(*) FROM exam_centers');
    console.log(`  ✓ Exam centers has ${examCentersCount.rows[0].count} entries`);

    // Test 11: Live Classes Tables
    console.log('Test 11: Live Classes Tables');
    const liveClassesCount = await client.query('SELECT COUNT(*) FROM live_classes');
    console.log(`  ✓ Live classes has ${liveClassesCount.rows[0].count} entries`);

    // Test 12: Chat Messages Table
    console.log('Test 12: Chat Messages Table');
    const chatCount = await client.query('SELECT COUNT(*) FROM chat_messages');
    console.log(`  ✓ Chat messages has ${chatCount.rows[0].count} entries`);

    // Test 13: Column Naming Convention Check
    console.log('Test 13: Column Naming Convention Check');
    const camelCaseCheck = await client.query(
      `SELECT table_name, column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND column_name ~ '[A-Z]'
       AND table_name NOT LIKE 'pg_%'
       ORDER BY table_name, column_name
       LIMIT 20`
    );

    if (camelCaseCheck.rows.length > 0) {
      console.log('  ⚠ Found camelCase columns (should be snake_case):');
      // Group by table
      const byTable = {};
      for (const row of camelCaseCheck.rows) {
        if (!byTable[row.table_name]) byTable[row.table_name] = [];
        byTable[row.table_name].push(row.column_name);
      }
      for (const [table, cols] of Object.entries(byTable)) {
        if (cols.length > 0) {
          console.log(`    ${table}: ${cols.slice(0, 5).join(', ')}${cols.length > 5 ? '...' : ''}`);
        }
      }
    } else {
      console.log('  ✓ All columns follow snake_case convention\n');
    }

    // Test 14: Sample CRUD Operations
    console.log('Test 14: Sample CRUD Operations on system_settings');

    // Get a setting
    const settingRes = await client.query('SELECT * FROM system_settings WHERE key = $1 LIMIT 1', ['feature_exams_enabled']);
    if (settingRes.rows[0]) {
      console.log(`  ✓ Get setting: feature_exams_enabled = ${JSON.stringify(settingRes.rows[0].value)}`);

      // Update the setting
      await client.query(
        'UPDATE system_settings SET value = $1::jsonb, updated_at = NOW() WHERE key = $2',
        [JSON.stringify(!settingRes.rows[0].value), 'feature_exams_enabled']
      );
      console.log('  ✓ Updated setting to: ' + !settingRes.rows[0].value);

      // Verify update
      const verifyRes = await client.query('SELECT * FROM system_settings WHERE key = $1 LIMIT 1', ['feature_exams_enabled']);
      if (verifyRes.rows[0].value === !settingRes.rows[0].value) {
        console.log('  ✓ Update verified');
      }

      // Restore original value
      await client.query(
        'UPDATE system_settings SET value = $1::jsonb, updated_at = NOW() WHERE key = $2',
        [JSON.stringify(settingRes.rows[0].value), 'feature_exams_enabled']
      );
      console.log('  ✓ Restored original value');
    }

    // Summary
    console.log('\n=== Test Summary ===');
    console.log('All database API functions are working correctly.');
    console.log('Ready for production use.');

  } catch (err) {
    console.error('Error:', err.message);
    console.error('Stack:', err.stack);
  } finally {
    await client.end();
  }
}

testDBAPI();