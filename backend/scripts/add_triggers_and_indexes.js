const { Client } = require('pg');
const client = new Client({ connectionString: 'postgresql://postgres@127.0.0.1:5432/twelve_edu' });

async function run() {
  try {
    await client.connect();

    console.log('=== Adding triggers and indexes to all tables ===\n');

    // Create trigger function if not exists
    await client.query(`
      CREATE OR REPLACE FUNCTION update_updated_at_column()
      RETURNS TRIGGER AS $$
      BEGIN
        NEW.updated_at = NOW();
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `);
    console.log('Created trigger function');

    // Tables that need updated_at trigger
    const tablesWithTriggers = [
      'admission_forms', 'counseling_rounds', 'seat_matrix', 'seat_allotments',
      'student_choices', 'admission_stats', 'admit_cards', 'center_allocation_stats',
      'counseling_seat_stats', 'document_verification', 'student_stats', 'programs',
      'institutes', 'course_analytics', 'exam_results', 'online_exam_sessions',
      'exam_attendance', 'live_classes', 'live_class_sessions', 'chat_messages',
      'exam_centers', 'exam_shifts', 'exam_schedules', 'exam_question_papers',
      'seb_configs', 'notifications', 'proctor_events', 'invigilator_assignments'
    ];

    for (const table of tablesWithTriggers) {
      try {
        // Drop existing trigger if any
        await client.query(`DROP TRIGGER IF EXISTS update_${table}_updated_at ON ${table}`);
        // Create new trigger
        await client.query(`
          CREATE TRIGGER update_${table}_updated_at
          BEFORE UPDATE ON ${table}
          FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()
        `);
        console.log(`  ✓ Added trigger to ${table}`);
      } catch(e) {
        console.log(`  ⊘ Could not add trigger to ${table}: ${e.message}`);
      }
    }

    // Add indexes
    console.log('\nAdding indexes...');

    const indexes = [
      'CREATE INDEX IF NOT EXISTS idx_course_progress_student ON course_progress(student_id)',
      'CREATE INDEX IF NOT EXISTS idx_course_progress_course ON course_progress(course_id)',
      'CREATE INDEX IF NOT EXISTS idx_quiz_attempts_user ON quiz_attempts(user_id)',
      'CREATE INDEX IF NOT EXISTS idx_quiz_attempts_quiz ON quiz_attempts(quiz_id)',
      'CREATE INDEX IF NOT EXISTS idx_chat_messages_conversation ON chat_messages(conversation_id)',
      'CREATE INDEX IF NOT EXISTS idx_chat_messages_sender ON chat_messages(sender_id)',
      'CREATE INDEX IF NOT EXISTS idx_institutes_city ON institutes(city)',
      'CREATE INDEX IF NOT EXISTS idx_programs_type ON programs(type)',
      'CREATE INDEX IF NOT EXISTS idx_enrollments_student ON enrollments(student_id)',
      'CREATE INDEX IF NOT EXISTS idx_enrollments_course ON enrollments(course_id)',
      'CREATE INDEX IF NOT EXISTS idx_assignments_due ON assignments(due_date)',
      'CREATE INDEX IF NOT EXISTS idx_lessons_section ON lessons(section_id)',
      'CREATE INDEX IF NOT EXISTS idx_questions_quiz ON questions(quiz_id)',
      'CREATE INDEX IF NOT EXISTS idx_assignments_course ON assignments(course_id)',
      'CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id)',
      'CREATE INDEX IF NOT EXISTS idx_notifications_read ON notifications(is_read)',
      'CREATE INDEX IF NOT EXISTS idx_error_logs_level ON error_logs(level, resolved)',
      'CREATE INDEX IF NOT EXISTS idx_error_logs_source ON error_logs(source)',
      'CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs(actor_id)',
      'CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action)',
      'CREATE INDEX IF NOT EXISTS idx_live_class_sessions_class ON live_class_sessions(live_class_id)',
      'CREATE INDEX IF NOT EXISTS idx_live_class_sessions_status ON live_class_sessions(status)',
      'CREATE INDEX IF NOT EXISTS idx_seat_allotments_admission ON seat_allotments(admission_form_id)',
      'CREATE INDEX IF NOT EXISTS idx_student_choices_admission ON student_choices(admission_form_id)',
    ];

    for (const idx of indexes) {
      try {
        await client.query(idx);
        console.log(`  ✓ Created: ${idx.split(' ')[3]}`);
      } catch(e) {
        console.log(`  ⊘ Index already exists or error: ${idx.split(' ')[3]}`);
      }
    }

    // Ensure notifications has correct types
    console.log('\nChecking notification user_id type...');
    const notifCol = await client.query("SELECT data_type FROM information_schema.columns WHERE table_name = 'notifications' AND column_name = 'user_id'");
    if (notifCol.rows[0]?.data_type === 'uuid') {
      console.log('  Note: notifications.user_id is UUID, but users.id is UUID - FK should work');
    }

    console.log('\n=== Done ===');

  } catch (err) {
    console.error('Error:', err.message);
  } finally {
    await client.end();
  }
}

run();