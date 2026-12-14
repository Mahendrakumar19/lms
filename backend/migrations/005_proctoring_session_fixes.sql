-- ============================================
-- 005: PROCTORING SESSION FIXES
-- - exam_sessions was missing updated_at (UPDATEs from updateExamSession failed)
-- - add violation/warning counters so proctor events persist per session
-- ============================================

ALTER TABLE exam_sessions
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE exam_sessions
    ADD COLUMN IF NOT EXISTS violation_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE exam_sessions
    ADD COLUMN IF NOT EXISTS warning_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE exam_sessions
    ADD COLUMN IF NOT EXISTS last_event_at TIMESTAMPTZ;
