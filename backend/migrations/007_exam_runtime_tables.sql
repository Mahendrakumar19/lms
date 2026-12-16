-- Tables the quiz, exam-schedule and course-chat APIs read and write, but which no working migration created:
-- 001 declares them with UUID keys, while schema.prisma (the live schema) uses VARCHAR ids.
-- Additive and repeatable: nothing is dropped or rewritten.
-- None of them stores organization_id. A row belongs to the organization of its course (see services/tenant.ts).

CREATE TABLE IF NOT EXISTS quiz_attempts (
    id                 VARCHAR(100) PRIMARY KEY,
    user_id            VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    quiz_id            VARCHAR(100) NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
    course_id          VARCHAR(100) REFERENCES courses(id) ON DELETE CASCADE,
    exam_session_id    VARCHAR(100),
    score              NUMERIC(8,2) NOT NULL DEFAULT 0,
    total_marks        NUMERIC(8,2) NOT NULL DEFAULT 0,
    percentage         DOUBLE PRECISION,
    passed             BOOLEAN NOT NULL DEFAULT false,
    correct_answers    INTEGER,
    wrong_answers      INTEGER,
    unanswered         INTEGER,
    time_spent_seconds INTEGER NOT NULL DEFAULT 0,
    answers            JSONB NOT NULL DEFAULT '[]'::jsonb,
    proctor_data       JSONB,
    status             VARCHAR(20) NOT NULL DEFAULT 'completed',
    started_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at       TIMESTAMPTZ,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_quiz_attempts_user_quiz ON quiz_attempts(user_id, quiz_id);
CREATE INDEX IF NOT EXISTS idx_quiz_attempts_quiz ON quiz_attempts(quiz_id, completed_at DESC);

CREATE TABLE IF NOT EXISTS exam_schedules (
    id           VARCHAR(100) PRIMARY KEY,
    course_id    VARCHAR(100) NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    title        VARCHAR(255),
    description  TEXT,
    start_date   TIMESTAMPTZ,
    end_date     TIMESTAMPTZ,
    quiz_ids     TEXT[] NOT NULL DEFAULT '{}',
    instructions TEXT,
    is_active    BOOLEAN NOT NULL DEFAULT true,
    created_by   VARCHAR(100),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_exam_schedules_course ON exam_schedules(course_id, start_date DESC);

CREATE TABLE IF NOT EXISTS chat_messages (
    id           VARCHAR(100) PRIMARY KEY,
    course_id    VARCHAR(100) NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    user_id      VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    message      TEXT NOT NULL,
    message_type VARCHAR(20) NOT NULL DEFAULT 'text',
    file_url     TEXT,
    file_name    VARCHAR(255),
    file_size    BIGINT,
    reply_to     VARCHAR(100) REFERENCES chat_messages(id) ON DELETE SET NULL,
    is_deleted   BOOLEAN NOT NULL DEFAULT false,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_chat_messages_course ON chat_messages(course_id, created_at DESC);

-- Read by the exam submit endpoint when it scores an attempt.
ALTER TABLE questions ADD COLUMN IF NOT EXISTS negative_marks NUMERIC(6,2) NOT NULL DEFAULT 0;

-- Set by the invigilator console when an exam is started or ended (only where 002 has created the table).
ALTER TABLE IF EXISTS exam_shifts ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'scheduled';

-- Parent lookups behind every tenant check.
CREATE INDEX IF NOT EXISTS idx_sections_course ON sections(course_id);
CREATE INDEX IF NOT EXISTS idx_lessons_section ON lessons(section_id);
CREATE INDEX IF NOT EXISTS idx_lessons_course ON lessons(course_id);
CREATE INDEX IF NOT EXISTS idx_quizzes_course ON quizzes(course_id);
CREATE INDEX IF NOT EXISTS idx_questions_quiz ON questions(quiz_id);
CREATE INDEX IF NOT EXISTS idx_assignments_course ON assignments(course_id);
CREATE INDEX IF NOT EXISTS idx_assignment_submissions_assignment ON assignment_submissions(assignment_id);
