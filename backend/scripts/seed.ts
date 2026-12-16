import { lmsDB, authDB } from '../dbPostgres';
import bcrypt from 'bcryptjs';

export async function seedDatabase() {
  // The demo accounts below have published passwords, so production gets only an admin,
  // and only with a password supplied by the operator.
  const isProduction = process.env.NODE_ENV === 'production';
  const adminPassword = isProduction ? process.env.SEED_ADMIN_PASSWORD : 'Admin@123456';
  if (!adminPassword) return;

  console.log('🌱 Starting Twelve Edu Database Seeding...');

  // 1. Seed Admin User
  const adminPasswordHash = await bcrypt.hash(adminPassword, 12);
  const studentPasswordHash = await bcrypt.hash('Student@123456', 12);
  const facultyPasswordHash = await bcrypt.hash('Faculty@123456', 12);

  const existingAdmin = await authDB.findUserByEmail('admin@twelveedu.com');
  if (!existingAdmin) {
    await authDB.createUser({
      fullName: 'Super Administrator',
      email: 'admin@twelveedu.com',
      mobile: '9999999999',
      passwordHash: adminPasswordHash,
      role: 'admin',
      targetExam: 'System Admin',
      isEmailVerified: true,
      isActive: true
    });
    console.log(isProduction ? '✅ Admin user created: admin@twelveedu.com' : '✅ Admin user created: admin@twelveedu.com / Admin@123456');
  } else {
    console.log('✅ Admin user already exists');
  }

  if (isProduction) return;

  const existingStudent = await authDB.findUserByEmail('student@twelveedu.com');
  if (!existingStudent) {
    await authDB.createUser({
      fullName: 'Aarav Sharma',
      email: 'student@twelveedu.com',
      mobile: '9876543210',
      passwordHash: studentPasswordHash,
      role: 'student',
      targetExam: 'Full Stack Engineering',
      isEmailVerified: true,
      isActive: true
    });
    console.log('✅ Demo student created: student@twelveedu.com / Student@123456');
  } else {
    console.log('✅ Student user already exists');
  }

  const existingFaculty = await authDB.findUserByEmail('faculty@twelveedu.com');
  if (!existingFaculty) {
    await authDB.createUser({
      fullName: 'Dr. Neha Sharma',
      email: 'faculty@twelveedu.com',
      mobile: '7777777777',
      passwordHash: facultyPasswordHash,
      role: 'faculty',
      targetExam: 'UPSC',
      isEmailVerified: true,
      isActive: true
    });
    console.log('✅ Faculty user created: faculty@twelveedu.com / Faculty@123456');
  } else {
    console.log('✅ Faculty user already exists');
  }

  // 2. Seed Courses - check if they exist first (getCourseById also checks slug)
  let course1 = await lmsDB.getCourseById('advanced-agentic-ai');
  if (!course1) {
    course1 = await lmsDB.createCourse({
      title: 'Advanced Agentic AI & Autonomous Systems',
      description: 'Master multi-agent orchestration, LLM tool augmentation, function execution, and autonomous workflows with real-world enterprise architectures.',
      type: 'course',
      slug: 'advanced-agentic-ai',
      duration: '12 Weeks',
      fee: '7999',
      price: 7999,
      discountedPrice: 4999,
      isPublished: true
    });
    console.log('✅ Course 1 created:', course1.id);
  } else {
    console.log('✅ Course 1 already exists:', course1.id);
  }

  let course2 = await lmsDB.getCourseById('modern-fullstack-cloud');
  if (!course2) {
    course2 = await lmsDB.createCourse({
      title: 'Modern Full-Stack Cloud Engineering',
      description: 'Next.js 15, Node.js microservices, Docker, Redis caching, CI/CD automated deployment, and scalable database sharding.',
      type: 'course',
      slug: 'modern-fullstack-cloud',
      duration: '10 Weeks',
      fee: '5999',
      price: 5999,
      discountedPrice: 3499,
      isPublished: true
    });
    console.log('✅ Course 2 created:', course2.id);
  } else {
    console.log('✅ Course 2 already exists:', course2.id);
  }

  // 3. Seed Course Sections & Lessons for course1
  const existingSections = await lmsDB.getSectionsByCourseId(course1.id);
  let section1: any;
  if (existingSections.length === 0) {
    section1 = await lmsDB.createSection({
      courseId: course1.id,
      title: 'Module 1: Agentic Architecture Foundations',
      orderIndex: 1
    });
    console.log('✅ Section 1 created:', section1.id);

    await lmsDB.createLesson({
      sectionId: section1.id,
      courseId: course1.id,
      title: '1.1 System Architecture & Tool Integration Blueprint',
      type: 'video',
      videoUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
      duration: '24 mins',
      durationSeconds: 1440,
      isFree: 1,
      isPublished: 1
    });

    await lmsDB.createLesson({
      sectionId: section1.id,
      courseId: course1.id,
      title: '1.2 Implementing Multi-Agent Decision Loops & State Graphs',
      type: 'video',
      videoUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
      duration: '38 mins',
      durationSeconds: 2280,
      isFree: 0,
      isPublished: 1
    });
    console.log('✅ Lessons for Section 1 created');
  } else {
    section1 = existingSections[0];
    console.log('✅ Section 1 already exists:', section1.id);
  }

  // 4. Seed Quizzes & Questions for course1
  const existingQuizzes = await lmsDB.getQuizzesByCourseId(course1.id);
  let quiz1: any;
  if (existingQuizzes.length === 0) {
    quiz1 = await lmsDB.createQuiz({
      courseId: course1.id,
      title: 'Agentic Systems Mid-Module Evaluation',
      description: 'Test your grasp on tool calling, latency trade-offs, and multi-agent coordination topologies.',
      duration: 30,
      totalMarks: 20,
      passingMarks: 10,
      isPublished: true
    });
    console.log('✅ Quiz 1 created:', quiz1.id);

    await lmsDB.createQuestion({
      quizId: quiz1.id,
      questionText: 'What is the primary role of an Orchestrator Agent in a hierarchical multi-agent pattern?',
      type: 'MCQ',
      options: [
        'Direct client-side UI rendering',
        'Decomposing high-level tasks and delegating to specialist subagents',
        'Operating exclusively as a relational database storage engine',
        'Generating static CSS assets'
      ],
      correctAnswer: '1',
      explanation: 'The Orchestrator agent evaluates incoming complex goals, breaks them into discrete subtasks, and routes them to dedicated specialized agents.',
      marks: 10,
      orderIndex: 1
    });

    await lmsDB.createQuestion({
      quizId: quiz1.id,
      questionText: 'Why is idempotency essential in payment and order completion endpoints?',
      type: 'MCQ',
      options: [
        'To increase client bundle footprint',
        'To prevent double-charging or repeated duplicate enrollments upon network retries',
        'To bypass HTTPS TLS handshake certificates',
        'To eliminate JWT cookie storage'
      ],
      correctAnswer: '1',
      explanation: 'Idempotency keys ensure that identical retry requests due to network blips or timeouts process exactly once without duplicating financial side effects.',
      marks: 10,
      orderIndex: 2
    });
    console.log('✅ Questions for Quiz 1 created');
  } else {
    quiz1 = existingQuizzes[0];
    console.log('✅ Quiz 1 already exists:', quiz1.id);
  }

  console.log('🎉 Seeding successfully finished!');
}

if (require.main === module) {
  seedDatabase().catch(console.error);
}
