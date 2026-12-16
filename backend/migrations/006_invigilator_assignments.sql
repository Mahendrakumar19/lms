-- ============================================
-- 006: INVIGILATOR ASSIGNMENTS
-- Links invigilators to exam centers and shifts
-- ============================================

ALTER TABLE users ADD COLUMN IF NOT EXISTS employee_id VARCHAR(50);

CREATE TABLE IF NOT EXISTS invigilator_assignments (
    id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    user_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    exam_center_id VARCHAR(100) NOT NULL REFERENCES exam_centers(id) ON DELETE CASCADE,
    exam_shift_id VARCHAR(100) NOT NULL REFERENCES exam_shifts(id) ON DELETE CASCADE,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_by VARCHAR(255) NOT NULL, -- User who created the assignment
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(user_id, exam_center_id, exam_shift_id)
);

CREATE INDEX IF NOT EXISTS idx_inv_assignments_user ON invigilator_assignments(user_id);
CREATE INDEX IF NOT EXISTS idx_inv_assignments_center ON invigilator_assignments(exam_center_id);
CREATE INDEX IF NOT EXISTS idx_inv_assignments_shift ON invigilator_assignments(exam_shift_id);
CREATE INDEX IF NOT EXISTS idx_inv_assignments_active ON invigilator_assignments(is_active);

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = to_regclass('invigilator_assignments') AND tgname = 'trg_inv_assignments_updated_at') THEN
        CREATE TRIGGER trg_inv_assignments_updated_at BEFORE UPDATE ON invigilator_assignments
            FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
    END IF;
END $$;
