-- 011: LIVE CLASSES - classes, registrations and attendance

CREATE TABLE IF NOT EXISTS live_classes (
    id VARCHAR(100) PRIMARY KEY,
    course_id VARCHAR(100) NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    start_time TIMESTAMPTZ NOT NULL,
    end_time TIMESTAMPTZ NOT NULL,
    instructor_id VARCHAR(100) REFERENCES users(id) ON DELETE SET NULL,
    meeting_type VARCHAR(20) NOT NULL,
    meeting_url TEXT,
    meeting_id VARCHAR(255),
    meeting_password VARCHAR(255),
    max_participants INTEGER NOT NULL DEFAULT 500,
    is_recordable BOOLEAN NOT NULL DEFAULT true,
    is_recorded BOOLEAN NOT NULL DEFAULT false,
    recording_url TEXT,
    enable_chat BOOLEAN NOT NULL DEFAULT true,
    enable_qna BOOLEAN NOT NULL DEFAULT true,
    enable_polling BOOLEAN NOT NULL DEFAULT false,
    breakout_rooms BOOLEAN NOT NULL DEFAULT false,
    waiting_room BOOLEAN NOT NULL DEFAULT true,
    allow_download BOOLEAN NOT NULL DEFAULT false,
    notifications JSONB NOT NULL DEFAULT '{}',
    tags JSONB,
    is_published BOOLEAN NOT NULL DEFAULT false,
    access_level VARCHAR(20) NOT NULL DEFAULT 'enrolled' CHECK (access_level IN ('public', 'enrolled', 'specific_users')),
    allowed_user_ids JSONB,
    created_by VARCHAR(100) REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_live_classes_course ON live_classes(course_id, start_time);

CREATE TABLE IF NOT EXISTS live_class_registrations (
    id VARCHAR(100) PRIMARY KEY,
    user_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    live_class_id VARCHAR(100) NOT NULL REFERENCES live_classes(id) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL DEFAULT 'REGISTERED' CHECK (status IN ('REGISTERED', 'UNREGISTERED')),
    registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    unregistered_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_live_class_registrations_active
    ON live_class_registrations(live_class_id, user_id) WHERE status = 'REGISTERED';
CREATE INDEX IF NOT EXISTS idx_live_class_registrations_user ON live_class_registrations(user_id);

CREATE TABLE IF NOT EXISTS live_class_sessions (
    id VARCHAR(100) PRIMARY KEY,
    live_class_id VARCHAR(100) NOT NULL REFERENCES live_classes(id) ON DELETE CASCADE,
    user_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    left_at TIMESTAMPTZ,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'LEFT')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_live_class_sessions_user ON live_class_sessions(live_class_id, user_id, status);
