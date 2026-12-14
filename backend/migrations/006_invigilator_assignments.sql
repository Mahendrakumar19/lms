-- ============================================
-- 006: INVIGILATOR ASSIGNMENTS
-- Links invigilators to exam centers and shifts
-- ============================================

CREATE TABLE IF NOT EXISTS invigilator_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    exam_center_id UUID NOT NULL REFERENCES exam_centers(id) ON DELETE CASCADE,
    exam_shift_id UUID NOT NULL REFERENCES exam_shifts(id) ON DELETE CASCADE,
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