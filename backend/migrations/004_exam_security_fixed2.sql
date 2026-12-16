-- ============================================
-- 004: EXAM SECURITY - Apply remaining changes (idempotent)
-- ============================================

-- Exam Question Papers
CREATE TABLE IF NOT EXISTS exam_question_papers (
    id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::text,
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
    id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::text,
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

-- Device binding: one session per attempt
CREATE TABLE IF NOT EXISTS exam_sessions (
    id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    attempt_id VARCHAR(100) NOT NULL UNIQUE,
    user_id VARCHAR(100) NOT NULL,
    exam_id VARCHAR(100) NOT NULL,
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
);

CREATE INDEX IF NOT EXISTS idx_exam_sessions_user ON exam_sessions(user_id, exam_id);

-- Proctoring audit log. Each row carries the hash of the previous row of the same attempt,
-- so a changed or removed row can be detected. attempt_id has no foreign key because
-- broadcasts are logged under a marker instead of an attempt.
CREATE TABLE IF NOT EXISTS proctor_audit_logs (
    id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    attempt_id VARCHAR(100) NOT NULL,
    user_id VARCHAR(100) NOT NULL,
    exam_id VARCHAR(100) NOT NULL,
    event_type VARCHAR(50) NOT NULL,
    severity VARCHAR(10) NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical')),
    message TEXT NOT NULL,
    violation_count_at_event INTEGER,
    time_elapsed_seconds INTEGER,
    metadata JSONB,
    chain_hash VARCHAR(64) NOT NULL,
    previous_hash VARCHAR(64),
    seq INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (attempt_id, seq)
);

CREATE INDEX IF NOT EXISTS idx_proctor_audit_exam ON proctor_audit_logs(exam_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_proctor_audit_violations ON proctor_audit_logs(event_type, severity) WHERE event_type IN ('violation', 'auto_submit');

CREATE OR REPLACE FUNCTION generate_proctor_chain_hash(
    p_attempt_id VARCHAR,
    p_event_type VARCHAR,
    p_severity VARCHAR,
    p_message TEXT,
    p_violation_count INTEGER,
    p_time_elapsed INTEGER,
    p_metadata JSONB,
    p_previous_hash VARCHAR
) RETURNS VARCHAR AS $$
    SELECT encode(sha256(convert_to(
        p_attempt_id || '|' || p_event_type || '|' || p_severity || '|' || p_message || '|' ||
        COALESCE(p_violation_count::TEXT, '') || '|' || COALESCE(p_time_elapsed::TEXT, '') || '|' ||
        COALESCE(p_metadata::TEXT, '') || '|' || COALESCE(p_previous_hash, ''), 'UTF8')), 'hex');
$$ LANGUAGE sql;

CREATE OR REPLACE FUNCTION set_proctor_chain_hash()
RETURNS TRIGGER AS $$
DECLARE
    v_prev RECORD;
BEGIN
    -- Events of one attempt are chained one at a time; seq keeps their order when timestamps are equal
    PERFORM pg_advisory_xact_lock(hashtext('proctor_audit:' || NEW.attempt_id));

    SELECT chain_hash, seq INTO v_prev
    FROM proctor_audit_logs
    WHERE attempt_id = NEW.attempt_id
    ORDER BY seq DESC
    LIMIT 1;

    NEW.seq := COALESCE(v_prev.seq, 0) + 1;
    NEW.previous_hash := v_prev.chain_hash;
    NEW.chain_hash := generate_proctor_chain_hash(
        NEW.attempt_id, NEW.event_type, NEW.severity, NEW.message,
        NEW.violation_count_at_event, NEW.time_elapsed_seconds, NEW.metadata, NEW.previous_hash
    );
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = to_regclass('proctor_audit_logs') AND tgname = 'trg_proctor_audit_chain') THEN
        CREATE TRIGGER trg_proctor_audit_chain BEFORE INSERT ON proctor_audit_logs
            FOR EACH ROW EXECUTE FUNCTION set_proctor_chain_hash();
    END IF;
END $$;

-- One row per event; is_valid is false where a row was changed or its predecessor is missing
CREATE OR REPLACE FUNCTION verify_proctor_audit_chain(p_attempt_id VARCHAR)
RETURNS TABLE (
    event_id VARCHAR,
    expected_hash VARCHAR,
    actual_hash VARCHAR,
    is_valid BOOLEAN,
    event_created_at TIMESTAMPTZ
) AS $$
    SELECT e.id, e.expected, e.chain_hash,
           e.expected = e.chain_hash AND e.previous_hash IS NOT DISTINCT FROM e.prior AND e.seq = e.position,
           e.created_at
    FROM (
        SELECT l.*,
               LAG(l.chain_hash) OVER w AS prior,
               ROW_NUMBER() OVER w AS position,
               generate_proctor_chain_hash(l.attempt_id, l.event_type, l.severity, l.message,
                   l.violation_count_at_event, l.time_elapsed_seconds, l.metadata, l.previous_hash) AS expected
        FROM proctor_audit_logs l
        WHERE l.attempt_id = p_attempt_id
        WINDOW w AS (ORDER BY l.seq)
    ) e
    ORDER BY e.seq;
$$ LANGUAGE sql STABLE;
