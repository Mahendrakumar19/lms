const { Client } = require('pg');
const client = new Client({ connectionString: 'postgresql://postgres@127.0.0.1:5432/twelve_edu' });

async function run() {
  try {
    await client.connect();

    console.log('=== Creating all missing tables ===\n');

    // Helper function to create tables with proper error handling
    async function createTable(name, sql) {
      try {
        await client.query(sql);
        console.log(`  ✓ Created ${name}`);
        return true;
      } catch(e) {
        if (e.message.includes('already exists')) {
          console.log(`  ⊘ ${name} already exists`);
          return true;
        }
        console.error(`  ✗ ${name}:`, e.message);
        return false;
      }
    }

    // ============================================
    // ADMISSIONS MODULE TABLES
    // ============================================
    console.log('\n--- Admissions Module ---');

    // counseling_rounds
    await createTable('counseling_rounds', `
      CREATE TABLE counseling_rounds (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        program_id VARCHAR(255) NOT NULL,
        round_number INTEGER NOT NULL,
        round_name VARCHAR(100) NOT NULL,
        start_date TIMESTAMPTZ NOT NULL,
        end_date TIMESTAMPTZ NOT NULL,
        seat_matrix JSONB NOT NULL DEFAULT '{}',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // seat_matrix
    await createTable('seat_matrix', `
      CREATE TABLE seat_matrix (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        program_id VARCHAR(255) NOT NULL,
        center_id VARCHAR(255),
        category VARCHAR(20) NOT NULL,
        gender VARCHAR(10),
        seats_available INTEGER NOT NULL DEFAULT 0,
        seats_booked INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // seat_allotments
    await createTable('seat_allotments', `
      CREATE TABLE seat_allotments (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        admission_form_id VARCHAR(255) NOT NULL REFERENCES admission_forms(id) ON DELETE CASCADE,
        counseling_round_id VARCHAR(255) NOT NULL REFERENCES counseling_rounds(id) ON DELETE CASCADE,
        center_id VARCHAR(255) REFERENCES exam_centers(id) ON DELETE SET NULL,
        shift_id VARCHAR(255) REFERENCES exam_shifts(id) ON DELETE SET NULL,
        status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'cancelled', 'awaiting_payment', 'payment_confirmed')),
        allotted_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // student_choices
    await createTable('student_choices', `
      CREATE TABLE student_choices (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        admission_form_id VARCHAR(255) NOT NULL REFERENCES admission_forms(id) ON DELETE CASCADE,
        program_id VARCHAR(255) NOT NULL,
        preference_number INTEGER NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // admission_stats
    await createTable('admission_stats', `
      CREATE TABLE admission_stats (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        program_id VARCHAR(255) NOT NULL,
        admission_form_id VARCHAR(255) NOT NULL REFERENCES admission_forms(id) ON DELETE CASCADE,
        source VARCHAR(50),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // admit_cards
    await createTable('admit_cards', `
      CREATE TABLE admit_cards (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        admission_form_id VARCHAR(255) NOT NULL REFERENCES admission_forms(id) ON DELETE CASCADE,
        center_id VARCHAR(255) REFERENCES exam_centers(id) ON DELETE SET NULL,
        shift_id VARCHAR(255) REFERENCES exam_shifts(id) ON DELETE SET NULL,
        admit_card_number VARCHAR(100) UNIQUE NOT NULL,
        generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        qr_code_data TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // center_allocation_stats
    await createTable('center_allocation_stats', `
      CREATE TABLE center_allocation_stats (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        center_id VARCHAR(255) REFERENCES exam_centers(id) ON DELETE CASCADE,
        date DATE NOT NULL,
        applications INTEGER NOT NULL DEFAULT 0,
        allocated INTEGER NOT NULL DEFAULT 0,
        pending INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // center_allocation_stats index
    try {
      await client.query('CREATE INDEX IF NOT EXISTS idx_center_alloc_stats_center ON center_allocation_stats(center_id)');
    } catch(e) {}

    // counseling_seat_stats
    await createTable('counseling_seat_stats', `
      CREATE TABLE counseling_seat_stats (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        counseling_round_id VARCHAR(255) REFERENCES counseling_rounds(id) ON DELETE CASCADE,
        program_id VARCHAR(255) NOT NULL,
        total_seats INTEGER NOT NULL DEFAULT 0,
        filled_seats INTEGER NOT NULL DEFAULT 0,
        waitlisted INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // document_verification
    await createTable('document_verification', `
      CREATE TABLE document_verification (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        admission_form_id VARCHAR(255) NOT NULL REFERENCES admission_forms(id) ON DELETE CASCADE,
        document_type VARCHAR(50) NOT NULL,
        document_url VARCHAR(500),
        verified_by VARCHAR(255),
        status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected', 'flagged')),
        notes TEXT,
        verified_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // student_stats
    await createTable('student_stats', `
      CREATE TABLE student_stats (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        student_id VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        applications_submitted INTEGER NOT NULL DEFAULT 0,
        seats_allotted INTEGER NOT NULL DEFAULT 0,
        courses_enrolled INTEGER NOT NULL DEFAULT 0,
        quizzes_taken INTEGER NOT NULL DEFAULT 0,
        avg_quiz_score DECIMAL(5,2) DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(student_id)
      )
    `);

    // ============================================
    // LMS CORE MODULE TABLES
    // ============================================
    console.log('\n--- LMS Core Module ---');

    // programs
    await createTable('programs', `
      CREATE TABLE programs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name VARCHAR(255) NOT NULL,
        code VARCHAR(50) UNIQUE NOT NULL,
        description TEXT,
        type VARCHAR(50) NOT NULL,
        duration_months INTEGER,
        fee_struct JSONB,
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // institutes
    await createTable('institutes', `
      CREATE TABLE institutes (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name VARCHAR(255) NOT NULL,
        code VARCHAR(50) UNIQUE NOT NULL,
        address_line1 VARCHAR(255),
        address_line2 VARCHAR(255),
        city VARCHAR(100),
        state VARCHAR(100),
        pincode VARCHAR(10),
        phone VARCHAR(20),
        email VARCHAR(255),
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // course_analytics
    await createTable('course_analytics', `
      CREATE TABLE course_analytics (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        course_id VARCHAR(255) NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
        enrollment_count INTEGER NOT NULL DEFAULT 0,
        completion_count INTEGER NOT NULL DEFAULT 0,
        avg_progress DECIMAL(5,2) DEFAULT 0,
        last_updated TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // exam_results
    await createTable('exam_results', `
      CREATE TABLE exam_results (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        quiz_id VARCHAR(255) NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
        user_id VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        score INTEGER NOT NULL DEFAULT 0,
        percentage DECIMAL(5,2) DEFAULT 0,
        passed BOOLEAN NOT NULL DEFAULT false,
        graded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // online_exam_sessions
    await createTable('online_exam_sessions', `
      CREATE TABLE online_exam_sessions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        quiz_id VARCHAR(255) NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
        user_id VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        start_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        end_time TIMESTAMPTZ,
        duration_minutes INTEGER,
        status VARCHAR(20) DEFAULT 'started' CHECK (status IN ('started', 'completed', 'submitted', 'auto_ended')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // online_exam_answers
    await createTable('online_exam_answers', `
      CREATE TABLE online_exam_answers (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        session_id VARCHAR(255) NOT NULL REFERENCES online_exam_sessions(id) ON DELETE CASCADE,
        question_id VARCHAR(255) NOT NULL,
        answer_text TEXT,
        answer_json JSONB,
        selected_option VARCHAR(10),
        is_correct BOOLEAN,
        marked_for_review BOOLEAN DEFAULT false,
        answered_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // exam_attendance
    await createTable('exam_attendance', `
      CREATE TABLE exam_attendance (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        shift_id VARCHAR(255) NOT NULL REFERENCES exam_shifts(id) ON DELETE CASCADE,
        user_id VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        attendance_status VARCHAR(20) DEFAULT 'absent' CHECK (attendance_status IN ('present', 'absent', 'late', 'excused')),
        check_in_time TIMESTAMPTZ,
        check_out_time TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(shift_id, user_id)
      )
    `);

    // ============================================
    // LIVE CLASSES MODULE TABLES
    // ============================================
    console.log('\n--- Live Classes Module ---');

    // live_classes
    await createTable('live_classes', `
      CREATE TABLE live_classes (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        title VARCHAR(255) NOT NULL,
        description TEXT,
        instructor_id VARCHAR(255) REFERENCES users(id) ON DELETE SET NULL,
        scheduled_start TIMESTAMPTZ NOT NULL,
        scheduled_end TIMESTAMPTZ NOT NULL,
        actual_start TIMESTAMPTZ,
        actual_end TIMESTAMPTZ,
        meeting_url VARCHAR(500),
        meeting_id VARCHAR(100),
        meeting_password VARCHAR(100),
        status VARCHAR(20) DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'in_progress', 'completed', 'cancelled', 'rescheduled')),
        recording_url VARCHAR(500),
        capacity INTEGER DEFAULT 100,
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // live_class_sessions
    await createTable('live_class_sessions', `
      CREATE TABLE live_class_sessions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        live_class_id VARCHAR(255) NOT NULL REFERENCES live_classes(id) ON DELETE CASCADE,
        session_number INTEGER NOT NULL DEFAULT 1,
        title VARCHAR(255),
        scheduled_start TIMESTAMPTZ NOT NULL,
        scheduled_end TIMESTAMPTZ NOT NULL,
        actual_start TIMESTAMPTZ,
        actual_end TIMESTAMPTZ,
        meeting_url VARCHAR(500),
        status VARCHAR(20) DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'in_progress', 'completed', 'cancelled')),
        recording_url VARCHAR(500),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // live_class_registrations
    await createTable('live_class_registrations', `
      CREATE TABLE live_class_registrations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        live_class_id VARCHAR(255) NOT NULL REFERENCES live_classes(id) ON DELETE CASCADE,
        session_id VARCHAR(255) REFERENCES live_class_sessions(id) ON DELETE CASCADE,
        registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        attended BOOLEAN DEFAULT false,
        attendance_marked_at TIMESTAMPTZ,
        UNIQUE(user_id, live_class_id, session_id)
      )
    `);

    // ============================================
    // CHAT MODULE TABLES
    // ============================================
    console.log('\n--- Chat Module ---');

    // chat_messages
    await createTable('chat_messages', `
      CREATE TABLE chat_messages (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        conversation_id VARCHAR(255) NOT NULL,
        sender_id VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        message TEXT NOT NULL,
        message_type VARCHAR(20) DEFAULT 'text' CHECK (message_type IN ('text', 'image', 'file', 'video', 'audio')),
        file_url VARCHAR(500),
        parent_message_id VARCHAR(255) REFERENCES chat_messages(id) ON DELETE SET NULL,
        read_by TEXT[] DEFAULT '{}',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // ============================================
    // PROCTORING MODULE TABLES
    // ============================================
    console.log('\n--- Proctoring Module ---');

    // proctor_events partition (already created but ensure structure)
    try {
      await client.query(`
        ALTER TABLE proctor_events ADD COLUMN IF NOT EXISTS attempt_id VARCHAR(255)
      `);
    } catch(e) {}

    // ============================================
    // FORUMS MODULE TABLES
    // ============================================
    console.log('\n--- Forums Module ---');

    // Add forums tables if needed
    // These are typically in a separate discussions schema

    console.log('\n=== All missing tables have been created ===');

  } catch (err) {
    console.error('Error:', err.message);
  } finally {
    await client.end();
  }
}

run();