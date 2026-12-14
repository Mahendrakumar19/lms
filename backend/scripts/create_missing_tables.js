const { Client } = require('pg');
const client = new Client({ connectionString: 'postgresql://postgres@127.0.0.1:5432/twelve_edu' });

async function run() {
  try {
    await client.connect();
    console.log('Connected to PostgreSQL.\n');

    // Fix assignments.dueDate -> due_date
    console.log('Fixing assignments table...');
    try {
      await client.query('ALTER TABLE assignments RENAME COLUMN "dueDate" TO due_date');
      console.log('  Renamed dueDate -> due_date');
    } catch(e) {
      console.log('  dueDate column rename:', e.message);
    }

    // Fix course_progress - check for missing columns
    console.log('\nChecking course_progress table...');
    const cpCols = await client.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'course_progress'");
    console.log('  columns:', cpCols.rows.map(r => r.column_name).join(', '));

    // Fix course_progress to match expected schema
    try {
      await client.query('ALTER TABLE course_progress ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ');
    } catch(e) {}

    // Create quiz_attempts table (partitioned)
    console.log('\nCreating quiz_attempts table...');

    await client.query(`
      CREATE TABLE IF NOT EXISTS quiz_attempts (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        quiz_id UUID NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
        course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
        score INTEGER NOT NULL DEFAULT 0,
        total_marks INTEGER NOT NULL DEFAULT 0,
        percentage INTEGER NOT NULL DEFAULT 0,
        passed BOOLEAN NOT NULL DEFAULT false,
        time_spent_seconds INTEGER NOT NULL DEFAULT 0,
        answers JSONB NOT NULL DEFAULT '[]',
        proctor_data JSONB,
        status VARCHAR(20) NOT NULL DEFAULT 'completed' CHECK (status IN ('in_progress', 'completed', 'auto_submitted', 'abandoned')),
        started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        completed_at TIMESTAMPTZ,
        current_question_index INTEGER DEFAULT 0,
        correct_answers INTEGER DEFAULT 0,
        wrong_answers INTEGER DEFAULT 0,
        unanswered INTEGER DEFAULT 0,
        negative_marks INTEGER DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      ) PARTITION BY RANGE (created_at);
    `);
    console.log('  Created quiz_attempts table');

    // Add primary key with partition key
    try {
      await client.query('ALTER TABLE quiz_attempts ADD PRIMARY KEY (id, created_at)');
    } catch(e) {}

    // Create monthly partitions for current year + next year
    await client.query(`
      DO $$
      DECLARE
        start_date DATE := DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '1 month';
        end_date DATE := start_date + INTERVAL '14 months';
        partition_start DATE;
        partition_end DATE;
        partition_name TEXT;
      BEGIN
        WHILE start_date < end_date LOOP
          partition_start := start_date;
          partition_end := start_date + INTERVAL '1 month';
          partition_name := 'quiz_attempts_' || TO_CHAR(partition_start, 'YYYY_MM');

          EXECUTE format('
            CREATE TABLE IF NOT EXISTS %I PARTITION OF quiz_attempts
            FOR VALUES FROM (%L) TO (%L)',
            partition_name, partition_start, partition_end
          );

          start_date := partition_end;
        END LOOP;
      END $$;
    `);
    console.log('  Created partitions');

    // Create needed indexes on default partition (if exists)
    try {
      await client.query('CREATE INDEX IF NOT EXISTS idx_quiz_attempts_user ON quiz_attempts (user_id)');
      await client.query('CREATE INDEX IF NOT EXISTS idx_quiz_attempts_quiz ON quiz_attempts (quiz_id)');
      await client.query('CREATE INDEX IF NOT EXISTS idx_quiz_attempts_course ON quiz_attempts (course_id)');
      await client.query('CREATE INDEX IF NOT EXISTS idx_quiz_attempts_status ON quiz_attempts (status)');
      await client.query('CREATE INDEX IF NOT EXISTS idx_quiz_attempts_completed ON quiz_attempts (completed_at DESC)');
    } catch(e) {}

    // Create missing tables from admissions module
    console.log('\nCreating admissions tables...');

    // exam_centers
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS exam_centers (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          exam_id UUID REFERENCES courses(id) ON DELETE SET NULL,
          code VARCHAR(20) UNIQUE NOT NULL,
          name VARCHAR(255) NOT NULL,
          type VARCHAR(20) DEFAULT 'offline' CHECK (type IN ('offline', 'online', 'hybrid')),
          address_line1 VARCHAR(255),
          address_line2 VARCHAR(255),
          city VARCHAR(100),
          state VARCHAR(100),
          pincode VARCHAR(10),
          landmark VARCHAR(255),
          latitude DECIMAL(10,8),
          longitude DECIMAL(11,8),
          total_capacity INTEGER NOT NULL DEFAULT 500,
          allocated_capacity INTEGER NOT NULL DEFAULT 0,
          has_cctv BOOLEAN NOT NULL DEFAULT false,
          has_biometric BOOLEAN NOT NULL DEFAULT false,
          has_jammer BOOLEAN NOT NULL DEFAULT false,
          computer_count INTEGER DEFAULT 100,
          center_incharge_name VARCHAR(255),
          center_incharge_mobile VARCHAR(20),
          center_incharge_email VARCHAR(255),
          is_active BOOLEAN NOT NULL DEFAULT true,
          instructions TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      console.log('  Created exam_centers');
    } catch(e) {
      console.error('  exam_centers error:', e.message);
    }

    // exam_shifts
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS exam_shifts (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          exam_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
          exam_center_id UUID NOT NULL REFERENCES exam_centers(id) ON DELETE CASCADE,
          shift_date DATE NOT NULL,
          shift_name VARCHAR(50),
          start_time VARCHAR(10) NOT NULL,
          end_time VARCHAR(10) NOT NULL,
          reporting_time VARCHAR(10),
          gate_closing_time VARCHAR(10),
          capacity INTEGER NOT NULL DEFAULT 500,
          allocated_count INTEGER NOT NULL DEFAULT 0,
          is_active BOOLEAN NOT NULL DEFAULT true,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      console.log('  Created exam_shifts');
    } catch(e) {
      console.error('  exam_shifts error:', e.message);
    }

    // admission_forms
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS admission_forms (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          form_number VARCHAR(50) UNIQUE NOT NULL,
          exam_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
          full_name VARCHAR(255) NOT NULL,
          dob DATE,
          gender VARCHAR(10),
          category VARCHAR(20),
          nationality VARCHAR(20) DEFAULT 'Indian',
          pwd_percentage INTEGER,
          email VARCHAR(255),
          mobile VARCHAR(20),
          status VARCHAR(20) DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'DOCUMENTS_VERIFIED', 'PAYMENT_PENDING', 'CONFIRMED', 'REJECTED')),
          application_fee DECIMAL(10,2) DEFAULT 0,
          payment_id UUID,
          payment_status VARCHAR(20) DEFAULT 'PENDING',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      console.log('  Created admission_forms');
    } catch(e) {
      console.error('  admission_forms error:', e.message);
    }

    // exam_question_papers
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS exam_question_papers (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          exam_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
          version INTEGER NOT NULL DEFAULT 1,
          encrypted_questions BYTEA NOT NULL,
          encryption_alg VARCHAR(20) NOT NULL DEFAULT 'aes-256-gcm',
          encryption_key_id VARCHAR(100) NOT NULL,
          iv BYTEA NOT NULL,
          auth_tag BYTEA NOT NULL,
          content_hash VARCHAR(64) NOT NULL,
          decryptable_after TIMESTAMPTZ,
          decryptable_until TIMESTAMPTZ,
          created_by VARCHAR(255) NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          activated_at TIMESTAMPTZ,
          activated_by VARCHAR(255)
        );
      `);
      console.log('  Created exam_question_papers');
    } catch(e) {
      console.error('  exam_question_papers error:', e.message);
    }

    // seb_configs
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS seb_configs (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          name VARCHAR(100) NOT NULL UNIQUE,
          exam_id UUID REFERENCES courses(id) ON DELETE SET NULL,
          center_code VARCHAR(20),
          config JSONB NOT NULL DEFAULT '{}',
          allow_reload BOOLEAN NOT NULL DEFAULT false,
          allow_quit BOOLEAN NOT NULL DEFAULT false,
          quit_password_hash VARCHAR(255),
          browser_exam_key VARCHAR(100),
          allowed_domains TEXT[] DEFAULT ARRAY['localhost', '127.0.0.1'],
          blocked_urls TEXT[] DEFAULT ARRAY['*'],
          require_camera BOOLEAN NOT NULL DEFAULT true,
          require_mic BOOLEAN NOT NULL DEFAULT false,
          force_fullscreen BOOLEAN NOT NULL DEFAULT true,
          disable_dev_tools BOOLEAN NOT NULL DEFAULT true,
          disable_print_screen BOOLEAN NOT NULL DEFAULT true,
          disable_clipboard BOOLEAN NOT NULL DEFAULT true,
          disable_task_switcher BOOLEAN NOT NULL DEFAULT true,
          proxy_config JSONB,
          valid_from TIMESTAMPTZ,
          valid_until TIMESTAMPTZ,
          is_active BOOLEAN NOT NULL DEFAULT true,
          created_by VARCHAR(255) NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      console.log('  Created seb_configs');
    } catch(e) {
      console.error('  seb_configs error:', e.message);
    }

    // notifications table
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS notifications (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          type VARCHAR(50) NOT NULL,
          title VARCHAR(255) NOT NULL,
          message TEXT,
          data JSONB,
          is_read BOOLEAN NOT NULL DEFAULT false,
          read_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      console.log('  Created notifications');
    } catch(e) {
      console.error('  notifications error:', e.message);
    }

    // exam_schedules
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS exam_schedules (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
          title VARCHAR(255) NOT NULL,
          description TEXT,
          start_date TIMESTAMPTZ NOT NULL,
          end_date TIMESTAMPTZ NOT NULL,
          quiz_ids UUID[] DEFAULT '{}',
          instructions TEXT,
          is_active BOOLEAN NOT NULL DEFAULT true,
          created_by UUID NOT NULL REFERENCES users(id),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      console.log('  Created exam_schedules');
    } catch(e) {
      console.error('  exam_schedules error:', e.message);
    }

    // Create indexes for exam_centers
    try {
      await client.query('CREATE INDEX IF NOT EXISTS idx_exam_centers_exam ON exam_centers(exam_id)');
      await client.query('CREATE INDEX IF NOT EXISTS idx_exam_centers_city ON exam_centers(city)');
      await client.query('CREATE INDEX IF NOT EXISTS idx_exam_centers_active ON exam_centers(is_active)');
    } catch(e) {}

    // Create indexes for exam_shifts
    try {
      await client.query('CREATE INDEX IF NOT EXISTS idx_exam_shifts_exam_center ON exam_shifts(exam_center_id)');
      await client.query('CREATE INDEX IF NOT EXISTS idx_exam_shifts_date ON exam_shifts(shift_date)');
    } catch(e) {}

    console.log('\n=== Done ===');
  } catch (err) {
    console.error('Main Error:', err.message);
  } finally {
    await client.end();
  }
}

run();