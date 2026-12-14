-- Twelve Edu LMS - Initial Schema for 25K Students
-- Run this on PostgreSQL 14+

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================
-- USERS TABLE
-- ============================================
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    mobile VARCHAR(20) UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(255),
    role VARCHAR(20) NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin', 'faculty')),
    target_exam VARCHAR(100),
    is_active BOOLEAN NOT NULL DEFAULT true,
    is_email_verified BOOLEAN NOT NULL DEFAULT false,
    avatar_url TEXT,
    state VARCHAR(100),
    district VARCHAR(100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_login_at TIMESTAMPTZ
);

CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_mobile ON users(mobile);
CREATE INDEX idx_users_role ON users(role);
CREATE INDEX idx_users_active ON users(is_active);
CREATE INDEX idx_users_created ON users(created_at DESC);

-- Trigger to update updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================
-- SESSIONS TABLE
-- ============================================
CREATE TABLE sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    refresh_token_hash VARCHAR(255) NOT NULL,
    user_agent TEXT,
    ip_address INET,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);
CREATE INDEX idx_sessions_token ON sessions(refresh_token_hash);

-- ============================================
-- OTP TABLE
-- ============================================
CREATE TABLE otps (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    identifier VARCHAR(255) NOT NULL,
    type VARCHAR(10) NOT NULL CHECK (type IN ('email', 'sms')),
    otp_hash VARCHAR(255) NOT NULL,
    purpose VARCHAR(50) NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 3,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_otps_identifier_type_purpose ON otps(identifier, type, purpose);
CREATE INDEX idx_otps_expires ON otps(expires_at);

-- ============================================
-- COURSES / EXAM MODULES
-- ============================================
CREATE TABLE courses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title VARCHAR(255) NOT NULL,
    description TEXT,
    type VARCHAR(20) NOT NULL DEFAULT 'course' CHECK (type IN ('course', 'test_series', 'workshop')),
    slug VARCHAR(100) UNIQUE,
    duration VARCHAR(50),
    fee VARCHAR(50),
    price DECIMAL(10,2) NOT NULL DEFAULT 0,
    discounted_price DECIMAL(10,2),
    thumbnail_url TEXT,
    badge VARCHAR(50),
    is_published BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_courses_slug ON courses(slug);
CREATE INDEX idx_courses_published ON courses(is_published);
CREATE INDEX idx_courses_type ON courses(type);
CREATE INDEX idx_courses_created ON courses(created_at DESC);

CREATE TRIGGER update_courses_updated_at BEFORE UPDATE ON courses
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================
-- SECTIONS
-- ============================================
CREATE TABLE sections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    order_index INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_sections_course ON sections(course_id, order_index);

CREATE TRIGGER update_sections_updated_at BEFORE UPDATE ON sections
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================
-- LESSONS
-- ============================================
CREATE TABLE lessons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    section_id UUID NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
    course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    type VARCHAR(20) NOT NULL DEFAULT 'video' CHECK (type IN ('video', 'pdf', 'live', 'assignment', 'quiz')),
    video_url TEXT,
    duration VARCHAR(20),
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    order_index INTEGER NOT NULL DEFAULT 0,
    is_free BOOLEAN NOT NULL DEFAULT false,
    is_published BOOLEAN NOT NULL DEFAULT true,
    live_class_type VARCHAR(20) CHECK (live_class_type IN ('zoom', 'google_meet', 'custom')),
    live_scheduled_at TIMESTAMPTZ,
    live_meeting_url TEXT,
    live_status VARCHAR(20) CHECK (live_status IN ('scheduled', 'live', 'completed', 'cancelled')),
    recording_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_lessons_section ON lessons(section_id, order_index);
CREATE INDEX idx_lessons_course ON lessons(course_id);
CREATE INDEX idx_lessons_type ON lessons(type);
CREATE INDEX idx_lessons_live ON lessons(live_scheduled_at) WHERE live_class_type IS NOT NULL;

CREATE TRIGGER update_lessons_updated_at BEFORE UPDATE ON lessons
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================
-- ENROLLMENTS
-- ============================================
CREATE TABLE enrollments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    payment_order_id VARCHAR(100),
    amount_paid DECIMAL(10,2) NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'EXPIRED', 'CANCELLED', 'PENDING')),
    enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ,
    UNIQUE(user_id, course_id)
);

CREATE INDEX idx_enrollments_user ON enrollments(user_id);
CREATE INDEX idx_enrollments_course ON enrollments(course_id);
CREATE INDEX idx_enrollments_status ON enrollments(status);
CREATE INDEX idx_enrollments_enrolled ON enrollments(enrolled_at DESC);

-- ============================================
-- COURSE PROGRESS
-- ============================================
CREATE TABLE course_progress (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    lesson_id UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    completed BOOLEAN NOT NULL DEFAULT false,
    watched_seconds INTEGER NOT NULL DEFAULT 0,
    last_position INTEGER NOT NULL DEFAULT 0,
    completed_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(student_id, lesson_id)
);

CREATE INDEX idx_progress_student ON course_progress(student_id);
CREATE INDEX idx_progress_course ON course_progress(course_id);
CREATE INDEX idx_progress_lesson ON course_progress(lesson_id);
CREATE INDEX idx_progress_completed ON course_progress(completed) WHERE completed = true;

CREATE TRIGGER update_progress_updated_at BEFORE UPDATE ON course_progress
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================
-- QUIZZES
-- ============================================
CREATE TABLE quizzes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    duration INTEGER NOT NULL DEFAULT 60,
    total_marks INTEGER NOT NULL DEFAULT 100,
    passing_marks INTEGER NOT NULL DEFAULT 40,
    sequence_number INTEGER NOT NULL DEFAULT 1,
    is_published BOOLEAN NOT NULL DEFAULT true,
    shuffle_questions BOOLEAN NOT NULL DEFAULT false,
    shuffle_options BOOLEAN NOT NULL DEFAULT false,
    show_results_immediately BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_quizzes_course ON quizzes(course_id, sequence_number);
CREATE INDEX idx_quizzes_published ON quizzes(is_published);

CREATE TRIGGER update_quizzes_updated_at BEFORE UPDATE ON quizzes
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================
-- QUESTIONS
-- ============================================
CREATE TABLE questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    quiz_id UUID NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
    question_text TEXT NOT NULL,
    type VARCHAR(20) NOT NULL DEFAULT 'MCQ' CHECK (type IN ('MCQ', 'MSQ', 'NUMERIC', 'TRUE_FALSE')),
    options JSONB NOT NULL DEFAULT '[]',
    correct_answer JSONB NOT NULL,
    explanation TEXT,
    marks INTEGER NOT NULL DEFAULT 1,
    order_index INTEGER NOT NULL DEFAULT 0,
    difficulty VARCHAR(10) CHECK (difficulty IN ('easy', 'medium', 'hard')),
    tags TEXT[],
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_questions_quiz ON questions(quiz_id, order_index);
CREATE INDEX idx_questions_type ON questions(type);
CREATE INDEX idx_questions_difficulty ON questions(difficulty);

CREATE TRIGGER update_questions_updated_at BEFORE UPDATE ON questions
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================
-- QUIZ ATTEMPTS (HIGH VOLUME - PARTITIONED)
-- ============================================
CREATE TABLE quiz_attempts (
    id UUID NOT NULL DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    quiz_id UUID NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
    course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    score INTEGER NOT NULL DEFAULT 0,
    total_marks INTEGER NOT NULL DEFAULT 0,
    percentage INTEGER NOT NULL DEFAULT 0,
    passed BOOLEAN NOT NULL DEFAULT false,
    time_spent_seconds INTEGER NOT NULL DEFAULT 0,
    answers JSONB NOT NULL DEFAULT '[]',
    proctor_data JSONB,
    status VARCHAR(20) NOT NULL DEFAULT 'completed' CHECK (status IN ('in_progress', 'completed', 'auto_submitted', 'abandoned')),
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
) PARTITION BY RANGE (created_at);

-- Primary key must include partition key
ALTER TABLE quiz_attempts ADD PRIMARY KEY (id, created_at);

-- Indexes (will be created on each partition)
-- We'll create them after partitions

-- ============================================
-- PARTITIONS FOR QUIZ_ATTEMPTS (Monthly)
-- ============================================
-- Create partitions for current year + next year
DO $$
DECLARE
    start_date DATE := DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '1 month';
    end_date DATE := start_date + INTERVAL '14 months';
    partition_start DATE;
    partition_end DATE;
    partition_name TEXT;
BEGIN
    WHILE start_date < end_date LOOP
        partition_start := start_date;
        partition_end := start_date + INTERVAL '1 month';
        partition_name := 'quiz_attempts_' || TO_CHAR(partition_start, 'YYYY_MM');

        EXECUTE format('
            CREATE TABLE IF NOT EXISTS %I PARTITION OF quiz_attempts
            FOR VALUES FROM (%L) TO (%L)',
            partition_name, partition_start, partition_end
        );

        -- Create indexes on partition
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I_user_idx ON %I (user_id)', partition_name, partition_name);
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I_quiz_idx ON %I (quiz_id)', partition_name, partition_name);
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I_course_idx ON %I (course_id)', partition_name, partition_name);
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I_completed_idx ON %I (completed_at DESC)', partition_name, partition_name);
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I_user_quiz_idx ON %I (user_id, quiz_id)', partition_name, partition_name);
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I_status_idx ON %I (status)', partition_name, partition_name);

        start_date := partition_end;
    END LOOP;
END $$;

-- ============================================
-- ASSIGNMENTS / MAINS TESTS
-- ============================================
CREATE TABLE assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    type VARCHAR(20) NOT NULL DEFAULT 'MAINS' CHECK (type IN ('MAINS', 'ESSAY', 'CASE_STUDY')),
    due_date TIMESTAMPTZ,
    max_score INTEGER NOT NULL DEFAULT 100,
    instructions TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_assignments_course ON assignments(course_id);
CREATE INDEX idx_assignments_due ON assignments(due_date);
CREATE INDEX idx_assignments_type ON assignments(type);

CREATE TRIGGER update_assignments_updated_at BEFORE UPDATE ON assignments
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================
-- ASSIGNMENT SUBMISSIONS
-- ============================================
CREATE TABLE assignment_submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    assignment_id UUID NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
    submission_url TEXT,
    submission_text TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'Submitted' CHECK (status IN ('Submitted', 'Evaluated', 'Rejected', 'Late')),
    grade VARCHAR(10),
    feedback TEXT,
    evaluated_copy_url TEXT,
    evaluated_at TIMESTAMPTZ,
    evaluated_by UUID REFERENCES users(id),
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_submissions_user ON assignment_submissions(user_id);
CREATE INDEX idx_submissions_assignment ON assignment_submissions(assignment_id);
CREATE INDEX idx_submissions_status ON assignment_submissions(status);
CREATE INDEX idx_submissions_submitted ON assignment_submissions(submitted_at DESC);

CREATE TRIGGER update_submissions_updated_at BEFORE UPDATE ON assignment_submissions
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================
-- PAYMENTS
-- ============================================
CREATE TABLE payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    course_id UUID REFERENCES courses(id) ON DELETE SET NULL,
    razorpay_order_id VARCHAR(100) UNIQUE NOT NULL,
    razorpay_payment_id VARCHAR(100),
    razorpay_signature VARCHAR(255),
    amount DECIMAL(10,2) NOT NULL,
    currency VARCHAR(3) NOT NULL DEFAULT 'INR',
    status VARCHAR(20) NOT NULL DEFAULT 'CREATED' CHECK (status IN ('CREATED', 'PAID', 'FAILED', 'REFUNDED', 'CAPTURED')),
    method VARCHAR(20),
    email VARCHAR(255),
    contact VARCHAR(20),
    fee DECIMAL(10,2),
    tax DECIMAL(10,2),
    error_code VARCHAR(50),
    error_description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_payments_user ON payments(user_id);
CREATE INDEX idx_payments_course ON payments(course_id);
CREATE INDEX idx_payments_order ON payments(razorpay_order_id);
CREATE INDEX idx_payments_status ON payments(status);
CREATE INDEX idx_payments_created ON payments(created_at DESC);

CREATE TRIGGER update_payments_updated_at BEFORE UPDATE ON payments
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================
-- FACULTY
-- ============================================
CREATE TABLE faculty (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    role VARCHAR(100),
    bio TEXT,
    experience VARCHAR(100),
    avatar_url TEXT,
    display_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_faculty_order ON faculty(display_order);
CREATE INDEX idx_faculty_active ON faculty(is_active);

CREATE TRIGGER update_faculty_updated_at BEFORE UPDATE ON faculty
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================
-- CHAT MESSAGES
-- ============================================
CREATE TABLE chat_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    message TEXT NOT NULL,
    message_type VARCHAR(20) NOT NULL DEFAULT 'text' CHECK (message_type IN ('text', 'image', 'file', 'system')),
    file_url TEXT,
    file_name VARCHAR(255),
    file_size INTEGER,
    reply_to UUID REFERENCES chat_messages(id),
    is_deleted BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_chat_course ON chat_messages(course_id, created_at DESC);
CREATE INDEX idx_chat_user ON chat_messages(user_id);
CREATE INDEX idx_chat_reply ON chat_messages(reply_to);

CREATE TRIGGER update_chat_updated_at BEFORE UPDATE ON chat_messages
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================
-- EXAM SCHEDULES
-- ============================================
CREATE TABLE exam_schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    start_date TIMESTAMPTZ NOT NULL,
    end_date TIMESTAMPTZ NOT NULL,
    quiz_ids UUID[] NOT NULL DEFAULT '{}',
    instructions TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_by UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_schedules_course ON exam_schedules(course_id);
CREATE INDEX idx_schedules_dates ON exam_schedules(start_date, end_date);
CREATE INDEX idx_schedules_active ON exam_schedules(is_active);

CREATE TRIGGER update_schedules_updated_at BEFORE UPDATE ON exam_schedules
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================
-- PROCTORING EVENTS (for audit trail)
-- ============================================
CREATE TABLE proctor_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    attempt_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event_type VARCHAR(50) NOT NULL,
    severity VARCHAR(10) NOT NULL CHECK (severity IN ('info', 'warning', 'critical')),
    details JSONB NOT NULL DEFAULT '{}',
    metadata JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
) PARTITION BY RANGE (created_at);

ALTER TABLE proctor_events ADD PRIMARY KEY (id, created_at);

-- Monthly partitions for proctor events
DO $$
DECLARE
    start_date DATE := DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '1 month';
    end_date DATE := start_date + INTERVAL '14 months';
    partition_start DATE;
    partition_end DATE;
    partition_name TEXT;
BEGIN
    WHILE start_date < end_date LOOP
        partition_start := start_date;
        partition_end := start_date + INTERVAL '1 month';
        partition_name := 'proctor_events_' || TO_CHAR(partition_start, 'YYYY_MM');

        EXECUTE format('
            CREATE TABLE IF NOT EXISTS %I PARTITION OF proctor_events
            FOR VALUES FROM (%L) TO (%L)',
            partition_name, partition_start, partition_end
        );

        EXECUTE format('CREATE INDEX IF NOT EXISTS %I_attempt_idx ON %I (attempt_id)', partition_name, partition_name);
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I_user_idx ON %I (user_id)', partition_name, partition_name);
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I_type_idx ON %I (event_type)', partition_name, partition_name);
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I_severity_idx ON %I (severity)', partition_name, partition_name);

        start_date := partition_end;
    END LOOP;
END $$;

-- ============================================
-- NOTIFICATIONS
-- ============================================
CREATE TABLE notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type VARCHAR(50) NOT NULL,
    title VARCHAR(255) NOT NULL,
    message TEXT,
    data JSONB,
    is_read BOOLEAN NOT NULL DEFAULT false,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_notifications_user ON notifications(user_id, is_read, created_at DESC);
CREATE INDEX idx_notifications_type ON notifications(type);

-- ============================================
-- ANALYTICS / MATERIALIZED VIEWS
-- ============================================

-- Student dashboard stats (refreshed periodically)
CREATE MATERIALIZED VIEW student_stats AS
SELECT
    u.id AS user_id,
    COUNT(DISTINCT e.course_id) AS total_enrolled,
    COUNT(DISTINCT cp.lesson_id) FILTER (WHERE cp.completed) AS lessons_completed,
    COUNT(DISTINCT qa.quiz_id) AS quizzes_attempted,
    COALESCE(AVG(qa.percentage), 0) AS avg_quiz_score,
    MAX(qa.completed_at) AS last_activity
FROM users u
LEFT JOIN enrollments e ON e.user_id = u.id AND e.status = 'ACTIVE'
LEFT JOIN course_progress cp ON cp.student_id = u.id
LEFT JOIN quiz_attempts qa ON qa.user_id = u.id AND qa.status = 'completed'
WHERE u.role = 'student' AND u.is_active = true
GROUP BY u.id;

CREATE UNIQUE INDEX idx_student_stats_user ON student_stats(user_id);

-- Course analytics
CREATE MATERIALIZED VIEW course_analytics AS
SELECT
    c.id AS course_id,
    c.title,
    COUNT(DISTINCT e.user_id) AS total_enrolled,
    COUNT(DISTINCT qa.user_id) AS students_attempted,
    COUNT(qa.id) AS total_attempts,
    COALESCE(AVG(qa.percentage), 0) AS avg_score,
    COALESCE(SUM(CASE WHEN qa.passed THEN 1 ELSE 0 END)::DECIMAL / NULLIF(COUNT(qa.id), 0) * 100, 0) AS pass_rate,
    COALESCE(AVG(qa.time_spent_seconds), 0) AS avg_time_spent
FROM courses c
LEFT JOIN enrollments e ON e.course_id = c.id AND e.status = 'ACTIVE'
LEFT JOIN quizzes q ON q.course_id = c.id
LEFT JOIN quiz_attempts qa ON qa.quiz_id = q.id AND qa.status = 'completed'
GROUP BY c.id, c.title;

CREATE UNIQUE INDEX idx_course_analytics_course ON course_analytics(course_id);

-- Function to refresh materialized views
CREATE OR REPLACE FUNCTION refresh_analytics()
RETURNS VOID AS $$
BEGIN
    REFRESH MATERIALIZED VIEW CONCURRENTLY student_stats;
    REFRESH MATERIALIZED VIEW CONCURRENTLY course_analytics;
END;
$$ LANGUAGE plpgsql;

-- ============================================
-- ROW LEVEL SECURITY (Optional - for multi-tenancy later)
-- ============================================
-- ALTER TABLE users ENABLE ROW LEVEL SECURITY;
-- ALTER TABLE enrollments ENABLE ROW LEVEL SECURITY;
-- ALTER TABLE quiz_attempts ENABLE ROW LEVEL SECURITY;

-- ============================================
-- DEFAULT DATA
-- ============================================

-- Admin user (password: Admin@123456 - bcrypt hash)
INSERT INTO users (id, email, mobile, password_hash, full_name, role, target_exam, is_active, is_email_verified)
VALUES (
    '00000000-0000-0000-0000-000000000001',
    'admin@twelveedu.com',
    '9999999999',
    '$2b$12$GJzw7hyyU1Hfr6BNGqqJy.gcIknLrhBLKE9nFId8X021f4vaahMR2',
    'System Administrator',
    'admin',
    'UPSC',
    true,
    true
) ON CONFLICT (email) DO NOTHING;

-- Demo student (password: Student@123456)
INSERT INTO users (id, email, mobile, password_hash, full_name, role, target_exam, is_active, is_email_verified)
VALUES (
    '00000000-0000-0000-0000-000000000002',
    'student@twelveedu.com',
    '8888888888',
    '$2b$12$9oZjpklQ/eefSban6jsAvOK5JhF8Es0/ccbY5gk9IZ3W5CGQak2hC',
    'Demo Student',
    'student',
    'UPSC',
    true,
    true
) ON CONFLICT (email) DO NOTHING;

-- Demo faculty (password: Faculty@123456)
INSERT INTO users (id, email, mobile, password_hash, full_name, role, target_exam, is_active, is_email_verified)
VALUES (
    '00000000-0000-0000-0000-000000000003',
    'faculty@twelveedu.com',
    '7777777777',
    '$2b$12$2.Y41JelyG6FX19KjTLkqOn9WWcQ0erruaNz0AgiPJS.TdyFKmAle',
    'Demo Faculty',
    'faculty',
    'UPSC',
    true,
    true
) ON CONFLICT (email) DO NOTHING;

-- ============================================
-- PERMISSIONS & GRANTS (for application user)
-- ============================================
-- GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO twelve_edu_app;
-- GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO twelve_edu_app;
-- GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO twelve_edu_app;