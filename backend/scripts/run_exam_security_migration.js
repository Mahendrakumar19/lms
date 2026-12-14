const { Client } = require('pg');
const client = new Client({ connectionString: 'postgresql://postgres@127.0.0.1:5432/twelve_edu' });

// Simplified migration that creates only the tables and basic objects
const migrations = [
  // Tables to create
  `CREATE TABLE IF NOT EXISTS exam_question_papers (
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
  );`,

  `CREATE INDEX IF NOT EXISTS idx_exam_question_papers_exam ON exam_question_papers(exam_id, version DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_exam_question_papers_decryptable ON exam_question_papers(decryptable_after) WHERE decryptable_after IS NOT NULL;`,

  `CREATE TABLE IF NOT EXISTS seb_configs (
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
  );`,

  `CREATE INDEX IF NOT EXISTS idx_seb_configs_exam ON seb_configs(exam_id);`,
  `CREATE INDEX IF NOT EXISTS idx_seb_configs_center ON seb_configs(center_code);`,

  `CREATE TABLE IF NOT EXISTS proctor_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    attempt_id UUID NOT NULL,
    user_id UUID NOT NULL,
    exam_id UUID NOT NULL,
    event_type VARCHAR(50) NOT NULL,
    severity VARCHAR(10) NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical')),
    message TEXT NOT NULL,
    violation_count_at_event INTEGER,
    time_elapsed_seconds INTEGER,
    metadata JSONB,
    chain_hash VARCHAR(64) NOT NULL,
    previous_hash VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,

  `CREATE INDEX IF NOT EXISTS idx_proctor_audit_attempt ON proctor_audit_logs(attempt_id, created_at);`,
  `CREATE INDEX IF NOT EXISTS idx_proctor_audit_exam ON proctor_audit_logs(exam_id, created_at DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_proctor_audit_violations ON proctor_audit_logs(event_type, severity) WHERE event_type IN ('violation', 'auto_submit');`,

  `CREATE TABLE IF NOT EXISTS exam_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    attempt_id UUID NOT NULL UNIQUE,
    user_id UUID NOT NULL,
    exam_id UUID NOT NULL,
    fingerprint_hash VARCHAR(64) NOT NULL,
    user_agent TEXT NOT NULL,
    screen_resolution VARCHAR(20),
    timezone VARCHAR(50),
    language VARCHAR(10),
    seb_client_hash VARCHAR(64),
    seb_browser_exam_key VARCHAR(100),
    seb_validated BOOLEAN NOT NULL DEFAULT false,
    ip_address VARCHAR(50),
    ip_country VARCHAR(2),
    ip_region VARCHAR(50),
    is_vpn BOOLEAN DEFAULT false,
    is_proxy BOOLEAN DEFAULT false,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ended_at TIMESTAMPTZ,
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'terminated', 'abandoned')),
    termination_reason VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,

  `CREATE INDEX IF NOT EXISTS idx_exam_sessions_user ON exam_sessions(user_id, exam_id);`,
  `CREATE INDEX IF NOT EXISTS idx_exam_sessions_attempt ON exam_sessions(attempt_id);`
];

// System settings inserts
const settingsInserts = [
  `INSERT INTO system_settings (key, value, value_type, category, label, description) VALUES
    ('exam.security.question_encryption.enabled', 'false', 'boolean', 'exam', 'Question Paper Encryption', 'Encrypt question papers at rest with AES-256-GCM')
    ON CONFLICT (key) DO NOTHING;`,

  `INSERT INTO system_settings (key, value, value_type, category, label, description) VALUES
    ('exam.security.question_encryption.kms_key_id', '""', 'string', 'exam', 'KMS Key ID', 'AWS KMS / HashiCorp Vault key ID')
    ON CONFLICT (key) DO NOTHING;`,

  `INSERT INTO system_settings (key, value, value_type, category, label, description) VALUES
    ('exam.security.seb.enabled', 'false', 'boolean', 'exam', 'Safe Exam Browser', 'Require SEB client for exam access')
    ON CONFLICT (key) DO NOTHING;`,

  `INSERT INTO system_settings (key, value, value_type, category, label, description) VALUES
    ('exam.proctoring.force_camera', 'true', 'boolean', 'exam', 'Force Camera On', 'Block exam start if camera access denied')
    ON CONFLICT (key) DO NOTHING;`,

  `INSERT INTO system_settings (key, value, value_type, category, label, description) VALUES
    ('exam.security.session_binding.enabled', 'false', 'boolean', 'exam', 'Device Session Binding', 'Bind exam attempt to device fingerprint')
    ON CONFLICT (key) DO NOTHING;`,

  `INSERT INTO system_settings (key, value, value_type, category, label, description) VALUES
    ('exam.security.block_vpn', 'false', 'boolean', 'exam', 'Block VPN/Proxy', 'Reject connections from known VPN/proxy IPs')
    ON CONFLICT (key) DO NOTHING;`,

  `INSERT INTO system_settings (key, value, value_type, category, label, description) VALUES
    ('exam.security.allowed_countries', '["IN"]', 'json', 'exam', 'Allowed Countries', 'ISO country codes allowed for exam access')
    ON CONFLICT (key) DO NOTHING;`
];

async function run() {
  try {
    await client.connect();
    console.log('Connected to PostgreSQL.\n');

    // Create tables
    console.log('=== Creating exam security tables ===');
    for (const stmt of migrations) {
      try {
        await client.query(stmt);
        console.log('  OK:', stmt.substring(0, 60) + '...');
      } catch (err) {
        console.error('  ERROR:', err.message);
      }
    }

    // Insert settings
    console.log('\n=== Inserting security settings ===');
    for (const stmt of settingsInserts) {
      try {
        await client.query(stmt);
        console.log('  OK:', stmt.substring(0, 80) + '...');
      } catch (err) {
        console.error('  ERROR:', err.message);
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