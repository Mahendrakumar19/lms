const { Client } = require('pg');
const bcrypt = require('bcryptjs');
const client = new Client({ connectionString: 'postgresql://postgres@127.0.0.1:5432/twelve_edu' });

async function seed() {
  try {
    await client.connect();

    console.log('=== Seeding Sample Data ===\n');

    // Create admin user if not exists
    const adminExists = await client.query("SELECT id FROM users WHERE email = 'admin@twelveedu.com'");

    if (!adminExists.rows[0]) {
      const hashedPassword = await bcrypt.hash('Admin@123', 10);
      const now = new Date().toISOString();

      await client.query(`
        INSERT INTO users ("id", "fullName", "email", "mobile", "passwordHash", "role", "isActive", "isEmailVerified", "createdAt", "updatedAt")
        VALUES ('admin-user-001', 'Admin User', 'admin@twelveedu.com', '9999999999', $1, 'admin', true, true, $2, $3)
      `, [hashedPassword, now, now]);

      console.log('  Created admin user: admin@twelveedu.com');
    } else {
      console.log('  Admin user already exists');
    }

    // Create a sample course
    const courseExists = await client.query("SELECT id FROM courses WHERE slug = 'sample-course'");

    if (!courseExists.rows[0]) {
      const now = new Date().toISOString();
      const courseId = 'course-001';

      await client.query(`
        INSERT INTO courses (id, title, description, type, slug, duration, fee, price, is_published, created_at, updated_at, thumbnail_url, badge)
        VALUES ($1, 'Sample Course', 'A sample course for testing', 'course', 'sample-course', '4 weeks', '0', 0, true, $2, $3, '/images/courses/sample.png', 'Featured')
      `, [courseId, now, now]);

      console.log('  Created sample course');

      // Create a section
      await client.query(`
        INSERT INTO sections (id, course_id, title, order_index, created_at, updated_at)
        VALUES ('section-001', $1, 'Introduction', 1, $2, $3)
      `, [courseId, now, now]);

      // Create a lesson
      await client.query(`
        INSERT INTO lessons (id, section_id, course_id, title, type, duration, is_published, is_free, created_at, updated_at)
        VALUES ('lesson-001', 'section-001', $1, 'Welcome Lesson', 'video', '5 min', true, true, $2, $3)
      `, [courseId, now, now]);

      // Create a quiz
      const quizId = 'quiz-001';
      await client.query(`
        INSERT INTO quizzes (id, course_id, title, description, duration, total_marks, passing_marks, sequence_number, is_published, created_at, updated_at)
        VALUES ($1, $2, 'Sample Quiz', 'Test your knowledge', 10, 20, 8, 1, true, $3, $4)
      `, [quizId, courseId, now, now]);

      // Create a question
      await client.query(`
        INSERT INTO questions (id, quiz_id, question_text, type, options, correct_answer, marks, order_index, created_at)
        VALUES ('question-001', $1, 'What is 2 + 2?', 'MCQ', '["2", "3", "4", "5"]', 'C', 2, 1, $2)
      `, [quizId, now]);

      // Create quiz_attempts entry
      await client.query(`
        INSERT INTO quiz_attempts (id, user_id, quiz_id, score, percentage, passed, submitted_at, created_at)
        VALUES ('attempt-001', 'admin-user-001', $1, 0, 0, false, null, $2)
      `, [quizId, now]);

      console.log('  Created sample lesson, quiz, questions, and quiz attempt');

      // Create an assignment
      await client.query(`
        INSERT INTO assignments (id, course_id, title, description, type, due_date, max_score, created_at, updated_at)
        VALUES ('assignment-001', $1, 'Sample Assignment', 'Complete this assignment', 'MAINS', $2, 100, $3, $4)
      `, [courseId, new Date(Date.now() + 30*24*60*60*1000).toISOString(), now, now]);

      console.log('  Created sample assignment');

      // Enroll the admin user in the course
      await client.query(`
        INSERT INTO enrollments (id, user_id, course_id, payment_order_id, amount_paid, status, enrolled_at, created_at, updated_at)
        VALUES ('enrollment-001', 'admin-user-001', $1, null, 0, 'ACTIVE', $2, $3, $4)
      `, [courseId, now, now, now]);

      // Track course progress
      await client.query(`
        INSERT INTO course_progress (student_id, course_id, lesson_id, completed, watched_seconds, last_position, updated_at)
        VALUES ('admin-user-001', $1, 'lesson-001', true, 300, 300, $2)
      `, [courseId, now]);

      console.log('  Enrolled admin in course and tracked progress');
    }

    console.log('\n=== Seeding Complete ===');
    console.log('You can login with:');
    console.log('  Email: admin@twelveedu.com');
    console.log('  Password: Admin@123');

  } catch (err) {
    console.error('Error seeding data:', err.message);
  } finally {
    await client.end();
  }
}

seed();