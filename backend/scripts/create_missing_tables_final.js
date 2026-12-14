const { Client } = require('pg');
const client = new Client({ connectionString: 'postgresql://postgres@127.0.0.1:5432/twelve_edu' });

async function run() {
  try {
    await client.connect();

    console.log('=== Fixing course_progress ===\n');

    // Drop the duplicate updatedAt column if it exists
    try {
      await client.query('ALTER TABLE course_progress DROP COLUMN IF EXISTS updatedAt');
      console.log('Dropped duplicate updatedAt column');
    } catch(e) { console.log('  No duplicate updatedAt to drop'); }

    // Ensure updated_at column exists
    try {
      await client.query('ALTER TABLE course_progress ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW()');
      console.log('Ensured updated_at column exists');
    } catch(e) { console.log('  updated_at already exists'); }

    // Now create the missing tables from admissions module
    console.log('\n=== Creating admissions tables ===');

    // exam_centers - use VARCHAR to match courses.id type
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS exam_centers (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          exam_id VARCHAR(255) REFERENCES courses(id) ON DELETE SET NULL,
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
        )
      `);
      console.log('  Created exam_centers');
    } catch(e) { console.error('  exam_centers:', e.message); }

    try {
      await client.query('CREATE INDEX IF NOT EXISTS idx_exam_centers_exam ON exam_centers(exam_id)');
      await client.query('CREATE INDEX IF NOT EXISTS idx_exam_centers_city ON exam_centers(city)');
      await client.query('CREATE INDEX IF NOT EXISTS idx_exam_centers_active ON exam_centers(is_active)');
      console.log('  Created exam_centers indexes');
    } catch(e) {}

    // exam_shifts - use VARCHAR for foreign keys
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS exam_shifts (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          exam_id VARCHAR(255) NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
          exam_center_id VARCHAR(255) NOT NULL REFERENCES exam_centers(id) ON DELETE CASCADE,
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
        )
      `);
      console.log('  Created exam_shifts');
    } catch(e) { console.error('  exam_shifts:', e.message); }

    // admission_forms - use VARCHAR for foreign keys
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS admission_forms (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          form_number VARCHAR(50) UNIQUE NOT NULL,
          exam_id VARCHAR(255) NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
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
          payment_id VARCHAR(255),
          payment_status VARCHAR(20) DEFAULT 'PENDING',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      console.log('  Created admission_forms');
    } catch(e) { console.error('  admission_forms:', e.message); }

    // exam_question_papers - use VARCHAR for exam_id
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS exam_question_papers (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          exam_id VARCHAR(255) NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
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
        )
      `);
      console.log('  Created exam_question_papers');
    } catch(e) { console.error('  exam_question_papers:', e.message); }

    // seb_configs - use VARCHAR for exam_id
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS seb_configs (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          name VARCHAR(100) NOT NULL UNIQUE,
          exam_id VARCHAR(255) REFERENCES courses(id) ON DELETE SET NULL,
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
        )
      `);
      console.log('  Created seb_configs');
    } catch(e) { console.error('  seb_configs:', e.message); }

    // notifications - use VARCHAR for user_id
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS notifications (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          type VARCHAR(50) NOT NULL,
          title VARCHAR(255) NOT NULL,
          message TEXT,
          data JSONB,
          is_read BOOLEAN NOT NULL DEFAULT false,
          read_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      console.log('  Created notifications');
    } catch(e) { console.error('  notifications:', e.message); }

    // exam_schedules - use VARCHAR for foreign keys
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS exam_schedules (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          course_id VARCHAR(255) NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
          title VARCHAR(255) NOT NULL,
          description TEXT,
          start_date TIMESTAMPTZ NOT NULL,
          end_date TIMESTAMPTZ NOT NULL,
          quiz_ids VARCHAR(255)[] DEFAULT '{}',
          instructions TEXT,
          is_active BOOLEAN NOT NULL DEFAULT true,
          created_by VARCHAR(255) NOT NULL REFERENCES users(id),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      console.log('  Created exam_schedules');
    } catch(e) { console.error('  exam_schedules:', e.message); }

    // proctor_events - partitioned table
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS proctor_events (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          attempt_id VARCHAR(255) NOT NULL,
          event_type VARCHAR(50) NOT NULL,
          event_data JSONB NOT NULL,
          timestamp_ms BIGINT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      console.log('  Created proctor_events table');
      await client.query('CREATE INDEX IF NOT EXISTS idx_proctor_events_attempt ON proctor_events(attempt_id)');
      await client.query('CREATE INDEX IF NOT EXISTS idx_proctor_events_type ON proctor_events(event_type)');
    } catch(e) { console.error('  proctor_events:', e.message); }

    // invigilator_assignments - use VARCHAR for foreign keys
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS invigilator_assignments (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          exam_center_id VARCHAR(255) REFERENCES exam_centers(id) ON DELETE CASCADE,
          exam_shift_id VARCHAR(255) REFERENCES exam_shifts(id) ON DELETE CASCADE,
          is_active BOOLEAN NOT NULL DEFAULT true,
          created_by VARCHAR(255) NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE(user_id, exam_center_id, exam_shift_id)
        )
      `);
      console.log('  Created invigilator_assignments');
    } catch(e) { console.error('  invigilator_assignments:', e.message); }

    // Add indexes
    try {
      await client.query('CREATE INDEX IF NOT EXISTS idx_exam_centers_exam ON exam_centers(exam_id)');
      await client.query('CREATE INDEX IF NOT EXISTS idx_exam_centers_city ON exam_centers(city)');
      await client.query('CREATE INDEX IF NOT EXISTS idx_exam_centers_active ON exam_centers(is_active)');
      console.log('  Created exam_centers indexes');
    } catch(e) {}

    try {
      await client.query('CREATE INDEX IF NOT EXISTS idx_exam_shifts_exam_center ON exam_shifts(exam_center_id)');
      await client.query('CREATE INDEX IF NOT EXISTS idx_exam_shifts_date ON exam_shifts(shift_date)');
      console.log('  Created exam_shifts indexes');
    } catch(e) {}

    try {
      await client.query('CREATE INDEX IF NOT EXISTS idx_inv_assignments_user ON invigilator_assignments(user_id)');
      await client.query('CREATE INDEX IF NOT EXISTS idx_inv_assignments_center ON invigilator_assignments(exam_center_id)');
      console.log('  Created invigilator_assignments indexes');
    } catch(e) {}

    // Update trigger function and add it to new tables
    await client.query(`
      CREATE OR REPLACE FUNCTION update_updated_at_column()
      RETURNS TRIGGER AS $$
      BEGIN
        NEW.updated_at = NOW();
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `);
    console.log('\nCreated trigger function');

    // Add triggers to tables that don't have them yet
    const tablesNeedingTrigger = ['exam_centers', 'exam_shifts', 'admission_forms', 'exam_schedules', 'invigilator_assignments', 'exam_question_papers', 'seb_configs', 'notifications', 'proctor_events'];

    for (const table of tablesNeedingTrigger) {
      try {
        await client.query(`
          DROP TRIGGER IF EXISTS update_${table}_updated_at ON ${table};
          CREATE TRIGGER update_${table}_updated_at
          BEFORE UPDATE ON ${table}
          FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()
        `);
        console.log(`  Added trigger to ${table}`);
      } catch(e) {
        // Trigger might not exist
      }
    }

    console.log('\n=== Done ===');
  } catch (err) {
    console.error('Error:', err.message);
  } finally {
    await client.end();
  }
}

run();