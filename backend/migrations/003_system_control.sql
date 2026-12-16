-- ============================================
-- 003: SYSTEM CONTROL - Admin-driven settings, toggles & error logs
-- All system behavior controllable from admin panel without code change
-- ============================================

-- ============================================
-- SYSTEM SETTINGS (key-value store with metadata)
-- ============================================
CREATE TABLE IF NOT EXISTS system_settings (
    key VARCHAR(100) PRIMARY KEY,
    value JSONB NOT NULL,
    value_type VARCHAR(20) NOT NULL DEFAULT 'boolean' CHECK (value_type IN ('boolean', 'number', 'string', 'json')),
    category VARCHAR(50) NOT NULL DEFAULT 'general',
    label VARCHAR(255) NOT NULL,
    description TEXT,
    is_sensitive BOOLEAN NOT NULL DEFAULT false,
    updated_by VARCHAR(255),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_system_settings_category ON system_settings(category);

-- ============================================
-- ERROR LOGS (captured system errors for admin visibility)
-- ============================================
CREATE TABLE IF NOT EXISTS error_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    level VARCHAR(10) NOT NULL DEFAULT 'error' CHECK (level IN ('debug', 'info', 'warn', 'error', 'fatal')),
    source VARCHAR(100) NOT NULL,            -- 'backend', 'frontend', 'admin', 'proctor'
    context VARCHAR(255),                     -- route/component where it occurred
    message TEXT NOT NULL,
    stack TEXT,
    metadata JSONB,
    user_id UUID,
    resolved BOOLEAN NOT NULL DEFAULT false,
    resolved_by VARCHAR(255),
    resolved_at TIMESTAMPTZ,
    resolution_note TEXT,
    occurrence_count INTEGER NOT NULL DEFAULT 1,
    first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_error_logs_level ON error_logs(level, resolved);
CREATE INDEX IF NOT EXISTS idx_error_logs_created ON error_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_error_logs_source ON error_logs(source);

-- ============================================
-- AUDIT LOG (every admin action recorded)
-- ============================================
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id VARCHAR(255) NOT NULL,
    actor_email VARCHAR(255),
    action VARCHAR(100) NOT NULL,
    entity_type VARCHAR(50),
    entity_id VARCHAR(255),
    old_value JSONB,
    new_value JSONB,
    ip_address VARCHAR(50),
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs(actor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);

-- ============================================
-- SEED DEFAULT SETTINGS
-- ============================================
INSERT INTO system_settings (key, value, value_type, category, label, description) VALUES
-- Registration & Access
('registration.enabled', 'true', 'boolean', 'access', 'New Registrations', 'Allow new student sign-ups'),
('registration.require_otp', 'true', 'boolean', 'access', 'Require OTP Verification', 'Force email OTP verification before login'),
('maintenance.mode', 'false', 'boolean', 'access', 'Maintenance Mode', 'Show maintenance banner and block student portal'),

-- Exam Controls
('exam.enabled', 'true', 'boolean', 'exam', 'Exam System', 'Master switch for exam module'),
('exam.proctoring.enabled', 'true', 'boolean', 'exam', 'Camera Proctoring', 'Require camera & face detection during exams'),
('exam.proctoring.auto_submit_violations', '3', 'number', 'exam', 'Auto-Submit Violation Limit', 'Number of violations before auto-submit'),
('exam.proctoring.warn_before_submit', 'true', 'boolean', 'exam', 'Warn Before Auto-Submit', 'Show a final warning before auto-submitting'),
('exam.max_tab_switches', '5', 'number', 'exam', 'Max Tab Switches', 'Maximum tab switches allowed before violation'),
('exam.result.immediate', 'true', 'boolean', 'exam', 'Immediate Result Declaration', 'Show result instantly after submit'),
('exam.allow_reattempt', 'false', 'boolean', 'exam', 'Allow Re-attempts', 'Students can retake submitted exams'),

-- Payments
('payments.enabled', 'true', 'boolean', 'payments', 'Payment Gateway', 'Master switch for payments/fees'),
('payments.test_mode', 'true', 'boolean', 'payments', 'Test Mode', 'Use Razorpay test keys'),

-- Admissions
('admission.forms_open', 'true', 'boolean', 'admission', 'Admission Forms', 'Accept new admission form submissions'),
('admission.counseling.enabled', 'true', 'boolean', 'admission', 'Counseling Module', 'Enable counseling choice-filling & allotment'),
('admission.center_allotment.auto', 'true', 'boolean', 'admission', 'Auto Center Allotment', 'Automatically allot exam centers on admit card generation'),

-- System / Support
('support.contact_email', '"support@twelveedu.com"'::jsonb, 'string', 'system', 'Support Email', 'Shown to students when errors occur'),
('support.contact_phone', '"+91-612-XXXX-XXXX"'::jsonb, 'string', 'system', 'Support Phone', 'Helpline number shown on error pages'),
('system.error_alerts.enabled', 'true'::jsonb, 'boolean', 'system', 'Error Alerts', 'Notify admin dashboard when new errors arrive')
ON CONFLICT (key) DO NOTHING;

-- Bihar-specific settings
INSERT INTO system_settings (key, value, value_type, category, label, description) VALUES
('admission.center_allotment.offline_mode', 'false', 'boolean', 'admission', 'Offline Mode (Bihar Only)', 'Restrict center allotment to Bihar centers only for offline exams'),
('admission.center_allotment.offline_centers', '["PATNA01","PATNA02","BGEL01","GAUA01","MUZF01","RCHG01","BUXA01","SAHI01","KHEJ01","DHAN01","BARA01","JAUH01"]', 'json', 'admission', 'Offline Mode Centers', 'List of center codes allowed in offline mode (Bihar centers)'),
('admission.center_allotment.strategy', '"preference_first"', 'string', 'admission', 'Allotment Strategy', 'Strategy for auto center allotment: preference_first | nearest | capacity_balanced')
ON CONFLICT (key) DO NOTHING;
