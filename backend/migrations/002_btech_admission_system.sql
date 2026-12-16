-- B.Tech Entrance Exam Admission System for 25K Students
-- Runs on every server start, so every statement must be safe to repeat.
-- Ids are text, matching schema.prisma.

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Earlier releases created a placeholder online_exam_sessions without the admission columns.
-- Move it aside if it holds rows, otherwise remove it, so the real table can be created.
DO $$
DECLARE
    has_rows BOOLEAN;
BEGIN
    IF to_regclass('online_exam_sessions') IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_attribute
        WHERE attrelid = to_regclass('online_exam_sessions') AND attname = 'session_token' AND NOT attisdropped
    ) THEN
        SELECT EXISTS (SELECT 1 FROM online_exam_sessions) INTO has_rows;
        IF has_rows THEN
            ALTER TABLE online_exam_sessions RENAME TO online_exam_sessions_legacy;
            ALTER INDEX IF EXISTS online_exam_sessions_pkey RENAME TO online_exam_sessions_legacy_pkey;
        ELSE
            DROP TABLE online_exam_sessions;
        END IF;
    END IF;
END $$;

-- ============================================
-- EXAM CENTERS (Physical centers for offline, or virtual for online)
-- ============================================
CREATE TABLE IF NOT EXISTS exam_centers (
    id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    exam_id VARCHAR(100) NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    code VARCHAR(20) NOT NULL,  -- e.g., 'DEL001', 'MUM002'
    name VARCHAR(255) NOT NULL,
    type VARCHAR(20) NOT NULL DEFAULT 'offline' CHECK (type IN ('offline', 'online', 'hybrid')),

    -- Address for offline centers
    address_line1 VARCHAR(500),
    address_line2 VARCHAR(500),
    city VARCHAR(100),
    state VARCHAR(100),
    pincode VARCHAR(10),
    landmark VARCHAR(200),
    latitude DECIMAL(10, 8),
    longitude DECIMAL(11, 8),

    -- Capacity
    total_capacity INTEGER NOT NULL DEFAULT 500,
    allocated_capacity INTEGER NOT NULL DEFAULT 0,
    available_capacity INTEGER GENERATED ALWAYS AS (total_capacity - allocated_capacity) STORED,

    -- Infrastructure
    has_cctv BOOLEAN DEFAULT true,
    has_biometric BOOLEAN DEFAULT false,
    has_jammer BOOLEAN DEFAULT false,
    computer_count INTEGER,  -- For online centers

    -- Contact
    center_incharge_name VARCHAR(255),
    center_incharge_mobile VARCHAR(20),
    center_incharge_email VARCHAR(255),

    -- Status
    is_active BOOLEAN NOT NULL DEFAULT true,
    instructions TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(exam_id, code)
);

CREATE INDEX IF NOT EXISTS idx_exam_centers_exam ON exam_centers(exam_id);
CREATE INDEX IF NOT EXISTS idx_exam_centers_city ON exam_centers(city, state);
CREATE INDEX IF NOT EXISTS idx_exam_centers_active ON exam_centers(is_active);

-- ============================================
-- ADMISSION FORMS / APPLICATIONS
-- ============================================
CREATE TABLE IF NOT EXISTS admission_forms (
    id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    form_number VARCHAR(30) UNIQUE NOT NULL,  -- e.g., BTECH2025000001
    exam_id VARCHAR(100) NOT NULL REFERENCES courses(id) ON DELETE CASCADE,

    -- Personal Details
    full_name VARCHAR(255) NOT NULL,
    dob DATE NOT NULL,
    gender VARCHAR(10) CHECK (gender IN ('male', 'female', 'other')),
    category VARCHAR(20) CHECK (category IN ('general', 'obc', 'sc', 'st', 'ews', 'pwd')),
    nationality VARCHAR(50) DEFAULT 'Indian',
    pwd_percentage INTEGER,  -- For PwD candidates

    -- Contact Details
    email VARCHAR(255) NOT NULL,
    mobile VARCHAR(20) NOT NULL,
    alt_mobile VARCHAR(20),
    address_line1 VARCHAR(500),
    address_line2 VARCHAR(500),
    city VARCHAR(100),
    state VARCHAR(100),
    pincode VARCHAR(10),
    permanent_address_same BOOLEAN DEFAULT true,
    perm_address_line1 VARCHAR(500),
    perm_address_line2 VARCHAR(500),
    perm_city VARCHAR(100),
    perm_state VARCHAR(100),
    perm_pincode VARCHAR(10),

    -- Academic Details
    qualifying_exam VARCHAR(50),  -- '12th', 'Diploma', etc.
    board_university VARCHAR(200),
    passing_year INTEGER,
    roll_number VARCHAR(50),
    marks_obtained DECIMAL(6,2),
    total_marks DECIMAL(6,2),
    percentage DECIMAL(5,2),
    physics_marks DECIMAL(6,2),
    chemistry_marks DECIMAL(6,2),
    mathematics_marks DECIMAL(6,2),

    -- Preferences
    exam_center_preference_1 VARCHAR(100) REFERENCES exam_centers(id),
    exam_center_preference_2 VARCHAR(100) REFERENCES exam_centers(id),
    exam_center_preference_3 VARCHAR(100) REFERENCES exam_centers(id),
    shift_preference VARCHAR(20) CHECK (shift_preference IN ('morning', 'afternoon', 'any')),

    -- Documents
    photo_url TEXT,
    signature_url TEXT,
    id_proof_url TEXT,
    marksheet_url TEXT,
    category_cert_url TEXT,
    pwd_cert_url TEXT,
    domicile_cert_url TEXT,

    -- Status & Payment
    status VARCHAR(30) NOT NULL DEFAULT 'DRAFT' CHECK (status IN (
        'DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'DOCUMENTS_VERIFIED',
        'PAYMENT_PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED'
    )),
    application_fee DECIMAL(10,2) NOT NULL DEFAULT 0,
    payment_id VARCHAR(100) REFERENCES payments(id),
    payment_status VARCHAR(20) DEFAULT 'PENDING' CHECK (payment_status IN ('PENDING', 'PAID', 'FAILED', 'REFUNDED')),

    -- Admin Review
    reviewed_by VARCHAR(100) REFERENCES users(id),
    reviewed_at TIMESTAMPTZ,
    rejection_reason TEXT,

    -- Timestamps
    submitted_at TIMESTAMPTZ,
    confirmed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admission_forms_exam ON admission_forms(exam_id);
CREATE INDEX IF NOT EXISTS idx_admission_forms_status ON admission_forms(status);
CREATE INDEX IF NOT EXISTS idx_admission_forms_email ON admission_forms(email);
CREATE INDEX IF NOT EXISTS idx_admission_forms_mobile ON admission_forms(mobile);
CREATE INDEX IF NOT EXISTS idx_admission_forms_form_number ON admission_forms(form_number);
CREATE INDEX IF NOT EXISTS idx_admission_forms_category ON admission_forms(category);
CREATE INDEX IF NOT EXISTS idx_admission_forms_created ON admission_forms(created_at DESC);

-- ============================================
-- EXAM SHIFTS / SLOTS
-- ============================================
CREATE TABLE IF NOT EXISTS exam_shifts (
    id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    exam_id VARCHAR(100) NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    exam_center_id VARCHAR(100) NOT NULL REFERENCES exam_centers(id) ON DELETE CASCADE,
    shift_date DATE NOT NULL,
    shift_name VARCHAR(50) NOT NULL,  -- 'Shift 1', 'Morning', etc.
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    reporting_time TIME NOT NULL,
    gate_closing_time TIME NOT NULL,
    capacity INTEGER NOT NULL DEFAULT 0,
    allocated_count INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(exam_center_id, shift_date, shift_name)
);

CREATE INDEX IF NOT EXISTS idx_exam_shifts_exam ON exam_shifts(exam_id);
CREATE INDEX IF NOT EXISTS idx_exam_shifts_center_date ON exam_shifts(exam_center_id, shift_date);
CREATE INDEX IF NOT EXISTS idx_exam_shifts_date ON exam_shifts(shift_date);

-- ============================================
-- ADMIT CARDS / HALL TICKETS
-- ============================================
CREATE TABLE IF NOT EXISTS admit_cards (
    id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    form_id VARCHAR(100) NOT NULL REFERENCES admission_forms(id) ON DELETE CASCADE,
    admit_card_number VARCHAR(30) UNIQUE NOT NULL,  -- e.g., ADM2025000001

    -- Allotted details
    exam_center_id VARCHAR(100) NOT NULL REFERENCES exam_centers(id),
    exam_shift_id VARCHAR(100) NOT NULL REFERENCES exam_shifts(id),
    roll_number VARCHAR(20) NOT NULL,  -- Center-specific roll number
    seat_number VARCHAR(20),  -- Optional seat assignment
    lab_number VARCHAR(20),   -- For online centers
    system_number VARCHAR(20), -- For online centers

    -- Exam details snapshot
    exam_name VARCHAR(255) NOT NULL,
    exam_date DATE NOT NULL,
    shift_name VARCHAR(50) NOT NULL,
    reporting_time TIME NOT NULL,
    gate_closing_time TIME NOT NULL,
    exam_start_time TIME NOT NULL,
    exam_end_time TIME NOT NULL,
    center_name VARCHAR(255) NOT NULL,
    center_address TEXT NOT NULL,
    center_code VARCHAR(20) NOT NULL,

    -- Candidate details snapshot
    candidate_name VARCHAR(255) NOT NULL,
    candidate_photo_url TEXT,
    candidate_signature_url TEXT,
    father_name VARCHAR(255),
    mother_name VARCHAR(255),
    category VARCHAR(20),
    dob DATE,
    gender VARCHAR(10),

    -- QR Code for verification
    qr_code_data TEXT,  -- Encrypted JSON for scanning
    qr_code_url TEXT,

    -- Barcode for OMR
    barcode_data VARCHAR(50),

    -- Status
    is_downloaded BOOLEAN NOT NULL DEFAULT false,
    downloaded_at TIMESTAMPTZ,
    download_count INTEGER NOT NULL DEFAULT 0,
    is_verified BOOLEAN NOT NULL DEFAULT false,
    verified_at TIMESTAMPTZ,
    verified_by VARCHAR(100) REFERENCES users(id),

    -- Timestamps
    generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(form_id)
);

CREATE INDEX IF NOT EXISTS idx_admit_cards_form ON admit_cards(form_id);
CREATE INDEX IF NOT EXISTS idx_admit_cards_center_shift ON admit_cards(exam_center_id, exam_shift_id);
CREATE INDEX IF NOT EXISTS idx_admit_cards_roll ON admit_cards(roll_number);
CREATE INDEX IF NOT EXISTS idx_admit_cards_number ON admit_cards(admit_card_number);
CREATE INDEX IF NOT EXISTS idx_admit_cards_downloaded ON admit_cards(is_downloaded);

-- ============================================
-- ATTENDANCE / CHECK-IN (Exam Day)
-- ============================================
CREATE TABLE IF NOT EXISTS exam_attendance (
    id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    admit_card_id VARCHAR(100) NOT NULL REFERENCES admit_cards(id) ON DELETE CASCADE,
    form_id VARCHAR(100) NOT NULL REFERENCES admission_forms(id) ON DELETE CASCADE,
    exam_shift_id VARCHAR(100) NOT NULL REFERENCES exam_shifts(id),

    -- Check-in details
    check_in_time TIMESTAMPTZ,
    check_in_method VARCHAR(20) CHECK (check_in_method IN ('biometric', 'qr_scan', 'manual', 'face_recognition')),
    verified_by VARCHAR(100) REFERENCES users(id),  -- Invigilator

    -- Biometric data
    biometric_verified BOOLEAN DEFAULT false,
    biometric_data JSONB,  -- Fingerprint template hash, face embedding

    -- Photo verification
    live_photo_url TEXT,
    face_match_score DECIMAL(5,4),  -- 0.0 to 1.0
    face_verified BOOLEAN DEFAULT false,

    -- Identity verification
    id_proof_verified BOOLEAN DEFAULT false,
    id_proof_type VARCHAR(50),  -- 'aadhar', 'pan', 'passport', 'voter_id', 'driving_license'
    id_proof_number VARCHAR(50),  -- Masked

    -- Status
    status VARCHAR(20) NOT NULL DEFAULT 'ABSENT' CHECK (status IN ('ABSENT', 'PRESENT', 'LATE', 'IMPERSONATION_SUSPECTED', 'MALPRACTICE')),
    remarks TEXT,

    -- Exit
    check_out_time TIMESTAMPTZ,
    early_exit BOOLEAN DEFAULT false,
    early_exit_reason TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(admit_card_id)
);

CREATE INDEX IF NOT EXISTS idx_attendance_shift ON exam_attendance(exam_shift_id);
CREATE INDEX IF NOT EXISTS idx_attendance_status ON exam_attendance(status);
CREATE INDEX IF NOT EXISTS idx_attendance_form ON exam_attendance(form_id);
CREATE INDEX IF NOT EXISTS idx_attendance_checkin ON exam_attendance(check_in_time);

-- ============================================
-- ONLINE EXAM SESSIONS (For proctored online exams)
-- ============================================
CREATE TABLE IF NOT EXISTS online_exam_sessions (
    id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    admit_card_id VARCHAR(100) NOT NULL REFERENCES admit_cards(id) ON DELETE CASCADE,
    form_id VARCHAR(100) NOT NULL REFERENCES admission_forms(id) ON DELETE CASCADE,
    exam_shift_id VARCHAR(100) NOT NULL REFERENCES exam_shifts(id),

    -- Session details
    session_token VARCHAR(100) UNIQUE NOT NULL,  -- For secure exam access
    access_code VARCHAR(10),  -- 6-digit code shown to candidate

    -- Browser/System fingerprinting
    user_agent TEXT,
    ip_address INET,
    screen_resolution VARCHAR(20),
    timezone VARCHAR(50),
    browser_fingerprint VARCHAR(100),
    device_id VARCHAR(100),

    -- Timing
    login_time TIMESTAMPTZ,
    exam_start_time TIMESTAMPTZ,
    exam_end_time TIMESTAMPTZ,
    scheduled_end_time TIMESTAMPTZ,
    time_remaining_seconds INTEGER,
    extra_time_granted INTEGER DEFAULT 0,

    -- Fullscreen / Lockdown enforcement
    fullscreen_entered_at TIMESTAMPTZ,
    fullscreen_exits_count INTEGER NOT NULL DEFAULT 0,
    last_fullscreen_exit_at TIMESTAMPTZ,
    tab_switches_count INTEGER NOT NULL DEFAULT 0,
    last_tab_switch_at TIMESTAMPTZ,
    copy_paste_attempts INTEGER NOT NULL DEFAULT 0,
    right_click_attempts INTEGER NOT NULL DEFAULT 0,
    devtools_opened_count INTEGER NOT NULL DEFAULT 0,

    -- Proctoring
    proctoring_enabled BOOLEAN NOT NULL DEFAULT true,
    camera_access_granted BOOLEAN DEFAULT false,
    mic_access_granted BOOLEAN DEFAULT false,
    screen_share_active BOOLEAN DEFAULT false,
    face_detected BOOLEAN DEFAULT false,
    last_face_detected_at TIMESTAMPTZ,
    face_missing_duration_seconds INTEGER NOT NULL DEFAULT 0,
    multiple_faces_detected_count INTEGER NOT NULL DEFAULT 0,
    last_multiple_faces_at TIMESTAMPTZ,
    looking_away_count INTEGER NOT NULL DEFAULT 0,
    last_looking_away_at TIMESTAMPTZ,

    -- Violations
    violation_count INTEGER NOT NULL DEFAULT 0,
    warning_count INTEGER NOT NULL DEFAULT 0,
    critical_violation_count INTEGER NOT NULL DEFAULT 0,
    auto_submitted BOOLEAN DEFAULT false,
    auto_submit_reason TEXT,
    terminated_by VARCHAR(100) REFERENCES users(id),  -- Proctor/Admin
    terminated_at TIMESTAMPTZ,
    termination_reason TEXT,

    -- Network
    network_disconnects INTEGER NOT NULL DEFAULT 0,
    total_offline_duration_seconds INTEGER NOT NULL DEFAULT 0,
    last_heartbeat_at TIMESTAMPTZ,
    last_sync_at TIMESTAMPTZ,

    -- Answer sync
    answers_synced_count INTEGER NOT NULL DEFAULT 0,
    last_answer_sync_at TIMESTAMPTZ,
    draft_answers JSONB DEFAULT '{}',  -- For offline recovery

    -- Status
    status VARCHAR(30) NOT NULL DEFAULT 'NOT_STARTED' CHECK (status IN (
        'NOT_STARTED', 'LOGGED_IN', 'IN_PROGRESS', 'PAUSED',
        'COMPLETED', 'AUTO_SUBMITTED', 'TERMINATED', 'EXPIRED'
    )),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(admit_card_id)
);

CREATE INDEX IF NOT EXISTS idx_online_sessions_shift ON online_exam_sessions(exam_shift_id);
CREATE INDEX IF NOT EXISTS idx_online_sessions_status ON online_exam_sessions(status);
CREATE INDEX IF NOT EXISTS idx_online_sessions_form ON online_exam_sessions(form_id);
CREATE INDEX IF NOT EXISTS idx_online_sessions_token ON online_exam_sessions(session_token);
CREATE INDEX IF NOT EXISTS idx_online_sessions_heartbeat ON online_exam_sessions(last_heartbeat_at);

-- ============================================
-- ONLINE EXAM ANSWERS (Partitioned for high volume)
-- ============================================
CREATE TABLE IF NOT EXISTS online_exam_answers (
    id VARCHAR(100) NOT NULL DEFAULT gen_random_uuid()::text,
    session_id VARCHAR(100) NOT NULL REFERENCES online_exam_sessions(id) ON DELETE CASCADE,
    question_id VARCHAR(100) NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    selected_option JSONB,  -- For MCQ/MSQ: ["A", "C"], for Numeric: "42", for True/False: true
    is_marked_for_review BOOLEAN NOT NULL DEFAULT false,
    time_spent_seconds INTEGER NOT NULL DEFAULT 0,
    answer_sequence INTEGER NOT NULL DEFAULT 0,  -- Order of answering
    changed_count INTEGER NOT NULL DEFAULT 0,  -- How many times changed
    first_answered_at TIMESTAMPTZ,
    last_changed_at TIMESTAMPTZ,
    synced_at TIMESTAMPTZ,
    is_synced BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (id, created_at),
    UNIQUE (session_id, question_id, created_at)
) PARTITION BY RANGE (created_at);

-- Monthly partitions for online_exam_answers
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
        partition_name := 'online_exam_answers_' || TO_CHAR(partition_start, 'YYYY_MM');

        EXECUTE format('
            CREATE TABLE IF NOT EXISTS %I PARTITION OF online_exam_answers
            FOR VALUES FROM (%L) TO (%L)',
            partition_name, partition_start || ' 00:00:00+00', partition_end || ' 00:00:00+00'
        );

        EXECUTE format('CREATE INDEX IF NOT EXISTS %I_session_idx ON %I (session_id)', partition_name, partition_name);
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I_question_idx ON %I (question_id)', partition_name, partition_name);
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I_synced_idx ON %I (is_synced)', partition_name, partition_name);

        start_date := partition_end;
    END LOOP;
END $$;

-- ============================================
-- EXAM RESULTS & RANKS
-- ============================================
CREATE TABLE IF NOT EXISTS exam_results (
    id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    form_id VARCHAR(100) NOT NULL REFERENCES admission_forms(id) ON DELETE CASCADE,
    session_id VARCHAR(100) REFERENCES online_exam_sessions(id) ON DELETE SET NULL,
    attendance_id VARCHAR(100) REFERENCES exam_attendance(id) ON DELETE SET NULL,

    -- Scores
    total_questions INTEGER NOT NULL DEFAULT 0,
    attempted_questions INTEGER NOT NULL DEFAULT 0,
    correct_answers INTEGER NOT NULL DEFAULT 0,
    incorrect_answers INTEGER NOT NULL DEFAULT 0,
    unanswered_questions INTEGER NOT NULL DEFAULT 0,
    marked_for_review INTEGER NOT NULL DEFAULT 0,

    -- Subject-wise scores
    physics_score DECIMAL(6,2) DEFAULT 0,
    chemistry_score DECIMAL(6,2) DEFAULT 0,
    mathematics_score DECIMAL(6,2) DEFAULT 0,

    -- Total
    total_score DECIMAL(8,2) NOT NULL DEFAULT 0,
    max_possible_score DECIMAL(8,2) NOT NULL DEFAULT 0,
    percentage DECIMAL(5,2) NOT NULL DEFAULT 0,

    -- Normalized score (if multiple shifts)
    normalized_score DECIMAL(8,2),
    normalized_percentage DECIMAL(5,2),

    -- Ranks
    all_india_rank INTEGER,
    category_rank INTEGER,  -- Rank within category (GEN/OBC/SC/ST/EWS/PWD)
    state_rank INTEGER,
    state_category_rank INTEGER,

    -- Percentiles
    all_india_percentile DECIMAL(7,4),
    category_percentile DECIMAL(7,4),
    state_percentile DECIMAL(7,4),

    -- Qualifying status
    is_qualified BOOLEAN NOT NULL DEFAULT false,
    qualifying_cutoff_score DECIMAL(8,2),
    qualifying_cutoff_percentile DECIMAL(7,4),

    -- Metadata
    answer_key_version VARCHAR(20),
    evaluated_at TIMESTAMPTZ,
    evaluated_by VARCHAR(100) REFERENCES users(id),
    result_status VARCHAR(20) NOT NULL DEFAULT 'PROVISIONAL' CHECK (result_status IN ('PROVISIONAL', 'FINAL', 'WITHHELD', 'CANCELLED')),
    published_at TIMESTAMPTZ,

    -- Objections
    objection_window_opens_at TIMESTAMPTZ,
    objection_window_closes_at TIMESTAMPTZ,
    total_objections_raised INTEGER DEFAULT 0,
    objections_accepted INTEGER DEFAULT 0,
    score_after_objections DECIMAL(8,2),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(form_id)
);

CREATE INDEX IF NOT EXISTS idx_exam_results_form ON exam_results(form_id);
CREATE INDEX IF NOT EXISTS idx_exam_results_rank ON exam_results(all_india_rank);
CREATE INDEX IF NOT EXISTS idx_exam_results_category_rank ON exam_results(category_rank);
CREATE INDEX IF NOT EXISTS idx_exam_results_state_rank ON exam_results(state_rank);
CREATE INDEX IF NOT EXISTS idx_exam_results_qualified ON exam_results(is_qualified);
CREATE INDEX IF NOT EXISTS idx_exam_results_session ON exam_results(session_id);
CREATE INDEX IF NOT EXISTS idx_exam_results_status ON exam_results(result_status);

-- ============================================
-- COUNSELING / SEAT ALLOCATION
-- ============================================
CREATE TABLE IF NOT EXISTS counseling_rounds (
    id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    exam_id VARCHAR(100) NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    round_number INTEGER NOT NULL,
    round_name VARCHAR(50) NOT NULL,  -- 'Round 1', 'Spot Round', etc.
    round_type VARCHAR(20) CHECK (round_type IN ('regular', 'spot', 'special', 'mop_up')),

    -- Schedule
    registration_start TIMESTAMPTZ NOT NULL,
    registration_end TIMESTAMPTZ NOT NULL,
    choice_filling_start TIMESTAMPTZ NOT NULL,
    choice_filling_end TIMESTAMPTZ NOT NULL,
    seat_allotment_date TIMESTAMPTZ NOT NULL,
    result_publication_date TIMESTAMPTZ NOT NULL,
    reporting_start TIMESTAMPTZ NOT NULL,
    reporting_end TIMESTAMPTZ NOT NULL,

    -- Status
    is_active BOOLEAN NOT NULL DEFAULT false,
    is_completed BOOLEAN NOT NULL DEFAULT false,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(exam_id, round_number)
);

CREATE INDEX IF NOT EXISTS idx_counseling_rounds_exam ON counseling_rounds(exam_id);
CREATE INDEX IF NOT EXISTS idx_counseling_rounds_active ON counseling_rounds(is_active);

-- ============================================
-- INSTITUTES / COLLEGES
-- ============================================
CREATE TABLE IF NOT EXISTS institutes (
    id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    code VARCHAR(20) UNIQUE NOT NULL,  -- e.g., 'IITD', 'NITK', 'DTU'
    name VARCHAR(255) NOT NULL,
    short_name VARCHAR(50),
    type VARCHAR(30) CHECK (type IN ('IIT', 'NIT', 'IIIT', 'GFTI', 'STATE_UNIV', 'DEEMED', 'PRIVATE')),
    state VARCHAR(100),
    city VARCHAR(100),
    address TEXT,
    website_url TEXT,
    email VARCHAR(255),
    phone VARCHAR(20),
    established_year INTEGER,
    nirf_rank INTEGER,
    naac_grade VARCHAR(10),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_institutes_type ON institutes(type);
CREATE INDEX IF NOT EXISTS idx_institutes_state ON institutes(state);
CREATE INDEX IF NOT EXISTS idx_institutes_active ON institutes(is_active);

-- ============================================
-- PROGRAMS / BRANCHES
-- ============================================
CREATE TABLE IF NOT EXISTS programs (
    id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    institute_id VARCHAR(100) NOT NULL REFERENCES institutes(id) ON DELETE CASCADE,
    code VARCHAR(30) NOT NULL,  -- e.g., 'CSE', 'ECE', 'ME', 'CE'
    name VARCHAR(255) NOT NULL,
    full_name VARCHAR(500),  -- 'B.Tech in Computer Science and Engineering'
    duration_years INTEGER NOT NULL DEFAULT 4,
    degree_type VARCHAR(20) DEFAULT 'B.TECH' CHECK (degree_type IN ('B.TECH', 'B.E.', 'INTEGRATED_MTECH', 'DUAL_DEGREE')),
    total_seats INTEGER NOT NULL DEFAULT 60,
    tuition_fee_per_year DECIMAL(10,2),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(institute_id, code)
);

CREATE INDEX IF NOT EXISTS idx_programs_institute ON programs(institute_id);
CREATE INDEX IF NOT EXISTS idx_programs_code ON programs(code);
CREATE INDEX IF NOT EXISTS idx_programs_active ON programs(is_active);

-- ============================================
-- SEAT MATRIX (Category-wise seats per program)
-- ============================================
CREATE TABLE IF NOT EXISTS seat_matrix (
    id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    counseling_round_id VARCHAR(100) NOT NULL REFERENCES counseling_rounds(id) ON DELETE CASCADE,
    program_id VARCHAR(100) NOT NULL REFERENCES programs(id) ON DELETE CASCADE,

    -- Seat distribution by category
    general_seats INTEGER NOT NULL DEFAULT 0,
    ews_seats INTEGER NOT NULL DEFAULT 0,
    obc_ncl_seats INTEGER NOT NULL DEFAULT 0,
    sc_seats INTEGER NOT NULL DEFAULT 0,
    st_seats INTEGER NOT NULL DEFAULT 0,
    pwd_seats INTEGER NOT NULL DEFAULT 0,  -- Horizontal reservation

    -- Special quotas
    tfw_seats INTEGER NOT NULL DEFAULT 0,  -- Tuition Fee Waiver
    km_seats INTEGER NOT NULL DEFAULT 0,   -- Kashmiri Migrants
    os_seats INTEGER NOT NULL DEFAULT 0,   -- Other State quota

    -- Seat status
    seats_filled INTEGER NOT NULL DEFAULT 0,
    seats_vacant INTEGER GENERATED ALWAYS AS (
        general_seats + ews_seats + obc_ncl_seats + sc_seats + st_seats +
        tfw_seats + km_seats + os_seats - seats_filled
    ) STORED,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(counseling_round_id, program_id)
);

CREATE INDEX IF NOT EXISTS idx_seat_matrix_round ON seat_matrix(counseling_round_id);
CREATE INDEX IF NOT EXISTS idx_seat_matrix_program ON seat_matrix(program_id);
CREATE INDEX IF NOT EXISTS idx_seat_matrix_vacant ON seat_matrix(seats_vacant) WHERE seats_vacant > 0;

-- ============================================
-- STUDENT CHOICES (College + Branch preferences)
-- ============================================
CREATE TABLE IF NOT EXISTS student_choices (
    id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    form_id VARCHAR(100) NOT NULL REFERENCES admission_forms(id) ON DELETE CASCADE,
    counseling_round_id VARCHAR(100) NOT NULL REFERENCES counseling_rounds(id) ON DELETE CASCADE,

    -- Choice details
    choice_number INTEGER NOT NULL,  -- 1, 2, 3...
    program_id VARCHAR(100) NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
    institute_id VARCHAR(100) NOT NULL REFERENCES institutes(id) ON DELETE CASCADE,

    -- Category for which seat is claimed
    seat_category VARCHAR(20) NOT NULL CHECK (seat_category IN ('general', 'ews', 'obc_ncl', 'sc', 'st', 'pwd', 'tfw', 'km', 'os')),

    -- Status
    is_locked BOOLEAN NOT NULL DEFAULT false,
    locked_at TIMESTAMPTZ,
    locked_by VARCHAR(100) REFERENCES users(id),  -- Student or admin

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(form_id, counseling_round_id, choice_number)
);

CREATE INDEX IF NOT EXISTS idx_student_choices_form ON student_choices(form_id);
CREATE INDEX IF NOT EXISTS idx_student_choices_round ON student_choices(counseling_round_id);
CREATE INDEX IF NOT EXISTS idx_student_choices_program ON student_choices(program_id);
CREATE INDEX IF NOT EXISTS idx_student_choices_locked ON student_choices(is_locked);

-- ============================================
-- SEAT ALLOTMENT RESULTS
-- ============================================
CREATE TABLE IF NOT EXISTS seat_allotments (
    id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    form_id VARCHAR(100) NOT NULL REFERENCES admission_forms(id) ON DELETE CASCADE,
    counseling_round_id VARCHAR(100) NOT NULL REFERENCES counseling_rounds(id) ON DELETE CASCADE,

    -- Allotted seat
    program_id VARCHAR(100) NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
    institute_id VARCHAR(100) NOT NULL REFERENCES institutes(id) ON DELETE CASCADE,
    allotted_category VARCHAR(20) NOT NULL,
    choice_number INTEGER NOT NULL,  -- Which choice was allotted

    -- Allotment status
    status VARCHAR(30) NOT NULL DEFAULT 'ALLOTTED' CHECK (status IN (
        'ALLOTTED', 'ACCEPTED', 'REJECTED', 'CANCELLED', 'UPGRADED', 'WITHDRAWN', 'REPORTED'
    )),

    -- Upgrade/Float options
    float_option BOOLEAN DEFAULT true,  -- Participate in next round for upgrade
    freeze_option BOOLEAN DEFAULT false,  -- Freeze this seat
    slide_option BOOLEAN DEFAULT false,  -- Slide within same institute

    -- Reporting
    reported_at TIMESTAMPTZ,
    reported_by VARCHAR(100) REFERENCES users(id),
    reporting_center_id VARCHAR(100) REFERENCES exam_centers(id),
    document_verification_status VARCHAR(20) DEFAULT 'PENDING' CHECK (document_verification_status IN ('PENDING', 'VERIFIED', 'REJECTED')),

    -- Fee payment
    seat_acceptance_fee DECIMAL(10,2),
    fee_paid BOOLEAN DEFAULT false,
    fee_payment_id VARCHAR(100) REFERENCES payments(id),
    fee_paid_at TIMESTAMPTZ,

    -- Timestamps
    allotted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    accepted_at TIMESTAMPTZ,
    cancelled_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(form_id, counseling_round_id)
);

CREATE INDEX IF NOT EXISTS idx_seat_allotments_form ON seat_allotments(form_id);
CREATE INDEX IF NOT EXISTS idx_seat_allotments_round ON seat_allotments(counseling_round_id);
CREATE INDEX IF NOT EXISTS idx_seat_allotments_program ON seat_allotments(program_id);
CREATE INDEX IF NOT EXISTS idx_seat_allotments_status ON seat_allotments(status);
CREATE INDEX IF NOT EXISTS idx_seat_allotments_institute ON seat_allotments(institute_id);

-- ============================================
-- DOCUMENT VERIFICATION
-- ============================================
CREATE TABLE IF NOT EXISTS document_verification (
    id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    form_id VARCHAR(100) NOT NULL REFERENCES admission_forms(id) ON DELETE CASCADE,
    counseling_round_id VARCHAR(100) REFERENCES counseling_rounds(id) ON DELETE SET NULL,

    -- Document checks
    photo_verified BOOLEAN DEFAULT false,
    signature_verified BOOLEAN DEFAULT false,
    id_proof_verified BOOLEAN DEFAULT false,
    marksheet_verified BOOLEAN DEFAULT false,
    category_cert_verified BOOLEAN DEFAULT false,
    pwd_cert_verified BOOLEAN DEFAULT false,
    domicile_cert_verified BOOLEAN DEFAULT false,
    income_cert_verified BOOLEAN DEFAULT false,  -- For EWS/TFW
    transfer_cert_verified BOOLEAN DEFAULT false,
    migration_cert_verified BOOLEAN DEFAULT false,
    gap_cert_verified BOOLEAN DEFAULT false,
    medical_cert_verified BOOLEAN DEFAULT false,

    -- Overall status
    overall_status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (overall_status IN ('PENDING', 'VERIFIED', 'PARTIAL', 'REJECTED', 'DISCREPANCY')),
    discrepancy_details TEXT,

    -- Verified by
    verified_by VARCHAR(100) REFERENCES users(id),
    verified_at TIMESTAMPTZ,
    verification_center_id VARCHAR(100) REFERENCES exam_centers(id),

    -- Remarks
    verifier_remarks TEXT,
    admin_remarks TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(form_id, counseling_round_id)
);

CREATE INDEX IF NOT EXISTS idx_doc_verification_form ON document_verification(form_id);
CREATE INDEX IF NOT EXISTS idx_doc_verification_round ON document_verification(counseling_round_id);
CREATE INDEX IF NOT EXISTS idx_doc_verification_status ON document_verification(overall_status);

-- ============================================
-- FUNCTIONS & TRIGGERS
-- ============================================

-- Generate form number
CREATE OR REPLACE FUNCTION generate_form_number(exam_code VARCHAR, seq INTEGER)
RETURNS VARCHAR AS $$
BEGIN
    RETURN exam_code || TO_CHAR(seq, 'FM000000');
END;
$$ LANGUAGE plpgsql;

-- Generate admit card number
CREATE OR REPLACE FUNCTION generate_admit_card_number(exam_code VARCHAR, seq INTEGER)
RETURNS VARCHAR AS $$
BEGIN
    RETURN 'ADM' || exam_code || TO_CHAR(seq, 'FM000000');
END;
$$ LANGUAGE plpgsql;

-- Generate roll number (center-specific)
CREATE OR REPLACE FUNCTION generate_roll_number(center_code VARCHAR, shift_code VARCHAR, seq INTEGER)
RETURNS VARCHAR AS $$
BEGIN
    RETURN center_code || shift_code || TO_CHAR(seq, 'FM0000');
END;
$$ LANGUAGE plpgsql;

-- Auto-update updated_at
DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'admission_forms', 'exam_centers', 'exam_shifts', 'admit_cards',
        'exam_attendance', 'online_exam_sessions', 'exam_results', 'counseling_rounds',
        'institutes', 'programs', 'seat_matrix', 'student_choices',
        'seat_allotments', 'document_verification'
    ] LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = to_regclass(tbl) AND tgname = 'update_' || tbl || '_updated_at') THEN
            EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()', 'update_' || tbl || '_updated_at', tbl);
        END IF;
    END LOOP;
END $$;

-- ============================================
-- MATERIALIZED VIEWS FOR ANALYTICS
-- ============================================

-- Admission statistics per exam
CREATE MATERIALIZED VIEW IF NOT EXISTS admission_stats AS
SELECT
    af.exam_id,
    c.title AS exam_name,
    COUNT(*) AS total_applications,
    COUNT(*) FILTER (WHERE af.status = 'CONFIRMED') AS confirmed,
    COUNT(*) FILTER (WHERE af.status = 'SUBMITTED') AS submitted,
    COUNT(*) FILTER (WHERE af.status = 'UNDER_REVIEW') AS under_review,
    COUNT(*) FILTER (WHERE af.status = 'DOCUMENTS_VERIFIED') AS docs_verified,
    COUNT(*) FILTER (WHERE af.status = 'PAYMENT_PENDING') AS payment_pending,
    COUNT(*) FILTER (WHERE af.status = 'REJECTED') AS rejected,
    COUNT(*) FILTER (WHERE af.category = 'general') AS general_count,
    COUNT(*) FILTER (WHERE af.category = 'obc') AS obc_count,
    COUNT(*) FILTER (WHERE af.category = 'sc') AS sc_count,
    COUNT(*) FILTER (WHERE af.category = 'st') AS st_count,
    COUNT(*) FILTER (WHERE af.category = 'ews') AS ews_count,
    COUNT(*) FILTER (WHERE af.category = 'pwd') AS pwd_count,
    COUNT(*) FILTER (WHERE af.gender = 'male') AS male_count,
    COUNT(*) FILTER (WHERE af.gender = 'female') AS female_count,
    COUNT(*) FILTER (WHERE af.gender = 'other') AS other_count
FROM admission_forms af
JOIN courses c ON c.id = af.exam_id
GROUP BY af.exam_id, c.title;

CREATE UNIQUE INDEX IF NOT EXISTS idx_admission_stats_exam ON admission_stats(exam_id);

-- Center-wise allocation
CREATE MATERIALIZED VIEW IF NOT EXISTS center_allocation_stats AS
SELECT
    ec.id AS center_id,
    ec.code AS center_code,
    ec.name AS center_name,
    ec.city,
    ec.state,
    ec.total_capacity,
    ec.allocated_capacity,
    ec.available_capacity,
    COUNT(DISTINCT ac.id) AS admit_cards_generated,
    COUNT(DISTINCT ea.id) FILTER (WHERE ea.status = 'PRESENT') AS present_count,
    COUNT(DISTINCT ea.id) FILTER (WHERE ea.status = 'ABSENT') AS absent_count,
    COUNT(DISTINCT oes.id) FILTER (WHERE oes.status = 'COMPLETED') AS online_completed,
    COUNT(DISTINCT oes.id) FILTER (WHERE oes.status IN ('AUTO_SUBMITTED', 'TERMINATED')) AS online_issues
FROM exam_centers ec
LEFT JOIN admit_cards ac ON ac.exam_center_id = ec.id
LEFT JOIN exam_attendance ea ON ea.exam_shift_id IN (SELECT id FROM exam_shifts WHERE exam_center_id = ec.id)
LEFT JOIN online_exam_sessions oes ON oes.exam_shift_id IN (SELECT id FROM exam_shifts WHERE exam_center_id = ec.id)
GROUP BY ec.id, ec.code, ec.name, ec.city, ec.state, ec.total_capacity, ec.allocated_capacity, ec.available_capacity;

CREATE UNIQUE INDEX IF NOT EXISTS idx_center_allocation_stats_center ON center_allocation_stats(center_id);

-- Counseling seat statistics
CREATE MATERIALIZED VIEW IF NOT EXISTS counseling_seat_stats AS
SELECT
    cr.id AS round_id,
    cr.round_number,
    cr.round_name,
    i.id AS institute_id,
    i.code AS institute_code,
    i.name AS institute_name,
    i.type AS institute_type,
    i.state AS institute_state,
    p.id AS program_id,
    p.code AS program_code,
    p.name AS program_name,
    sm.general_seats,
    sm.ews_seats,
    sm.obc_ncl_seats,
    sm.sc_seats,
    sm.st_seats,
    sm.tfw_seats,
    sm.km_seats,
    sm.os_seats,
    (sm.general_seats + sm.ews_seats + sm.obc_ncl_seats + sm.sc_seats + sm.st_seats + sm.tfw_seats + sm.km_seats + sm.os_seats) AS total_seats,
    sm.seats_filled,
    sm.seats_vacant,
    COUNT(DISTINCT sa.id) FILTER (WHERE sa.status = 'ALLOTTED') AS allotted_count,
    COUNT(DISTINCT sa.id) FILTER (WHERE sa.status = 'ACCEPTED') AS accepted_count,
    COUNT(DISTINCT sa.id) FILTER (WHERE sa.status = 'REPORTED') AS reported_count
FROM counseling_rounds cr
JOIN seat_matrix sm ON sm.counseling_round_id = cr.id
JOIN programs p ON p.id = sm.program_id
JOIN institutes i ON i.id = p.institute_id
LEFT JOIN seat_allotments sa ON sa.counseling_round_id = cr.id AND sa.program_id = p.id
GROUP BY cr.id, cr.round_number, cr.round_name, i.id, i.code, i.name, i.type, i.state, p.id, p.code, p.name,
         sm.general_seats, sm.ews_seats, sm.obc_ncl_seats, sm.sc_seats, sm.st_seats, sm.tfw_seats, sm.km_seats, sm.os_seats,
         sm.seats_filled, sm.seats_vacant;

CREATE UNIQUE INDEX IF NOT EXISTS idx_counseling_seat_stats_round_program ON counseling_seat_stats(round_id, program_id);

-- Function to refresh all materialized views
CREATE OR REPLACE FUNCTION refresh_admission_analytics()
RETURNS VOID AS $$
BEGIN
    REFRESH MATERIALIZED VIEW CONCURRENTLY admission_stats;
    REFRESH MATERIALIZED VIEW CONCURRENTLY center_allocation_stats;
    REFRESH MATERIALIZED VIEW CONCURRENTLY counseling_seat_stats;
END;
$$ LANGUAGE plpgsql;