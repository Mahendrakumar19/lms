const { Client } = require('pg');
const client = new Client({ connectionString: 'postgresql://postgres@127.0.0.1:5432/twelve_edu' });

async function run() {
  try {
    await client.connect();

    console.log('=== Fixing quiz_attempts table ===\n');

    // Drop existing quiz_attempts
    await client.query('DROP TABLE IF EXISTS quiz_attempts CASCADE');
    console.log('Dropped quiz_attempts');

    // Create with VARCHAR foreign keys instead of UUID
    await client.query(`
      CREATE TABLE quiz_attempts (
        id VARCHAR(100) PRIMARY KEY DEFAULT gen_random_uuid()::text,
        user_id VARCHAR(36) NOT NULL,
        quiz_id VARCHAR(100) NOT NULL,
        course_id VARCHAR(100) NOT NULL,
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
    console.log('Created quiz_attempts table with VARCHAR FK columns');

    // Add foreign keys referencing VARCHAR columns
    await client.query('ALTER TABLE quiz_attempts ADD CONSTRAINT fk_qa_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE');
    await client.query('ALTER TABLE quiz_attempts ADD CONSTRAINT fk_qa_quiz FOREIGN KEY (quiz_id) REFERENCES quizzes(id) ON DELETE CASCADE');
    await client.query('ALTER TABLE quiz_attempts ADD CONSTRAINT fk_qa_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE');
    console.log('Added foreign key constraints');

    // Create indexes
    await client.query('CREATE INDEX idx_quiz_attempts_user ON quiz_attempts (user_id)');
    await client.query('CREATE INDEX idx_quiz_attempts_quiz ON quiz_attempts (quiz_id)');
    await client.query('CREATE INDEX idx_quiz_attempts_course ON quiz_attempts (course_id)');
    await client.query('CREATE INDEX idx_quiz_attempts_status ON quiz_attempts (status)');
    await client.query('CREATE INDEX idx_quiz_attempts_completed ON quiz_attempts (completed_at DESC)');
    console.log('Created indexes');

    // Add trigger
    await client.query(`
      CREATE TRIGGER update_quiz_attempts_updated_at
      BEFORE UPDATE ON quiz_attempts
      FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
    `);
    console.log('Created trigger');

    console.log('\n=== Done ===');
  } catch (err) {
    console.error('Error:', err.message);
  } finally {
    await client.end();
  }
}

run();