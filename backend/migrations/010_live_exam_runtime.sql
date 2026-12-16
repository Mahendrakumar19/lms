ALTER TABLE exam_schedules ADD COLUMN IF NOT EXISTS live_enabled BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS live_exam_papers (
  schedule_id VARCHAR(100) NOT NULL REFERENCES exam_schedules(id) ON DELETE CASCADE,
  quiz_id VARCHAR(100) NOT NULL REFERENCES quizzes(id),
  title TEXT NOT NULL,
  duration_minutes INT NOT NULL CHECK (duration_minutes > 0),
  passing_marks INT NOT NULL,
  show_results BOOLEAN NOT NULL,
  questions JSONB NOT NULL,
  PRIMARY KEY (schedule_id, quiz_id)
);
CREATE INDEX IF NOT EXISTS idx_live_exam_papers_quiz ON live_exam_papers (quiz_id);

CREATE TABLE IF NOT EXISTS live_exam_attempts (
  id UUID PRIMARY KEY,
  schedule_id VARCHAR(100) NOT NULL,
  quiz_id VARCHAR(100) NOT NULL,
  user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deadline TIMESTAMPTZ NOT NULL,
  saved_at TIMESTAMPTZ,
  last_seen_at TIMESTAMPTZ,
  revision INT NOT NULL DEFAULT 0,
  answers JSONB NOT NULL DEFAULT '{}',
  completed_at TIMESTAMPTZ,
  result JSONB,
  FOREIGN KEY (schedule_id, quiz_id) REFERENCES live_exam_papers (schedule_id, quiz_id) ON DELETE CASCADE,
  UNIQUE (schedule_id, quiz_id, user_id)
);

CREATE TABLE IF NOT EXISTS live_exam_proctor_events (
  attempt_id UUID NOT NULL REFERENCES live_exam_attempts (id) ON DELETE CASCADE,
  event_id UUID NOT NULL,
  kind VARCHAR(30) NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (attempt_id, event_id)
);
