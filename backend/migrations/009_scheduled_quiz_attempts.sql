ALTER TABLE quiz_attempts ADD COLUMN IF NOT EXISTS exam_schedule_id VARCHAR(100);

CREATE UNIQUE INDEX IF NOT EXISTS idx_quiz_attempts_candidate_schedule
    ON quiz_attempts (user_id, quiz_id, exam_schedule_id)
    WHERE exam_schedule_id IS NOT NULL;
