const { Client } = require('pg');
const client = new Client({ connectionString: 'postgresql://postgres@127.0.0.1:5432/twelve_edu' });

async function run() {
  try {
    await client.connect();
    console.log('Connected to PostgreSQL.\n');

    // Check if courses table exists and has data
    const coursesCheck = await client.query("SELECT to_regclass('courses') as exists");
    console.log('courses table exists:', coursesCheck.rows[0].exists);

    const quizzesCheck = await client.query("SELECT to_regclass('quizzes') as exists");
    console.log('quizzes table exists:', quizzesCheck.rows[0].exists);

    const usersCheck = await client.query("SELECT to_regclass('users') as exists");
    console.log('users table exists:', usersCheck.rows[0].exists);

    // Check course_progress for columns
    const cpCols = await client.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'course_progress'");
    console.log('course_progress columns:', cpCols.rows.map(r => r.column_name).join(', '));

    // Fix course_progress columns
    const cpColumnFixes = ['studentId', 'courseId', 'lessonId', 'watchedSeconds', 'lastPosition'];
    for (const oldCol of cpColumnFixes) {
      try {
        await client.query(`ALTER TABLE course_progress RENAME COLUMN IF EXISTS "${oldCol}" TO "${oldCol.charAt(0).toLowerCase() + oldCol.slice(1).replace(/([A-Z])/g, '_$1').toLowerCase()}"`);
      } catch(e) {}
    }

    // Better column renaming
    try { await client.query('ALTER TABLE course_progress RENAME COLUMN IF EXISTS "studentId" TO student_id') } catch(e) {}
    try { await client.query('ALTER TABLE course_progress RENAME COLUMN IF EXISTS "courseId" TO course_id') } catch(e) {}
    try { await client.query('ALTER TABLE course_progress RENAME COLUMN IF EXISTS "lessonId" TO lesson_id') } catch(e) {}
    try { await client.query('ALTER TABLE course_progress RENAME COLUMN IF EXISTS "watchedSeconds" TO watched_seconds') } catch(e) {}
    try { await client.query('ALTER TABLE course_progress RENAME COLUMN IF EXISTS "lastPosition" TO last_position') } catch(e) {}
    try { await client.query('ALTER TABLE course_progress RENAME COLUMN IF EXISTS "updatedAt" TO updated_at') } catch(e) {}

    const cpCols2 = await client.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'course_progress'");
    console.log('course_progress columns after fix:', cpCols2.rows.map(r => r.column_name).join(', '));

    // Create quiz_attempts table without foreign keys first
    await client.query(`
      CREATE TABLE IF NOT EXISTS quiz_attempts (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL,
        quiz_id UUID NOT NULL,
        course_id UUID NOT NULL,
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
        current_question_index INTEGER DEFAULT 0,
        correct_answers INTEGER DEFAULT 0,
        wrong_answers INTEGER DEFAULT 0,
        unanswered INTEGER DEFAULT 0,
        negative_marks INTEGER DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    console.log('\nCreated quiz_attempts table');

    // Add foreign keys after table is created
    try {
      await client.query('ALTER TABLE quiz_attempts ADD CONSTRAINT fk_quiz_attempts_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE');
      console.log('Added FK: user_id -> users(id)');
    } catch(e) { console.error('FK user_id error:', e.message); }

    try {
      await client.query('ALTER TABLE quiz_attempts ADD CONSTRAINT fk_quiz_attempts_quiz FOREIGN KEY (quiz_id) REFERENCES quizzes(id) ON DELETE CASCADE');
      console.log('Added FK: quiz_id -> quizzes(id)');
    } catch(e) { console.error('FK quiz_id error:', e.message); }

    try {
      await client.query('ALTER TABLE quiz_attempts ADD CONSTRAINT fk_quiz_attempts_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE');
      console.log('Added FK: course_id -> courses(id)');
    } catch(e) { console.error('FK course_id error:', e.message); }

    // Create indexes
    await client.query('CREATE INDEX IF NOT EXISTS idx_quiz_attempts_user ON quiz_attempts (user_id)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_quiz_attempts_quiz ON quiz_attempts (quiz_id)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_quiz_attempts_course ON quiz_attempts (course_id)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_quiz_attempts_status ON quiz_attempts (status)');
    await client.query('CREATE INDEX IF NOT EXISTS idx_quiz_attempts_completed ON quiz_attempts (completed_at DESC)');
    console.log('Created indexes');

    // Add trigger for updated_at
    await client.query(`
      CREATE OR REPLACE FUNCTION update_updated_at_column()
      RETURNS TRIGGER AS $$
      BEGIN
        NEW.updated_at = NOW();
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `);

    await client.query(`
      CREATE TRIGGER update_quiz_attempts_updated_at
      BEFORE UPDATE ON quiz_attempts
      FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
    `);
    console.log('Created trigger');

    console.log('\n=== Done ===');
  } catch (err) {
    console.error('Main Error:', err.message);
  } finally {
    await client.end();
  }
}

run();