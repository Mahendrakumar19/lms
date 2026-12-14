-- ============================================
-- 004: EXAM SECURITY - Apply remaining changes (idempotent)
-- ============================================

-- Exam Question Papers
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
);

CREATE INDEX IF NOT EXISTS idx_exam_question_papers_exam ON exam_question_papers(exam_id, version DESC);

-- SEB Configs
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
);

CREATE INDEX IF NOT EXISTS idx_seb_configs_exam ON seb_configs(exam_id);
CREATE INDEX IF NOT EXISTS idx_seb_configs_center ON seb_configs(center_code);

-- System settings for security features (upsert)
INSERT INTO system_settings (key, value, value_type, category, label, description) VALUES
('exam.security.question_encryption.enabled', 'false', 'boolean', 'exam', 'Question Paper Encryption', 'Encrypt question papers at rest with AES-256-GCM'),
('exam.security.question_encryption.kms_key_id', '""', 'string', 'exam', 'KMS Key ID', 'AWS KMS / HashiCorp Vault key ID for envelope encryption'),
('exam.security.seb.enabled', 'false', 'boolean', 'exam', 'Safe Exam Browser', 'Require SEB client for exam access'),
('exam.security.seb.global_config_id', '""', 'string', 'exam', 'Global SEB Config', 'Default SEB configuration ID'),
('exam.security.seb.enforce_version', '""', 'string', 'exam', 'Enforce SEB Version', 'Minimum SEB client version required'),
('exam.proctoring.force_camera', 'true', 'boolean', 'exam', 'Force Camera On', 'Block exam start if camera access denied'),
('exam.proctoring.min_face_confidence', '0.05', 'number', 'exam', 'Min Face Confidence', 'Threshold for face detection'),
('exam.proctoring.audit_logging', 'true', 'boolean', 'exam', 'Proctor Audit Logging', 'Enable immutable audit log for all proctoring events'),
('exam.proctoring.max_face_lost_seconds', '30', 'number', 'exam', 'Max Face Lost Duration', 'Seconds before face_lost becomes violation'),
('exam.security.session_binding.enabled', 'false', 'boolean', 'exam', 'Device Session Binding', 'Bind exam attempt to device fingerprint'),
('exam.security.session_binding.allow_reentry', 'false', 'boolean', 'exam', 'Allow Re-entry', 'Allow resume on same device after disconnect'),
('exam.security.session_binding.max_devices', '1', 'number', 'exam', 'Max Devices Per Exam', 'Number of unique devices allowed per attempt'),
('exam.security.block_vpn', 'false', 'boolean', 'exam', 'Block VPN/Proxy', 'Reject connections from known VPN/proxy IPs'),
('exam.security.allowed_countries', '["IN"]', 'json', 'exam', 'Allowed Countries', 'ISO country codes allowed for exam access')
ON CONFLICT (key) DO NOTHING;

-- Trigger function for updated_at (create if not exists)
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Exam sessions - add missing columns
ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS violation_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS warning_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS last_event_at TIMESTAMPTZ;

-- Proctor events partitioned table
CREATE TABLE IF NOT EXISTS proctor_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    attempt_id VARCHAR(255) NOT NULL,
    event_type VARCHAR(50) NOT NULL,
    event_data JSONB NOT NULL,
    timestamp_ms BIGINT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
) PARTITION BY RANGE (timestamp_ms);

-- Create current month partition
CREATE TABLE IF NOT EXISTS proctor_events_current PARTITION OF proctor_events
FOR VALUES FROM (EXTRACT(EPOCH FROM DATE_TRUNC('month', CURRENT_DATE)) * 1000)
TO (EXTRACT(EPOCH FROM DATE_TRUNC('month', CURRENT_DATE + INTERVAL '1 month')) * 1000);

CREATE INDEX IF NOT EXISTS idx_proctor_events_attempt ON proctor_events(attempt_id);
CREATE INDEX IF NOT EXISTS idx_proctor_events_type ON proctor_events(event_type);

-- Invigilator assignments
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
);

CREATE INDEX IF NOT EXISTS idx_inv_assignments_user ON invigilator_assignments(user_id);
CREATE INDEX IF NOT EXISTS idx_inv_assignments_center ON invigilator_assignments(exam_center_id);
CREATE INDEX IF NOT EXISTS idx_inv_assignments_shift ON invigilator_assignments(exam_shift_id);
CREATE INDEX IF NOT EXISTS idx_inv_assignments_active ON invigilator_assignments(is_active);

-- Trigger for invigilator_assignments
CREATE OR REPLACE FUNCTION update_inv_assignments_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_inv_assignments_updated_at ON invigilator_assignments;
CREATE TRIGGER trg_inv_assignments_updated_at BEFORE UPDATE ON invigilator_assignments
    FOR EACH ROW EXECUTE FUNCTION update_inv_assignments_updated_at();