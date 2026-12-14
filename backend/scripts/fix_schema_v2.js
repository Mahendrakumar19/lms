const { Client } = require('pg');
const client = new Client({ connectionString: 'postgresql://postgres@127.0.0.1:5432/twelve_edu' });

// First, let's see what tables we have and their actual state
async function fixSchema() {
  try {
    await client.connect();
    console.log('Connected to PostgreSQL.\n');

    // Check current tables
    const res = await client.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY table_name;");
    const tables = res.rows.map(r => r.table_name);
    console.log('Current tables:', tables.join(', '));

    // Check if courses table exists (should be the renamed from lms_courses)
    if (!tables.includes('courses')) {
      console.log('\nERROR: courses table does not exist! Need to recreate.');

      // Check if we can still access lms_courses
      try {
        const cols = await client.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'lms_courses'");
        console.log('lms_courses columns:', cols.rows.map(r => r.column_name).join(', '));

        // Rename the lms_courses table properly
        await client.query('ALTER TABLE lms_courses RENAME TO courses');
        console.log('Renamed lms_courses to courses');
      } catch(e) {
        console.error('Cannot access lms_courses:', e.message);
      }
    }

    // Check other tables
    const missingTables = [];
    const requiredTables = ['courses', 'sections', 'lessons', 'quizzes', 'questions', 'assignments',
                            'enrollments', 'course_progress', 'quiz_attempts', 'payments', 'faculty'];

    for (const t of requiredTables) {
      if (!tables.includes(t) && !tables.includes(`lms_${t}`)) {
        missingTables.push(t);
      }
    }

    if (missingTables.length > 0) {
      console.log('\nMissing tables:', missingTables.join(', '));
    }

    console.log('\n=== Checking table columns ===');

    // Get column info for courses
    const coursesCols = await client.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'courses' ORDER BY ordinal_position");
    console.log('\ncourses columns:', coursesCols.rows.map(r => r.column_name).join(', '));

    // Fix column names in courses table if needed
    // The Prisma schema says price and discountedPrice, but migration uses price and discounted_price
    try {
      await client.query('ALTER TABLE courses RENAME COLUMN IF EXISTS "price" TO price'); // already correct
    } catch(e) {}
    try {
      await client.query('ALTER TABLE courses RENAME COLUMN IF EXISTS "discountedPrice" TO discounted_price');
    } catch(e) {}
    try {
      await client.query('ALTER TABLE courses RENAME COLUMN IF EXISTS "thumbnailUrl" TO thumbnail_url');
    } catch(e) {}
    try {
      await client.query('ALTER TABLE courses RENAME COLUMN IF EXISTS "isPublished" TO is_published');
    } catch(e) {}
    try {
      await client.query('ALTER TABLE courses RENAME COLUMN IF EXISTS "createdAt" TO created_at');
    } catch(e) {}
    try {
      await client.query('ALTER TABLE courses RENAME COLUMN IF EXISTS "updatedAt" TO updated_at');
    } catch(e) {}

    // Do the same for other tables
    const tablesToFix = ['sections', 'lessons', 'quizzes', 'questions', 'assignments'];
    const columnMappings = {
      sections: {
        'courseId': 'course_id', 'orderIndex': 'order_index', 'createdAt': 'created_at', 'updatedAt': 'updated_at'
      },
      lessons: {
        'sectionId': 'section_id', 'courseId': 'course_id', 'videoUrl': 'video_url', 'durationSeconds': 'duration_seconds',
        'orderIndex': 'order_index', 'isFree': 'is_free', 'isPublished': 'is_published', 'liveClassType': 'live_class_type',
        'liveScheduledAt': 'live_scheduled_at', 'liveMeetingUrl': 'live_meeting_url', 'liveStatus': 'live_status',
        'recordingUrl': 'recording_url', 'createdAt': 'created_at', 'updatedAt': 'updated_at'
      },
      quizzes: {
        'courseId': 'course_id', 'totalMarks': 'total_marks', 'passingMarks': 'passing_marks',
        'sequenceNumber': 'sequence_number', 'isPublished': 'is_published', 'createdAt': 'created_at', 'updatedAt': 'updated_at'
      },
      questions: {
        'quizId': 'quiz_id', 'questionText': 'question_text', 'correctAnswer': 'correct_answer',
        'orderIndex': 'order_index', 'createdAt': 'created_at', 'updatedAt': 'updated_at'
      },
      assignments: {
        'courseId': 'course_id', 'maxScore': 'max_score', 'createdAt': 'created_at', 'updatedAt': 'updated_at'
      }
    };

    for (const table of tablesToFix) {
      const cols = await client.query("SELECT column_name FROM information_schema.columns WHERE table_name = $1", [table]);
      if (cols.rows.length === 0) {
        console.log(`\nTable ${table} not found`);
        continue;
      }

      console.log(`\n${table} columns:`, cols.rows.map(r => r.column_name).join(', '));

      const mappings = columnMappings[table];
      if (mappings) {
        for (const [oldName, newName] of Object.entries(mappings)) {
          try {
            await client.query(`ALTER TABLE ${table} RENAME COLUMN "${oldName}" TO "${newName}"`);
            console.log(`  Renamed ${oldName} -> ${newName}`);
          } catch(e) {
            // Column might already have the right name or not exist
          }
        }
      }
    }

    // Drop and recreate views for lms_* compatibility
    console.log('\n=== Creating lms_* views for Prisma ===');

    await client.query('DROP VIEW IF EXISTS lms_courses, lms_sections, lms_lessons, lms_quizzes, lms_questions, lms_assignments');

    // Create views from the snake_case tables
    const viewQueries = [
      'CREATE VIEW lms_courses AS SELECT * FROM courses',
      'CREATE VIEW lms_sections AS SELECT * FROM sections',
      'CREATE VIEW lms_lessons AS SELECT * FROM lessons',
      'CREATE VIEW lms_quizzes AS SELECT * FROM quizzes',
      'CREATE VIEW lms_questions AS SELECT * FROM questions',
      'CREATE VIEW lms_assignments AS SELECT * FROM assignments'
    ];

    for (const q of viewQueries) {
      try {
        await client.query(q);
        console.log('Created:', q.replace('CREATE VIEW ', ''));
      } catch(e) {
        console.error('Error creating view:', e.message);
      }
    }

    console.log('\n=== Done ===');
  } catch (err) {
    console.error('Main Error:', err.message);
  } finally {
    await client.end();
  }
}

fixSchema();