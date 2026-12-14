"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const dbPostgres_1 = require("../dbPostgres");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
async function seed() {
    console.log('🌱 Starting Twelve Edu Database Seeding...');
    // 1. Seed Admin User
    const adminPasswordHash = await bcryptjs_1.default.hash('Admin@123456', 12);
    const studentPasswordHash = await bcryptjs_1.default.hash('Student@123456', 12);
    const facultyPasswordHash = await bcryptjs_1.default.hash('Faculty@123456', 12);
    const existingAdmin = await dbPostgres_1.authDB.findUserByEmail('admin@twelveedu.com');
    if (!existingAdmin) {
        await dbPostgres_1.authDB.createUser({
            fullName: 'Super Administrator',
            email: 'admin@twelveedu.com',
            mobile: '9999999999',
            passwordHash: adminPasswordHash,
            role: 'admin',
            targetExam: 'System Admin',
            isEmailVerified: true,
            isActive: true
        });
        console.log('✅ Admin user created: admin@twelveedu.com / Admin@123456');
    }
    else {
        console.log('✅ Admin user already exists');
    }
    const existingStudent = await dbPostgres_1.authDB.findUserByEmail('student@twelveedu.com');
    if (!existingStudent) {
        await dbPostgres_1.authDB.createUser({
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
    }
    else {
        console.log('✅ Student user already exists');
    }
    const existingFaculty = await dbPostgres_1.authDB.findUserByEmail('faculty@twelveedu.com');
    if (!existingFaculty) {
        await dbPostgres_1.authDB.createUser({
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
    }
    else {
        console.log('✅ Faculty user already exists');
    }
    // 2. Seed Courses - check if they exist first (getCourseById also checks slug)
    let course1 = await dbPostgres_1.lmsDB.getCourseById('advanced-agentic-ai');
    if (!course1) {
        course1 = await dbPostgres_1.lmsDB.createCourse({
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
    }
    else {
        console.log('✅ Course 1 already exists:', course1.id);
    }
    let course2 = await dbPostgres_1.lmsDB.getCourseById('modern-fullstack-cloud');
    if (!course2) {
        course2 = await dbPostgres_1.lmsDB.createCourse({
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
    }
    else {
        console.log('✅ Course 2 already exists:', course2.id);
    }
    // 3. Seed Course Sections & Lessons for course1
    const existingSections = await dbPostgres_1.lmsDB.getSectionsByCourseId(course1.id);
    let section1;
    if (existingSections.length === 0) {
        section1 = await dbPostgres_1.lmsDB.createSection({
            courseId: course1.id,
            title: 'Module 1: Agentic Architecture Foundations',
            orderIndex: 1
        });
        console.log('✅ Section 1 created:', section1.id);
        await dbPostgres_1.lmsDB.createLesson({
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
        await dbPostgres_1.lmsDB.createLesson({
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
    }
    else {
        section1 = existingSections[0];
        console.log('✅ Section 1 already exists:', section1.id);
    }
    // 4. Seed Quizzes & Questions for course1
    const existingQuizzes = await dbPostgres_1.lmsDB.getQuizzesByCourseId(course1.id);
    let quiz1;
    if (existingQuizzes.length === 0) {
        quiz1 = await dbPostgres_1.lmsDB.createQuiz({
            courseId: course1.id,
            title: 'Agentic Systems Mid-Module Evaluation',
            description: 'Test your grasp on tool calling, latency trade-offs, and multi-agent coordination topologies.',
            duration: 30,
            totalMarks: 20,
            passingMarks: 10,
            isPublished: true
        });
        console.log('✅ Quiz 1 created:', quiz1.id);
        await dbPostgres_1.lmsDB.createQuestion({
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
        await dbPostgres_1.lmsDB.createQuestion({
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
    }
    else {
        quiz1 = existingQuizzes[0];
        console.log('✅ Quiz 1 already exists:', quiz1.id);
    }
    console.log('🎉 Seeding successfully finished!');
}
seed().catch(console.error);
