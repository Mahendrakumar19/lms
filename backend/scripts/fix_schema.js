const { Client } = require('pg');
const client = new Client({ connectionString: 'postgresql://postgres@127.0.0.1:5432/twelve_edu' });

// Column mappings: camelCase (current) -> snake_case (target)
const columnMappings = {
  lms_courses: {
    'discountedPrice': 'discounted_price',
    'thumbnailUrl': 'thumbnail_url',
    'isPublished': 'is_published',
    'createdAt': 'created_at',
    'updatedAt': 'updated_at'
  },
  lms_sections: {
    'courseId': 'course_id',
    'orderIndex': 'order_index',
    'createdAt': 'created_at',
    'updatedAt': 'updated_at'
  },
  lms_lessons: {
    'sectionId': 'section_id',
    'courseId': 'course_id',
    'videoUrl': 'video_url',
    'durationSeconds': 'duration_seconds',
    'orderIndex': 'order_index',
    'isFree': 'is_free',
    'isPublished': 'is_published',
    'liveClassType': 'live_class_type',
    'liveScheduledAt': 'live_scheduled_at',
    'liveMeetingUrl': 'live_meeting_url',
    'liveStatus': 'live_status',
    'recordingUrl': 'recording_url',
    'createdAt': 'created_at',
    'updatedAt': 'updated_at'
  },
  lms_quizzes: {
    'courseId': 'course_id',
    'totalMarks': 'total_marks',
    'passingMarks': 'passing_marks',
    'sequenceNumber': 'sequence_number',
    'isPublished': 'is_published',
    'createdAt': 'created_at',
    'updatedAt': 'updated_at'
  },
  lms_questions: {
    'quizId': 'quiz_id',
    'questionText': 'question_text',
    'correctAnswer': 'correct_answer',
    'orderIndex': 'order_index',
    'createdAt': 'created_at',
    'updatedAt': 'updated_at'
  },
  lms_assignments: {
    'courseId': 'course_id',
    'maxScore': 'max_score',
    'createdAt': 'created_at',
    'updatedAt': 'updated_at'
  }
};

async function renameColumns(table, cols) {
  for (const [oldName, newName] of Object.entries(cols)) {
    try {
      await client.query(`ALTER TABLE ${table} RENAME COLUMN "${oldName}" TO "${newName}"`);
      console.log(`  Renamed column ${oldName} -> ${newName}`);
    } catch (err) {
      console.error(`  Error renaming ${oldName}:`, err.message);
    }
  }
}

async function renameTable(oldName, newName) {
  try {
    await client.query(`ALTER TABLE ${oldName} RENAME TO ${newName}`);
    console.log(`Renamed table ${oldName} -> ${newName}`);
  } catch (err) {
    console.error(`Error renaming ${oldName}:`, err.message);
  }
}

async function createView(viewName, tableName) {
  try {
    // Drop existing view if exists
    await client.query(`DROP VIEW IF EXISTS ${viewName}`);

    // Get column names from the table
    const colsRes = await client.query(
      "SELECT column_name FROM information_schema.columns WHERE table_name = $1 ORDER BY ordinal_position",
      [tableName]
    );
    const columns = colsRes.rows.map(r => r.column_name);

    // Create view
    const cols = columns.map(c => `"${c}"`).join(', ');
    await client.query(`CREATE VIEW ${viewName} AS SELECT ${cols} FROM ${tableName}`);
    console.log(`Created view ${viewName} -> ${tableName}`);
  } catch (err) {
    console.error(`Error creating view ${viewName}:`, err.message);
  }
}

async function run() {
  try {
    await client.connect();
    console.log('Connected to PostgreSQL.\n');

    // Step 1: Rename columns in each lms_* table
    console.log('=== Renaming columns to snake_case ===');
    for (const [table, mappings] of Object.entries(columnMappings)) {
      console.log(`\nTable: ${table}`);
      await renameColumns(table, mappings);
    }

    // Step 2: Rename tables (lms_courses -> courses, etc.)
    console.log('\n=== Renaming tables ===');
    const tableRenames = [
      ['lms_courses', 'courses'],
      ['lms_sections', 'sections'],
      ['lms_lessons', 'lessons'],
      ['lms_quizzes', 'quizzes'],
      ['lms_questions', 'questions'],
      ['lms_assignments', 'assignments']
    ];

    for (const [oldName, newName] of tableRenames) {
      await renameTable(oldName, newName);
    }

    // Step 3: Get all column names from renamed tables for creating views
    console.log('\n=== Creating views for Prisma compatibility ===');
    const viewMappings = [
      ['lms_courses', 'courses'],
      ['lms_sections', 'sections'],
      ['lms_lessons', 'lessons'],
      ['lms_quizzes', 'quizzes'],
      ['lms_questions', 'questions'],
      ['lms_assignments', 'assignments']
    ];

    // Create views from renamed tables (same table, view aliases for Prisma client)
    for (const [viewName, tableName] of viewMappings) {
      await createView(viewName, tableName);
    }

    console.log('\n=== Done ===');
  } catch (err) {
    console.error('Main Error:', err.message);
  } finally {
    await client.end();
  }
}

run();