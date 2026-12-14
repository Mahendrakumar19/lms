"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.testDBConnection = exports.lmsDB = exports.authDB = exports.saveLocalStore = exports.getLocalStore = exports.PERSISTENT_DIR = void 0;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const promise_1 = __importDefault(require("mysql2/promise"));
const bootstrap_1 = require("./bootstrap");
(0, bootstrap_1.initEnv)();
// Connection details
const dbConfig = {
    host: process.env.DB_HOST || '',
    user: process.env.DB_USER || '',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || '',
    port: Number(process.env.DB_PORT || '3306')
};
const useRealDB = process.env.USE_LOCAL_DB !== 'true' && !!(dbConfig.host && dbConfig.user && dbConfig.database);
// ── Persistent Storage ─────────────────────────────────────────────────────────
const getPersistentDataDir = () => {
    if (process.env.PERSISTENT_DATA_DIR) {
        if (!fs_1.default.existsSync(process.env.PERSISTENT_DATA_DIR)) {
            try {
                fs_1.default.mkdirSync(process.env.PERSISTENT_DATA_DIR, { recursive: true });
            }
            catch (_) { }
        }
        return process.env.PERSISTENT_DATA_DIR;
    }
    const candidates = [
        process.platform === 'win32' ? 'C:\\\\twelve_edu_production_data' : '/var/lib/twelve_edu_data',
        path_1.default.join(process.env.APPDATA || process.env.HOME || process.cwd(), '.twelve_edu_production_data'),
        path_1.default.resolve(__dirname, 'twelve_edu_persistent_storage')
    ];
    for (const dir of candidates) {
        try {
            if (!fs_1.default.existsSync(dir)) {
                fs_1.default.mkdirSync(dir, { recursive: true });
            }
            const testFile = path_1.default.join(dir, '.write_test');
            fs_1.default.writeFileSync(testFile, 'ok', 'utf-8');
            fs_1.default.unlinkSync(testFile);
            return dir;
        }
        catch (err) {
            // Skip to next candidate
            continue;
        }
    }
    return __dirname;
};
exports.PERSISTENT_DIR = getPersistentDataDir();
const JSON_DB_PATH = path_1.default.join(exports.PERSISTENT_DIR, 'database_store.json');
let inMemoryStore = null;
function getLocalStore() {
    if (inMemoryStore)
        return inMemoryStore;
    try {
        if (fs_1.default.existsSync(JSON_DB_PATH)) {
            inMemoryStore = JSON.parse(fs_1.default.readFileSync(JSON_DB_PATH, 'utf-8'));
            return inMemoryStore;
        }
    }
    catch (_) { }
    inMemoryStore = {
        users: [], sessions: [], otps: [],
        courses: [], sections: [], lessons: [],
        enrollments: [], progress: [],
        quizzes: [], questions: [], quizAttempts: [],
        assignments: [], assignmentSubmissions: [],
        faculty: [], leads: [], queries: [],
        payments: [], chatMessages: []
    };
    return inMemoryStore;
}
exports.getLocalStore = getLocalStore;
function saveLocalStore(store) {
    inMemoryStore = store;
    try {
        fs_1.default.writeFileSync(JSON_DB_PATH, JSON.stringify(store, null, 2), 'utf-8');
    }
    catch (_) { }
}
exports.saveLocalStore = saveLocalStore;
// ── MySQL Pool ─────────────────────────────────────────────────────────────────
let pool = null;
function getPool() {
    if (!pool && useRealDB) {
        pool = promise_1.default.createPool({
            host: dbConfig.host,
            user: dbConfig.user,
            password: dbConfig.password,
            database: dbConfig.database,
            port: dbConfig.port,
            waitForConnections: true,
            connectionLimit: 10,
            queueLimit: 0,
            charset: 'utf8mb4'
        });
    }
    return pool;
}
async function query(sql, params) {
    if (!useRealDB)
        return [];
    const [rows] = await getPool().execute(sql, params);
    return rows;
}
async function queryOne(sql, params) {
    const rows = await query(sql, params);
    return rows[0] || null;
}
async function execute(sql, params) {
    if (!useRealDB)
        return true;
    await getPool().execute(sql, params);
    return true;
}
// ════════════════════════════════════════════════════════════════════════════════
// AUTH DATABASE LAYER
// ════════════════════════════════════════════════════════════════════════════════
exports.authDB = {
    async findUserByEmail(email) {
        if (useRealDB) {
            return queryOne('SELECT * FROM users WHERE email = ? LIMIT 1', [email]);
        }
        const store = getLocalStore();
        return store.users?.find((u) => u.email === email) || null;
    },
    async findUserByMobile(mobile) {
        if (useRealDB) {
            return queryOne('SELECT * FROM users WHERE mobile = ? LIMIT 1', [mobile]);
        }
        const store = getLocalStore();
        return store.users?.find((u) => u.mobile === mobile) || null;
    },
    async findUserById(id) {
        if (useRealDB) {
            return queryOne('SELECT * FROM users WHERE id = ? LIMIT 1', [id]);
        }
        const store = getLocalStore();
        return store.users?.find((u) => u.id === id) || null;
    },
    async createUser(data) {
        const now = new Date().toISOString();
        const user = { ...data, avatarUrl: null, state: null, district: null, createdAt: now, updatedAt: now, lastLoginAt: null };
        if (useRealDB) {
            await execute(`INSERT INTO users (id, fullName, email, mobile, passwordHash, role, targetExam, isEmailVerified, isActive, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [data.id, data.fullName, data.email, data.mobile, data.passwordHash, data.role,
                data.targetExam, data.isEmailVerified ? 1 : 0, data.isActive ? 1 : 0, now, now]);
            return user;
        }
        const store = getLocalStore();
        if (!store.users)
            store.users = [];
        store.users.push(user);
        saveLocalStore(store);
        return user;
    },
    async updateProfile(id, data) {
        if (useRealDB) {
            const fields = Object.entries(data)
                .filter(([, v]) => v !== undefined)
                .map(([k]) => `\`${k}\` = ?`).join(', ');
            const values = Object.entries(data)
                .filter(([, v]) => v !== undefined)
                .map(([, v]) => v);
            if (!fields)
                return;
            await execute(`UPDATE users SET ${fields}, updatedAt = ? WHERE id = ?`, [...values, new Date().toISOString(), id]);
            return;
        }
        const store = getLocalStore();
        const idx = store.users?.findIndex((u) => u.id === id);
        if (idx !== undefined && idx >= 0) {
            store.users[idx] = { ...store.users[idx], ...data, updatedAt: new Date().toISOString() };
            saveLocalStore(store);
        }
    },
    async updateLastLogin(id) {
        const now = new Date().toISOString();
        if (useRealDB) {
            await execute('UPDATE users SET lastLoginAt = ?, updatedAt = ? WHERE id = ?', [now, now, id]);
            return;
        }
        const store = getLocalStore();
        const user = store.users?.find((u) => u.id === id);
        if (user) {
            user.lastLoginAt = now;
            saveLocalStore(store);
        }
    },
    async updatePassword(id, passwordHash) {
        if (useRealDB) {
            await execute('UPDATE users SET passwordHash = ?, updatedAt = ? WHERE id = ?', [passwordHash, new Date().toISOString(), id]);
            return;
        }
        const store = getLocalStore();
        const user = store.users?.find((u) => u.id === id);
        if (user) {
            user.passwordHash = passwordHash;
            saveLocalStore(store);
        }
    },
    async verifyUserEmail(id) {
        if (useRealDB) {
            await execute('UPDATE users SET isEmailVerified = 1, updatedAt = ? WHERE id = ?', [new Date().toISOString(), id]);
            return;
        }
        const store = getLocalStore();
        const user = store.users?.find((u) => u.id === id);
        if (user) {
            user.isEmailVerified = true;
            saveLocalStore(store);
        }
    },
    async updateUserActiveStatus(id, isActive) {
        if (useRealDB) {
            await execute('UPDATE users SET isActive = ?, updatedAt = ? WHERE id = ?', [isActive ? 1 : 0, new Date().toISOString(), id]);
            return true;
        }
        const store = getLocalStore();
        const user = store.users?.find((u) => u.id === id);
        if (user) {
            user.isActive = isActive;
            saveLocalStore(store);
            return true;
        }
        return false;
    },
    async deleteUser(id) {
        if (useRealDB) {
            await execute('DELETE FROM users WHERE id = ?', [id]);
            return true;
        }
        const store = getLocalStore();
        store.users = store.users?.filter((u) => u.id !== id) || [];
        saveLocalStore(store);
        return true;
    },
    async getUsersWithEnrollments() {
        if (useRealDB) {
            return query(`
        SELECT u.id, u.fullName, u.email, u.mobile, u.role, u.isActive, u.isEmailVerified, u.targetExam, u.createdAt,
               COUNT(DISTINCT e.courseId) as enrolledCourses
        FROM users u
        LEFT JOIN enrollments e ON e.userId = u.id
        GROUP BY u.id
        ORDER BY u.createdAt DESC
      `);
        }
        const store = getLocalStore();
        return (store.users || []).map((u) => ({
            ...u,
            enrolledCourses: (store.enrollments || []).filter((e) => e.userId === u.id).length
        }));
    },
    // OTP Management
    async createOTP(identifier, type, otpHash, purpose, expiresAt) {
        const id = `otp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        const now = new Date().toISOString();
        if (useRealDB) {
            await execute(`INSERT INTO otps (id, identifier, type, otpHash, purpose, expiresAt, attempts, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?)`, [id, identifier, type, otpHash, purpose, expiresAt.toISOString(), now]);
            return;
        }
        const store = getLocalStore();
        if (!store.otps)
            store.otps = [];
        store.otps.push({ id, identifier, type, otpHash, purpose, expiresAt: expiresAt.toISOString(), attempts: 0, usedAt: null, createdAt: now });
        saveLocalStore(store);
    },
    async getLatestOTP(identifier, type, purpose) {
        if (useRealDB) {
            return queryOne('SELECT * FROM otps WHERE identifier = ? AND type = ? AND purpose = ? ORDER BY createdAt DESC LIMIT 1', [identifier, type, purpose]);
        }
        const store = getLocalStore();
        const matches = (store.otps || []).filter((o) => o.identifier === identifier && o.type === type && o.purpose === purpose);
        return matches.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0] || null;
    },
    async incrementOTPAttempts(id) {
        if (useRealDB) {
            await execute('UPDATE otps SET attempts = attempts + 1 WHERE id = ?', [id]);
            return;
        }
        const store = getLocalStore();
        const otp = store.otps?.find((o) => o.id === id);
        if (otp) {
            otp.attempts = (otp.attempts || 0) + 1;
            saveLocalStore(store);
        }
    },
    async markOTPUsed(id) {
        if (useRealDB) {
            await execute('UPDATE otps SET usedAt = ? WHERE id = ?', [new Date().toISOString(), id]);
            return;
        }
        const store = getLocalStore();
        const otp = store.otps?.find((o) => o.id === id);
        if (otp) {
            otp.usedAt = new Date().toISOString();
            saveLocalStore(store);
        }
    },
    // Session Management
    async createSession(userId, sessionId, refreshToken, expiresAt) {
        const now = new Date().toISOString();
        if (useRealDB) {
            await execute(`INSERT INTO sessions (id, userId, refreshToken, expiresAt, createdAt)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE refreshToken = VALUES(refreshToken), expiresAt = VALUES(expiresAt)`, [sessionId, userId, refreshToken, expiresAt.toISOString(), now]);
            return;
        }
        const store = getLocalStore();
        if (!store.sessions)
            store.sessions = [];
        store.sessions = store.sessions.filter((s) => s.id !== sessionId);
        store.sessions.push({ id: sessionId, userId, refreshToken, expiresAt: expiresAt.toISOString(), createdAt: now });
        saveLocalStore(store);
    },
    async findSession(userId, sessionId) {
        if (useRealDB) {
            return queryOne('SELECT * FROM sessions WHERE id = ? AND userId = ? LIMIT 1', [sessionId, userId]);
        }
        const store = getLocalStore();
        return store.sessions?.find((s) => s.id === sessionId && s.userId === userId) || null;
    },
    async deleteSession(sessionId) {
        if (useRealDB) {
            await execute('DELETE FROM sessions WHERE id = ?', [sessionId]);
            return;
        }
        const store = getLocalStore();
        store.sessions = store.sessions?.filter((s) => s.id !== sessionId) || [];
        saveLocalStore(store);
    },
    async deleteAllUserSessions(userId) {
        if (useRealDB) {
            await execute('DELETE FROM sessions WHERE userId = ?', [userId]);
            return;
        }
        const store = getLocalStore();
        store.sessions = store.sessions?.filter((s) => s.userId !== userId) || [];
        saveLocalStore(store);
    }
};
// ════════════════════════════════════════════════════════════════════════════════
// LMS DATABASE LAYER
// ════════════════════════════════════════════════════════════════════════════════
exports.lmsDB = {
    // COURSES
    async getCourses(includeUnpublished = false) {
        if (useRealDB) {
            const sql = includeUnpublished
                ? 'SELECT * FROM lms_courses ORDER BY createdAt DESC'
                : 'SELECT * FROM lms_courses WHERE isPublished = 1 ORDER BY createdAt DESC';
            return query(sql);
        }
        const store = getLocalStore();
        const courses = store.courses || [];
        return includeUnpublished ? courses : courses.filter((c) => c.isPublished !== false);
    },
    async getCourseById(id) {
        if (useRealDB) {
            return queryOne('SELECT * FROM lms_courses WHERE id = ? LIMIT 1', [id]);
        }
        const store = getLocalStore();
        return store.courses?.find((c) => c.id === id || c.slug === id) || null;
    },
    async createCourse(data) {
        const now = new Date().toISOString();
        const course = { id: data.id || `course-${Date.now()}`, ...data, createdAt: now, updatedAt: now, isPublished: data.isPublished ?? true };
        if (useRealDB) {
            await execute(`INSERT INTO lms_courses (id, title, description, type, slug, duration, fee, price, discountedPrice, thumbnailUrl, badge, isPublished, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [course.id, course.title, course.description || '', course.type || 'course', course.slug || course.id,
                course.duration || '', course.fee || '', course.price || 0, course.discountedPrice || null,
                course.thumbnailUrl || null, course.badge || null, course.isPublished ? 1 : 0, now, now]);
            return course;
        }
        const store = getLocalStore();
        if (!store.courses)
            store.courses = [];
        store.courses.push(course);
        saveLocalStore(store);
        return course;
    },
    async updateCourse(id, data) {
        const now = new Date().toISOString();
        if (useRealDB) {
            const allowed = ['title', 'description', 'type', 'slug', 'duration', 'fee', 'price', 'discountedPrice', 'thumbnailUrl', 'badge', 'isPublished'];
            const fields = Object.entries(data).filter(([k]) => allowed.includes(k)).map(([k]) => `\`${k}\` = ?`).join(', ');
            const values = Object.entries(data).filter(([k]) => allowed.includes(k)).map(([, v]) => v);
            if (!fields)
                return;
            await execute(`UPDATE lms_courses SET ${fields}, updatedAt = ? WHERE id = ?`, [...values, now, id]);
            return;
        }
        const store = getLocalStore();
        const idx = store.courses?.findIndex((c) => c.id === id);
        if (idx !== undefined && idx >= 0) {
            store.courses[idx] = { ...store.courses[idx], ...data, updatedAt: now };
            saveLocalStore(store);
        }
    },
    async deleteCourse(id) {
        if (useRealDB) {
            await execute('DELETE FROM lms_courses WHERE id = ?', [id]);
            return;
        }
        const store = getLocalStore();
        store.courses = store.courses?.filter((c) => c.id !== id) || [];
        saveLocalStore(store);
    },
    async getTestSeriesById(id) {
        return this.getCourseById(id);
    },
    // SECTIONS
    async getSectionsByCourseId(courseId) {
        if (useRealDB) {
            return query('SELECT * FROM lms_sections WHERE courseId = ? ORDER BY orderIndex ASC', [courseId]);
        }
        const store = getLocalStore();
        return (store.sections || []).filter((s) => s.courseId === courseId).sort((a, b) => a.orderIndex - b.orderIndex);
    },
    async createSection(data) {
        const now = new Date().toISOString();
        const section = { ...data, createdAt: now, updatedAt: now };
        if (useRealDB) {
            await execute('INSERT INTO lms_sections (id, courseId, title, orderIndex, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)', [data.id, data.courseId, data.title, data.orderIndex || 0, now, now]);
            return section;
        }
        const store = getLocalStore();
        if (!store.sections)
            store.sections = [];
        store.sections.push(section);
        saveLocalStore(store);
        return section;
    },
    async updateSection(id, title) {
        if (useRealDB) {
            await execute('UPDATE lms_sections SET title = ?, updatedAt = ? WHERE id = ?', [title, new Date().toISOString(), id]);
            return;
        }
        const store = getLocalStore();
        const s = store.sections?.find((s) => s.id === id);
        if (s) {
            s.title = title;
            saveLocalStore(store);
        }
    },
    async deleteSection(id) {
        if (useRealDB) {
            await execute('DELETE FROM lms_sections WHERE id = ?', [id]);
            return;
        }
        const store = getLocalStore();
        store.sections = store.sections?.filter((s) => s.id !== id) || [];
        saveLocalStore(store);
    },
    // LESSONS
    async getLessonsBySectionId(sectionId) {
        if (useRealDB) {
            return query('SELECT * FROM lms_lessons WHERE sectionId = ? ORDER BY orderIndex ASC', [sectionId]);
        }
        const store = getLocalStore();
        return (store.lessons || []).filter((l) => l.sectionId === sectionId).sort((a, b) => a.orderIndex - b.orderIndex);
    },
    async createLesson(data) {
        const now = new Date().toISOString();
        const lesson = { ...data, createdAt: now, updatedAt: now };
        if (useRealDB) {
            await execute(`INSERT INTO lms_lessons (id, sectionId, courseId, title, type, videoUrl, duration, durationSeconds, orderIndex, isFree, isPublished, liveClassType, liveScheduledAt, liveMeetingUrl, liveStatus, recordingUrl, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [data.id, data.sectionId, data.courseId, data.title, data.type, data.videoUrl, data.duration,
                data.durationSeconds || 0, data.orderIndex || 0, data.isFree || 0, data.isPublished || 1,
                data.liveClassType || null, data.liveScheduledAt || null, data.liveMeetingUrl || null,
                data.liveStatus || null, data.recordingUrl || null, now, now]);
            return lesson;
        }
        const store = getLocalStore();
        if (!store.lessons)
            store.lessons = [];
        store.lessons.push(lesson);
        saveLocalStore(store);
        return lesson;
    },
    async updateLesson(id, data) {
        const now = new Date().toISOString();
        if (useRealDB) {
            const allowed = ['title', 'type', 'videoUrl', 'duration', 'durationSeconds', 'orderIndex', 'isFree', 'isPublished', 'liveClassType', 'liveScheduledAt', 'liveMeetingUrl', 'liveStatus', 'recordingUrl'];
            const fields = Object.entries(data).filter(([k]) => allowed.includes(k)).map(([k]) => `\`${k}\` = ?`).join(', ');
            const values = Object.entries(data).filter(([k]) => allowed.includes(k)).map(([, v]) => v);
            if (!fields)
                return;
            await execute(`UPDATE lms_lessons SET ${fields}, updatedAt = ? WHERE id = ?`, [...values, now, id]);
            return;
        }
        const store = getLocalStore();
        const idx = store.lessons?.findIndex((l) => l.id === id);
        if (idx !== undefined && idx >= 0) {
            store.lessons[idx] = { ...store.lessons[idx], ...data, updatedAt: now };
            saveLocalStore(store);
        }
    },
    async deleteLesson(id) {
        if (useRealDB) {
            await execute('DELETE FROM lms_lessons WHERE id = ?', [id]);
            return;
        }
        const store = getLocalStore();
        store.lessons = store.lessons?.filter((l) => l.id !== id) || [];
        saveLocalStore(store);
    },
    // ENROLLMENTS
    async isEnrolled(userId, courseId) {
        if (useRealDB) {
            const r = await queryOne('SELECT id FROM enrollments WHERE userId = ? AND courseId = ? LIMIT 1', [userId, courseId]);
            return !!r;
        }
        const store = getLocalStore();
        return !!(store.enrollments || []).find((e) => e.userId === userId && e.courseId === courseId);
    },
    async createEnrollment(userId, courseId, paymentOrderId, amountPaid) {
        const now = new Date().toISOString();
        const id = `enr-${userId}-${courseId}-${Date.now()}`;
        const enrollment = { id, userId, courseId, paymentOrderId, amountPaid, enrolledAt: now, status: 'ACTIVE' };
        if (useRealDB) {
            await execute('INSERT INTO enrollments (id, userId, courseId, paymentOrderId, amountPaid, enrolledAt, status) VALUES (?, ?, ?, ?, ?, ?, ?)', [id, userId, courseId, paymentOrderId || null, amountPaid || 0, now, 'ACTIVE']);
            return enrollment;
        }
        const store = getLocalStore();
        if (!store.enrollments)
            store.enrollments = [];
        store.enrollments.push(enrollment);
        saveLocalStore(store);
        return enrollment;
    },
    async deleteEnrollment(userId, courseId) {
        if (useRealDB) {
            await execute('DELETE FROM enrollments WHERE userId = ? AND courseId = ?', [userId, courseId]);
            return true;
        }
        const store = getLocalStore();
        store.enrollments = (store.enrollments || []).filter((e) => !(e.userId === userId && e.courseId === courseId));
        saveLocalStore(store);
        return true;
    },
    async getUserEnrollments(userId) {
        if (useRealDB) {
            return query(`
        SELECT e.*, c.title, c.description, c.thumbnailUrl, c.duration, c.type, c.slug
        FROM enrollments e
        JOIN lms_courses c ON c.id = e.courseId
        WHERE e.userId = ?
        ORDER BY e.enrolledAt DESC
      `, [userId]);
        }
        const store = getLocalStore();
        const enrollments = (store.enrollments || []).filter((e) => e.userId === userId);
        return enrollments.map((e) => {
            const course = (store.courses || []).find((c) => c.id === e.courseId);
            return { ...e, ...course };
        });
    },
    // PROGRESS
    async getUserProgress(userId, courseId) {
        if (useRealDB) {
            return query('SELECT * FROM course_progress WHERE studentId = ? AND courseId = ?', [userId, courseId]);
        }
        const store = getLocalStore();
        return (store.progress || []).filter((p) => p.studentId === userId && p.courseId === courseId);
    },
    async saveProgress(userId, data) {
        const now = new Date().toISOString();
        if (useRealDB) {
            await execute(`INSERT INTO course_progress (studentId, courseId, lessonId, completed, watchedSeconds, lastPosition, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE completed = VALUES(completed), watchedSeconds = VALUES(watchedSeconds), lastPosition = VALUES(lastPosition), updatedAt = VALUES(updatedAt)`, [userId, data.courseId, data.lessonId, data.completed ? 1 : 0, data.watchedSeconds || 0, data.lastPosition || 0, now]);
            return true;
        }
        const store = getLocalStore();
        if (!store.progress)
            store.progress = [];
        const idx = store.progress.findIndex((p) => p.studentId === userId && p.lessonId === data.lessonId);
        if (idx >= 0) {
            store.progress[idx] = { ...store.progress[idx], ...data, studentId: userId, updatedAt: now };
        }
        else {
            store.progress.push({ studentId: userId, ...data, updatedAt: now });
        }
        saveLocalStore(store);
        return true;
    },
    async getStudentProgressMetrics(userId) {
        if (useRealDB) {
            const enrollments = await query('SELECT courseId FROM enrollments WHERE userId = ?', [userId]);
            const totalCourses = enrollments.length;
            const completed = await queryOne('SELECT COUNT(*) as cnt FROM course_progress WHERE studentId = ? AND completed = 1', [userId]);
            return { totalEnrolled: totalCourses, lessonsCompleted: completed?.cnt || 0 };
        }
        const store = getLocalStore();
        const userProgress = (store.progress || []).filter((p) => p.studentId === userId);
        const enrollments = (store.enrollments || []).filter((e) => e.userId === userId);
        return {
            totalEnrolled: enrollments.length,
            lessonsCompleted: userProgress.filter((p) => p.completed).length
        };
    },
    // QUIZZES
    async getQuizzesByCourseId(courseId) {
        if (useRealDB) {
            return query('SELECT * FROM lms_quizzes WHERE courseId = ? ORDER BY sequenceNumber ASC', [courseId]);
        }
        const store = getLocalStore();
        return (store.quizzes || []).filter((q) => q.courseId === courseId);
    },
    async createQuiz(data) {
        const now = new Date().toISOString();
        const quiz = { id: data.id || `quiz-${Date.now()}`, ...data, createdAt: now, updatedAt: now };
        if (useRealDB) {
            await execute(`INSERT INTO lms_quizzes (id, courseId, title, description, duration, totalMarks, passingMarks, sequenceNumber, isPublished, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [quiz.id, quiz.courseId, quiz.title, quiz.description || '', quiz.duration || 60, quiz.totalMarks || 100,
                quiz.passingMarks || 40, quiz.sequenceNumber || 1, quiz.isPublished ? 1 : 0, now, now]);
            return quiz;
        }
        const store = getLocalStore();
        if (!store.quizzes)
            store.quizzes = [];
        store.quizzes.push(quiz);
        saveLocalStore(store);
        return quiz;
    },
    async updateQuiz(id, data) {
        const now = new Date().toISOString();
        if (useRealDB) {
            await execute('UPDATE lms_quizzes SET title = ?, description = ?, duration = ?, isPublished = ?, updatedAt = ? WHERE id = ?', [data.title, data.description, data.duration, data.isPublished ? 1 : 0, now, id]);
            return;
        }
        const store = getLocalStore();
        const idx = store.quizzes?.findIndex((q) => q.id === id);
        if (idx !== undefined && idx >= 0) {
            store.quizzes[idx] = { ...store.quizzes[idx], ...data, updatedAt: now };
            saveLocalStore(store);
        }
    },
    async deleteQuiz(id) {
        if (useRealDB) {
            await execute('DELETE FROM lms_quizzes WHERE id = ?', [id]);
            return;
        }
        const store = getLocalStore();
        store.quizzes = store.quizzes?.filter((q) => q.id !== id) || [];
        saveLocalStore(store);
    },
    // QUESTIONS
    async getQuestionsByQuizId(quizId) {
        if (useRealDB) {
            return query('SELECT * FROM lms_questions WHERE quizId = ? ORDER BY orderIndex ASC', [quizId]);
        }
        const store = getLocalStore();
        return (store.questions || []).filter((q) => q.quizId === quizId);
    },
    async createQuestion(data) {
        const now = new Date().toISOString();
        const question = { id: data.id || `q-${Date.now()}`, ...data, createdAt: now };
        if (useRealDB) {
            await execute(`INSERT INTO lms_questions (id, quizId, questionText, type, options, correctAnswer, explanation, marks, orderIndex, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [question.id, question.quizId, question.questionText, question.type || 'MCQ',
                JSON.stringify(question.options || []), question.correctAnswer, question.explanation || '',
                question.marks || 1, question.orderIndex || 0, now]);
            return question;
        }
        const store = getLocalStore();
        if (!store.questions)
            store.questions = [];
        store.questions.push(question);
        saveLocalStore(store);
        return question;
    },
    async updateQuestion(id, data) {
        const now = new Date().toISOString();
        if (useRealDB) {
            await execute('UPDATE lms_questions SET questionText = ?, options = ?, correctAnswer = ?, explanation = ?, marks = ?, updatedAt = ? WHERE id = ?', [data.questionText, JSON.stringify(data.options || []), data.correctAnswer, data.explanation || '', data.marks || 1, now, id]);
            return true;
        }
        const store = getLocalStore();
        const idx = store.questions?.findIndex((q) => q.id === id);
        if (idx !== undefined && idx >= 0) {
            store.questions[idx] = { ...store.questions[idx], ...data, updatedAt: now };
            saveLocalStore(store);
            return true;
        }
        return false;
    },
    async deleteQuestion(id) {
        if (useRealDB) {
            await execute('DELETE FROM lms_questions WHERE id = ?', [id]);
            return;
        }
        const store = getLocalStore();
        store.questions = store.questions?.filter((q) => q.id !== id) || [];
        saveLocalStore(store);
    },
    // ASSIGNMENTS / MAINS TESTS
    async getAssignmentsByCourseId(courseId) {
        if (useRealDB) {
            return query('SELECT * FROM lms_assignments WHERE courseId = ? ORDER BY dueDate ASC', [courseId]);
        }
        const store = getLocalStore();
        return (store.assignments || []).filter((a) => a.courseId === courseId);
    },
    async getAssignmentsByTestSeriesId(testSeriesId) {
        return this.getAssignmentsByCourseId(testSeriesId);
    },
    async getAllMainsAssignments() {
        if (useRealDB) {
            return query('SELECT * FROM lms_assignments WHERE type = "MAINS" ORDER BY dueDate DESC');
        }
        const store = getLocalStore();
        return (store.assignments || []).filter((a) => a.type === 'MAINS');
    },
    async getAssignmentById(id) {
        if (useRealDB) {
            return queryOne('SELECT * FROM lms_assignments WHERE id = ? LIMIT 1', [id]);
        }
        const store = getLocalStore();
        return store.assignments?.find((a) => a.id === id) || null;
    },
    async createAssignment(data) {
        const now = new Date().toISOString();
        const assignment = { id: data.id || `assign-${Date.now()}`, ...data, createdAt: now };
        if (useRealDB) {
            await execute('INSERT INTO lms_assignments (id, courseId, title, description, type, dueDate, maxScore, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [assignment.id, assignment.courseId, assignment.title, assignment.description || '',
                assignment.type || 'MAINS', assignment.dueDate || null, assignment.maxScore || 100, now]);
            return assignment;
        }
        const store = getLocalStore();
        if (!store.assignments)
            store.assignments = [];
        store.assignments.push(assignment);
        saveLocalStore(store);
        return assignment;
    },
    async updateAssignment(id, data) {
        const now = new Date().toISOString();
        if (useRealDB) {
            await execute('UPDATE lms_assignments SET title = ?, description = ?, dueDate = ?, updatedAt = ? WHERE id = ?', [data.title, data.description, data.dueDate, now, id]);
            return;
        }
        const store = getLocalStore();
        const idx = store.assignments?.findIndex((a) => a.id === id);
        if (idx !== undefined && idx >= 0) {
            store.assignments[idx] = { ...store.assignments[idx], ...data, updatedAt: now };
            saveLocalStore(store);
        }
    },
    async deleteAssignment(id) {
        if (useRealDB) {
            await execute('DELETE FROM lms_assignments WHERE id = ?', [id]);
            return;
        }
        const store = getLocalStore();
        store.assignments = store.assignments?.filter((a) => a.id !== id) || [];
        saveLocalStore(store);
    },
    async getAssignmentSubmissions(assignmentId) {
        if (useRealDB) {
            return query(`
        SELECT s.*, u.fullName, u.email FROM assignment_submissions s
        JOIN users u ON u.id = s.userId
        WHERE s.assignmentId = ? ORDER BY s.submittedAt DESC
      `, [assignmentId]);
        }
        const store = getLocalStore();
        return (store.assignmentSubmissions || []).filter((s) => s.assignmentId === assignmentId);
    },
    async submitAssignmentResponse(userId, assignmentId, submissionUrl, submissionText) {
        const now = new Date().toISOString();
        const id = `sub-${userId}-${assignmentId}-${Date.now()}`;
        const sub = { id, userId, assignmentId, submissionUrl, submissionText, status: 'Submitted', submittedAt: now };
        if (useRealDB) {
            await execute('INSERT INTO assignment_submissions (id, userId, assignmentId, submissionUrl, submissionText, status, submittedAt) VALUES (?, ?, ?, ?, ?, ?, ?)', [id, userId, assignmentId, submissionUrl, submissionText || null, 'Submitted', now]);
            return sub;
        }
        const store = getLocalStore();
        if (!store.assignmentSubmissions)
            store.assignmentSubmissions = [];
        store.assignmentSubmissions.push(sub);
        saveLocalStore(store);
        return sub;
    },
    async getStudentSubmissionForTest(userId, assignmentId) {
        if (useRealDB) {
            return queryOne('SELECT * FROM assignment_submissions WHERE userId = ? AND assignmentId = ? LIMIT 1', [userId, assignmentId]);
        }
        const store = getLocalStore();
        return store.assignmentSubmissions?.find((s) => s.userId === userId && s.assignmentId === assignmentId) || null;
    },
    async getStudentMainsSubmissions(userId) {
        if (useRealDB) {
            return query(`
        SELECT s.*, a.title as testTitle FROM assignment_submissions s
        JOIN lms_assignments a ON a.id = s.assignmentId
        WHERE s.userId = ? ORDER BY s.submittedAt DESC
      `, [userId]);
        }
        const store = getLocalStore();
        return (store.assignmentSubmissions || []).filter((s) => s.userId === userId);
    },
    async getAllMainsSubmissionsForAdmin() {
        if (useRealDB) {
            return query(`
        SELECT s.*, u.fullName, u.email, a.title as testTitle
        FROM assignment_submissions s
        JOIN users u ON u.id = s.userId
        JOIN lms_assignments a ON a.id = s.assignmentId
        ORDER BY s.submittedAt DESC
      `);
        }
        const store = getLocalStore();
        return store.assignmentSubmissions || [];
    },
    async evaluateMainsSubmission(submissionId, data) {
        const now = new Date().toISOString();
        if (useRealDB) {
            await execute('UPDATE assignment_submissions SET grade = ?, feedback = ?, evaluatedCopyUrl = ?, status = ?, evaluatedAt = ? WHERE id = ?', [data.grade, data.feedback, data.evaluatedCopyUrl, data.status || 'Evaluated', now, submissionId]);
            return true;
        }
        const store = getLocalStore();
        const sub = store.assignmentSubmissions?.find((s) => s.id === submissionId);
        if (sub) {
            Object.assign(sub, data, { evaluatedAt: now });
            saveLocalStore(store);
            return true;
        }
        return false;
    },
    async getAllStudentQuizAttempts(userId) {
        if (useRealDB) {
            return query('SELECT * FROM quiz_attempts WHERE userId = ? ORDER BY completedAt DESC', [userId]);
        }
        const store = getLocalStore();
        return (store.quizAttempts || []).filter((a) => a.userId === userId);
    },
    async getQuizAttemptsByUserAndQuiz(userId, quizId) {
        if (useRealDB) {
            return query('SELECT * FROM quiz_attempts WHERE userId = ? AND quizId = ? ORDER BY completedAt DESC', [userId, quizId]);
        }
        const store = getLocalStore();
        return (store.quizAttempts || []).filter((a) => a.userId === userId && a.quizId === quizId);
    },
    async getTestSeriesEnrolledStudents(testSeriesId) {
        if (useRealDB) {
            return query(`
        SELECT u.id, u.fullName, u.email, u.mobile, e.enrolledAt, e.amountPaid
        FROM enrollments e JOIN users u ON u.id = e.userId
        WHERE e.courseId = ? ORDER BY e.enrolledAt DESC
      `, [testSeriesId]);
        }
        const store = getLocalStore();
        const enrollments = (store.enrollments || []).filter((e) => e.courseId === testSeriesId);
        return enrollments.map((e) => {
            const user = store.users?.find((u) => u.id === e.userId);
            return { ...e, ...user };
        });
    },
    // PAYMENTS
    async createPayment(data) {
        const now = new Date().toISOString();
        const payment = { id: data.id || `pay-${Date.now()}`, ...data, createdAt: now };
        if (useRealDB) {
            await execute('INSERT INTO payments (id, userId, courseId, razorpayOrderId, razorpayPaymentId, amount, status, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [payment.id, payment.userId, payment.courseId, payment.razorpayOrderId, payment.razorpayPaymentId || null, payment.amount, payment.status || 'CREATED', now]);
            return payment;
        }
        const store = getLocalStore();
        if (!store.payments)
            store.payments = [];
        store.payments.push(payment);
        saveLocalStore(store);
        return payment;
    },
    async updatePayment(id, data) {
        if (useRealDB) {
            await execute('UPDATE payments SET status = ?, razorpayPaymentId = ?, updatedAt = ? WHERE id = ? OR razorpayOrderId = ?', [data.status, data.razorpayPaymentId || null, new Date().toISOString(), id, id]);
            return;
        }
        const store = getLocalStore();
        const payment = store.payments?.find((p) => p.id === id || p.razorpayOrderId === id);
        if (payment) {
            Object.assign(payment, data);
            saveLocalStore(store);
        }
    },
    async findPaymentByRazorpayOrderId(orderId) {
        if (useRealDB) {
            return queryOne('SELECT * FROM payments WHERE razorpayOrderId = ? LIMIT 1', [orderId]);
        }
        const store = getLocalStore();
        return store.payments?.find((p) => p.razorpayOrderId === orderId) || null;
    },
    async getPaymentsByUser(userId) {
        if (useRealDB) {
            return query('SELECT p.*, c.title as courseTitle FROM payments p LEFT JOIN lms_courses c ON c.id = p.courseId WHERE p.userId = ? ORDER BY p.createdAt DESC', [userId]);
        }
        const store = getLocalStore();
        return (store.payments || []).filter((p) => p.userId === userId);
    },
    async getAllPayments() {
        if (useRealDB) {
            return query('SELECT p.*, u.fullName, u.email, c.title as courseTitle FROM payments p LEFT JOIN users u ON u.id = p.userId LEFT JOIN lms_courses c ON c.id = p.courseId ORDER BY p.createdAt DESC');
        }
        return getLocalStore().payments || [];
    },
    // FACULTY
    async getFaculty() {
        if (useRealDB) {
            return query('SELECT * FROM faculty ORDER BY displayOrder ASC');
        }
        return getLocalStore().faculty || [];
    },
    async createFaculty(data) {
        const now = new Date().toISOString();
        const faculty = { id: data.id || `fac-${Date.now()}`, ...data, createdAt: now };
        if (useRealDB) {
            await execute('INSERT INTO faculty (id, name, role, bio, experience, avatar, displayOrder, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [faculty.id, faculty.name, faculty.role, faculty.bio || '', faculty.experience || '', faculty.avatar || '', faculty.displayOrder || 0, now]);
            return faculty;
        }
        const store = getLocalStore();
        if (!store.faculty)
            store.faculty = [];
        store.faculty.push(faculty);
        saveLocalStore(store);
        return faculty;
    },
    async updateFaculty(id, data) {
        if (useRealDB) {
            await execute('UPDATE faculty SET name = ?, role = ?, bio = ?, experience = ?, avatar = ?, updatedAt = ? WHERE id = ?', [data.name, data.role, data.bio, data.experience, data.avatar, new Date().toISOString(), id]);
            return;
        }
        const store = getLocalStore();
        const idx = store.faculty?.findIndex((f) => f.id === id);
        if (idx !== undefined && idx >= 0) {
            store.faculty[idx] = { ...store.faculty[idx], ...data };
            saveLocalStore(store);
        }
    },
    async deleteFaculty(id) {
        if (useRealDB) {
            await execute('DELETE FROM faculty WHERE id = ?', [id]);
            return;
        }
        const store = getLocalStore();
        store.faculty = store.faculty?.filter((f) => f.id !== id) || [];
        saveLocalStore(store);
    },
    // CHAT MESSAGES
    async getChatMessages(courseId, limit = 100) {
        if (useRealDB) {
            return query('SELECT m.*, u.fullName, u.role FROM chat_messages m JOIN users u ON u.id = m.userId WHERE m.courseId = ? ORDER BY m.createdAt DESC LIMIT ?', [courseId, limit]);
        }
        const store = getLocalStore();
        return (store.chatMessages || []).filter((m) => m.courseId === courseId).slice(-limit);
    },
    async createChatMessage(data) {
        const now = new Date().toISOString();
        const msg = { id: `msg-${Date.now()}`, ...data, createdAt: now };
        if (useRealDB) {
            await execute('INSERT INTO chat_messages (id, courseId, userId, message, createdAt) VALUES (?, ?, ?, ?, ?)', [msg.id, msg.courseId, msg.userId, msg.message, now]);
            return msg;
        }
        const store = getLocalStore();
        if (!store.chatMessages)
            store.chatMessages = [];
        store.chatMessages.push(msg);
        saveLocalStore(store);
        return msg;
    },
    // BACKUP/RESTORE
    async exportBackup() {
        if (!useRealDB)
            return getLocalStore();
        const backup = {};
        const tables = ['users', 'sessions', 'otps', 'lms_courses', 'lms_sections', 'lms_lessons', 'enrollments', 'course_progress', 'lms_quizzes', 'lms_questions', 'quiz_attempts', 'lms_assignments', 'assignment_submissions', 'payments', 'faculty'];
        for (const table of tables) {
            try {
                backup[table] = await query(`SELECT * FROM ${table}`);
            }
            catch (_) {
                backup[table] = [];
            }
        }
        return backup;
    },
    async importBackup(data) {
        if (!useRealDB) {
            saveLocalStore(data);
            return true;
        }
        return true;
    }
};
// Connection test on startup
async function testDBConnection() {
    if (!useRealDB) {
        console.log('[DB] ✅ Using local JSON store (USE_LOCAL_DB=true or no DB config)');
        return;
    }
    try {
        const conn = await getPool().getConnection();
        await conn.ping();
        conn.release();
        console.log(`[DB] ✅ MySQL connected to ${dbConfig.host}/${dbConfig.database}`);
    }
    catch (err) {
        console.error('[DB] ❌ MySQL connection failed:', err.message);
    }
}
exports.testDBConnection = testDBConnection;
