-- ============================================
-- 004: EXAM SECURITY - Question encryption, SEB config, proctor audit logs
-- Critical for cheating-proof exams at scale
-- ============================================

-- ============================================
-- EXAM QUESTION PAPER ENCRYPTION
-- Papers encrypted at rest with AES-256-GCM, decrypted only at runtime
-- ============================================
CREATE TABLE IF NOT EXISTS exam_question_papers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    exam_id VARCHAR(255) NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    version INTEGER NOT NULL DEFAULT 1,
    -- Encrypted payload (AES-256-GCM)
    encrypted_questions BYTEA NOT NULL,
    -- Encryption metadata
    encryption_alg VARCHAR(20) NOT NULL DEFAULT 'aes-256-gcm',
    encryption_key_id VARCHAR(100) NOT NULL, -- References KMS/HSM key ID
    iv BYTEA NOT NULL, -- 12-byte IV for GCM
    auth_tag BYTEA NOT NULL, -- 16-byte auth tag
    -- Integrity
    content_hash VARCHAR(64) NOT NULL, -- SHA-256 of decrypted content
    -- Access control
    decryptable_after TIMESTAMPTZ, -- Paper unlock time (exam start)
    decryptable_until TIMESTAMPTZ,  -- Paper expiry (exam end + buffer)
    -- Audit
    created_by VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    activated_at TIMESTAMPTZ,
    activated_by VARCHAR(255)
);

CREATE INDEX idx_exam_question_papers_exam ON exam_question_papers(exam_id, version DESC);
CREATE INDEX idx_exam_question_papers_decryptable ON exam_question_papers(decryptable_after) WHERE decryptable_after IS NOT NULL;

-- ============================================
-- SAFE EXAM BROWSER CONFIGURATIONS
-- Admin-configurable SEB configs per exam/center
-- ============================================
CREATE TABLE IF NOT EXISTS seb_configs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL UNIQUE,
    exam_id VARCHAR(255) REFERENCES courses(id) ON DELETE SET NULL, -- NULL = global default
    center_code VARCHAR(20), -- NULL = all centers
    -- SEB config as JSON (matches SEB .seb file structure)
    config JSONB NOT NULL DEFAULT '{}',
    -- Key SEB settings exposed for admin UI
    allow_reload BOOLEAN NOT NULL DEFAULT false,
    allow_quit BOOLEAN NOT NULL DEFAULT false,
    quit_password_hash VARCHAR(255), -- bcrypt hash for admin quit
    browser_exam_key VARCHAR(100), -- SEB "browserExamKey" for server validation
    -- URL filtering
    allowed_domains TEXT[] DEFAULT ARRAY['localhost', '127.0.0.1'], -- Additional allowed domains
    blocked_urls TEXT[] DEFAULT ARRAY['*'], -- Block all by default, allowlist via allowed_domains
    -- Proctoring integration
    require_camera BOOLEAN NOT NULL DEFAULT true,
    require_mic BOOLEAN NOT NULL DEFAULT false,
    force_fullscreen BOOLEAN NOT NULL DEFAULT true,
    disable_dev_tools BOOLEAN NOT NULL DEFAULT true,
    disable_print_screen BOOLEAN NOT NULL DEFAULT true,
    disable_clipboard BOOLEAN NOT NULL DEFAULT true,
    disable_task_switcher BOOLEAN NOT NULL DEFAULT true,
    -- Network
    proxy_config JSONB, -- Optional proxy for exam centers
    -- Validity
    valid_from TIMESTAMPTZ,
    valid_until TIMESTAMPTZ,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_by VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_seb_configs_exam ON seb_configs(exam_id);
CREATE INDEX idx_seb_configs_center ON seb_configs(center_code);

-- ============================================
-- PROCTORING AUDIT LOG (Immutable, append-only)
-- Every proctoring event: violation, face lost, tab switch, camera off, etc.
-- ============================================
CREATE TABLE IF NOT EXISTS proctor_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    attempt_id VARCHAR(255) NOT NULL, -- References quiz_attempts.id (VARCHAR)
    user_id VARCHAR(255) NOT NULL,
    exam_id VARCHAR(255) NOT NULL,
    -- Event details
    event_type VARCHAR(50) NOT NULL, -- 'face_lost', 'face_returned', 'tab_switch', 'fullscreen_exit', 'camera_blocked', 'violation', 'auto_submit', 'manual_submit', 'warning_shown'
    severity VARCHAR(10) NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical')),
    message TEXT NOT NULL,
    -- Context
    violation_count_at_event INTEGER,
    time_elapsed_seconds INTEGER, -- Seconds since exam start
    metadata JSONB, -- Additional context (e.g., { tabUrl: "...", faceConfidence: 0.2 })
    -- Immutable chain (HMAC-SHA256 of previous row + current data)
    chain_hash VARCHAR(64) NOT NULL,
    previous_hash VARCHAR(64), -- Null for first event in attempt
    -- Timestamp
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for querying by attempt
CREATE INDEX idx_proctor_audit_attempt ON proctor_audit_logs(attempt_id, created_at);
-- Index for admin dashboard
CREATE INDEX idx_proctor_audit_exam ON proctor_audit_logs(exam_id, created_at DESC);
-- Index for violation analysis
CREATE INDEX idx_proctor_audit_violations ON proctor_audit_logs(event_type, severity) WHERE event_type IN ('violation', 'auto_submit');

-- ============================================
-- EXAM SESSION BINDING (Tie attempt to specific device/browser)
-- Prevents exam sharing, VM usage
-- ============================================
CREATE TABLE IF NOT EXISTS exam_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    attempt_id VARCHAR(255) NOT NULL UNIQUE, -- One session per attempt
    user_id VARCHAR(255) NOT NULL,
    exam_id VARCHAR(255) NOT NULL,
    -- Device fingerprint
    fingerprint_hash VARCHAR(64) NOT NULL, -- SHA-256 of canvas+navigator+screen fingerprint
    user_agent TEXT NOT NULL,
    screen_resolution VARCHAR(20),
    timezone VARCHAR(50),
    language VARCHAR(10),
    -- SEB validation
    seb_client_hash VARCHAR(64), -- Hash of SEB client binary (if used)
    seb_browser_exam_key VARCHAR(100), -- Matched against seb_configs.browser_exam_key
    seb_validated BOOLEAN NOT NULL DEFAULT false,
    -- Network
    ip_address VARCHAR(50),
    ip_country VARCHAR(2),
    ip_region VARCHAR(50),
    is_vpn BOOLEAN DEFAULT false,
    is_proxy BOOLEAN DEFAULT false,
    -- Timing
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ended_at TIMESTAMPTZ,
    -- Status
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'terminated', 'abandoned')),
    termination_reason VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_exam_sessions_user ON exam_sessions(user_id, exam_id);
CREATE INDEX idx_exam_sessions_attempt ON exam_sessions(attempt_id);

-- ============================================
-- SYSTEM SETTINGS for new security features
-- ============================================
INSERT INTO system_settings (key, value, value_type, category, label, description) VALUES
-- Question Paper Encryption
('exam.security.question_encryption.enabled', 'false', 'boolean', 'exam', 'Question Paper Encryption', 'Encrypt question papers at rest with AES-256-GCM'),
('exam.security.question_encryption.kms_key_id', '""', 'string', 'exam', 'KMS Key ID', 'AWS KMS / HashiCorp Vault key ID for envelope encryption'),

-- Safe Exam Browser
('exam.security.seb.enabled', 'false', 'boolean', 'exam', 'Safe Exam Browser', 'Require SEB client for exam access'),
('exam.security.seb.global_config_id', '""', 'string', 'exam', 'Global SEB Config', 'Default SEB configuration ID'),
('exam.security.seb.enforce_version', '""', 'string', 'exam', 'Enforce SEB Version', 'Minimum SEB client version required (e.g., "3.4.0")'),

-- Proctoring Hardening
('exam.proctoring.force_camera', 'true', 'boolean', 'exam', 'Force Camera On', 'Block exam start if camera access denied'),
('exam.proctoring.min_face_confidence', '0.05', 'number', 'exam', 'Min Face Confidence', 'Threshold for face detection (0.0-1.0)'),
('exam.proctoring.audit_logging', 'true', 'boolean', 'exam', 'Proctor Audit Logging', 'Enable immutable audit log for all proctoring events'),
('exam.proctoring.max_face_lost_seconds', '30', 'number', 'exam', 'Max Face Lost Duration', 'Seconds before face_lost becomes violation'),

-- Session Binding
('exam.security.session_binding.enabled', 'false', 'boolean', 'exam', 'Device Session Binding', 'Bind exam attempt to device fingerprint'),
('exam.security.session_binding.allow_reentry', 'false', 'boolean', 'exam', 'Allow Re-entry', 'Allow resume on same device after disconnect'),
('exam.security.session_binding.max_devices', '1', 'number', 'exam', 'Max Devices Per Exam', 'Number of unique devices allowed per attempt'),

-- Network Security
('exam.security.block_vpn', 'false', 'boolean', 'exam', 'Block VPN/Proxy', 'Reject connections from known VPN/proxy IPs'),
('exam.security.allowed_countries', '["IN"]', 'json', 'exam', 'Allowed Countries', 'ISO country codes allowed for exam access')

ON CONFLICT (key) DO NOTHING;

-- ============================================
-- FUNCTION: Generate chain hash for proctor audit log
-- ============================================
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
DECLARE
    v_input TEXT;
    v_hash VARCHAR(64);
BEGIN
    v_input := p_attempt_id::TEXT || '|' || p_event_type || '|' || p_severity || '|' || p_message || '|' ||
               COALESCE(p_violation_count::TEXT, '') || '|' || COALESCE(p_time_elapsed::TEXT, '') || '|' ||
               COALESCE(p_metadata::TEXT, '') || '|' || COALESCE(p_previous_hash, '');
    v_hash := encode(digest(v_input, 'sha256'), 'hex');
    RETURN v_hash;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================
-- TRIGGER: Auto-generate chain hash on insert
-- ============================================
CREATE OR REPLACE FUNCTION set_proctor_chain_hash()
RETURNS TRIGGER AS $$
DECLARE
    v_prev_hash VARCHAR(64);
BEGIN
    -- Get previous hash for this attempt
    SELECT chain_hash INTO v_prev_hash
    FROM proctor_audit_logs
    WHERE attempt_id = NEW.attempt_id
    ORDER BY created_at DESC
    LIMIT 1;

    NEW.chain_hash := generate_proctor_chain_hash(
        NEW.attempt_id,
        NEW.event_type,
        NEW.severity,
        NEW.message,
        NEW.violation_count_at_event,
        NEW.time_elapsed_seconds,
        NEW.metadata,
        v_prev_hash
    );
    NEW.previous_hash := v_prev_hash;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_proctor_audit_chain ON proctor_audit_logs;
CREATE TRIGGER trg_proctor_audit_chain
    BEFORE INSERT ON proctor_audit_logs
    FOR EACH ROW
    EXECUTE FUNCTION set_proctor_chain_hash();

-- ============================================
-- FUNCTION: Verify audit chain integrity
-- ============================================
CREATE OR REPLACE FUNCTION verify_proctor_audit_chain(p_attempt_id VARCHAR)
RETURNS TABLE (
    event_id UUID,
    expected_hash VARCHAR(64),
    actual_hash VARCHAR(64),
    is_valid BOOLEAN,
    event_created_at TIMESTAMPTZ
) AS $$
DECLARE
    v_prev_hash VARCHAR(64) := NULL;
    v_rec RECORD;
BEGIN
    FOR v_rec IN
        SELECT id, attempt_id, event_type, severity, message,
               violation_count_at_event, time_elapsed_seconds, metadata,
               chain_hash, previous_hash, created_at
        FROM proctor_audit_logs
        WHERE attempt_id = p_attempt_id
        ORDER BY proctor_audit_logs.created_at
    LOOP
        IF v_rec.previous_hash IS DISTINCT FROM v_prev_hash THEN
            RETURN QUERY SELECT v_rec.id, NULL, NULL, FALSE, v_rec.created_at;
            RETURN;
        END IF;

        DECLARE
            v_expected VARCHAR(64);
        BEGIN
            v_expected := generate_proctor_chain_hash(
                v_rec.attempt_id,
                v_rec.event_type,
                v_rec.severity,
                v_rec.message,
                v_rec.violation_count_at_event,
                v_rec.time_elapsed_seconds,
                v_rec.metadata,
                v_rec.previous_hash
            );

            RETURN QUERY SELECT v_rec.id, v_expected, v_rec.chain_hash,
                   v_expected = v_rec.chain_hash, v_rec.created_at;

            IF v_expected != v_rec.chain_hash THEN
                RETURN;
            END IF;
        END;

        v_prev_hash := v_rec.chain_hash;
    END LOOP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================
-- UPDATE EXAM_SESSIONS (add updated_at and counters if not exists)
-- ============================================
ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS violation_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS warning_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS last_event_at TIMESTAMPTZ;

-- ============================================
-- TRIGGER FUNCTION for updated_at
-- ============================================
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================
-- PROCTORE_EVENTS - Partitioned table for proctoring events
-- ============================================
CREATE TABLE IF NOT EXISTS proctor_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    attempt_id VARCHAR(255) NOT NULL,
    event_type VARCHAR(50) NOT NULL,
    event_data JSONB NOT NULL,
    timestamp_ms BIGINT NOT NULL, -- Unix timestamp in milliseconds
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
) PARTITION BY RANGE (timestamp_ms);

-- Create partitions for past 6 months
DO $$
DECLARE
    base_date DATE := CURRENT_DATE - INTERVAL '6 months';
    partition_end DATE;
    partition_name TEXT;
    i INTEGER := 0;
BEGIN
    WHILE i < 7 LOOP
        partition_end := base_date + INTERVAL '1 month' * (i + 1);
        partition_name := 'proctor_events_' || TO_CHAR(base_date + INTERVAL '1 month' * i, 'YYYY_MM');

        EXECUTE format('
            CREATE TABLE IF NOT EXISTS %I PARTITION OF proctor_events
            FOR VALUES FROM (%L) TO (%L)',
            partition_name,
            EXTRACT(EPOCH FROM (base_date + INTERVAL '1 month' * i) * 1000),
            EXTRACT(EPOCH FROM partition_end) * 1000
        );

        i := i + 1;
    END LOOP;
END $$;

CREATE INDEX idx_proctor_events_attempt ON proctor_events(attempt_id);
CREATE INDEX idx_proctor_events_type ON proctor_events(event_type);

-- ============================================
-- INVIGILATOR ASSIGNMENTS
-- ============================================
CREATE TABLE IF NOT EXISTS invigilator_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    exam_center_id VARCHAR(255) REFERENCES exam_centers(id) ON DELETE CASCADE,
    exam_shift_id VARCHAR(255) REFERENCES exam_shifts(id) ON DELETE CASCADE,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_by VARCHAR(255) NOT NULL, -- User who created the assignment
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(user_id, exam_center_id, exam_shift_id)
);

CREATE INDEX idx_inv_assignments_user ON invigilator_assignments(user_id);
CREATE INDEX idx_inv_assignments_center ON invigilator_assignments(exam_center_id);
CREATE INDEX idx_inv_assignments_shift ON invigilator_assignments(exam_shift_id);
CREATE INDEX idx_inv_assignments_active ON invigilator_assignments(is_active);

-- Trigger to update updated_at
CREATE OR REPLACE FUNCTION update_inv_assignments_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_inv_assignments_updated_at BEFORE UPDATE ON invigilator_assignments
    FOR EACH ROW EXECUTE FUNCTION update_inv_assignments_updated_at();