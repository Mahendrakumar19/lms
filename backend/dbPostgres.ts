// PostgreSQL Database Layer for 25K Students
// Replaces the JSON file-based db.ts

import { pool, query, queryOne, execute, withTransaction, paginate, healthCheck, closePool } from './config/database';
import { initRedis, closeRedis, redis, setSession, getSession, deleteSession } from './config/redis';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import fs from 'fs';
import path from 'path';

// ============================================
// INITIALIZATION
// ============================================

let initialized = false;

export async function initializeDatabase(): Promise<void> {
  if (initialized) return;

  try {
    // Test PostgreSQL connection
    const dbHealthy = await healthCheck();
    if (!dbHealthy) {
      throw new Error('PostgreSQL connection failed');
    }
    console.log('[DB] PostgreSQL connected');
    try {
      await execute('ALTER TABLE lessons ADD COLUMN IF NOT EXISTS live_stream_key VARCHAR(255)');
      await execute('ALTER TABLE lessons ADD COLUMN IF NOT EXISTS playback_hls_url TEXT');
      await execute('ALTER TABLE lessons ADD COLUMN IF NOT EXISTS custom_rtmp_url TEXT');
      await execute('ALTER TABLE lessons ADD COLUMN IF NOT EXISTS live_class_type VARCHAR(50)');
      await execute('ALTER TABLE lessons ADD COLUMN IF NOT EXISTS live_meeting_url TEXT');
      await execute('ALTER TABLE lessons ADD COLUMN IF NOT EXISTS is_live BOOLEAN DEFAULT false');
      await execute('ALTER TABLE lessons ADD COLUMN IF NOT EXISTS notes_pdf_url TEXT');
      await execute('ALTER TABLE lessons ADD COLUMN IF NOT EXISTS recording_url TEXT');
      await execute('ALTER TABLE lessons ADD COLUMN IF NOT EXISTS dpp_pdf_url TEXT');
      await execute('ALTER TABLE lessons ADD COLUMN IF NOT EXISTS solution_pdf_url TEXT');
      await execute('ALTER TABLE lessons ADD COLUMN IF NOT EXISTS live_scheduled_at TIMESTAMPTZ');
      await execute('ALTER TABLE courses ADD COLUMN IF NOT EXISTS owner_id VARCHAR(64)');
      await execute('ALTER TABLE courses ADD COLUMN IF NOT EXISTS university_id VARCHAR(64)');
      await execute('ALTER TABLE courses ADD COLUMN IF NOT EXISTS instructor_id VARCHAR(64)');
      await execute(`
        CREATE TABLE IF NOT EXISTS organizations (
          id VARCHAR(64) PRIMARY KEY,
          name VARCHAR(160) NOT NULL,
          slug VARCHAR(120) UNIQUE NOT NULL,
          is_active BOOLEAN NOT NULL DEFAULT true,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await execute(`INSERT INTO organizations (id, name, slug) VALUES ('default-org', 'Default Organization', 'default') ON CONFLICT (id) DO NOTHING`);
      await execute('ALTER TABLE users ADD COLUMN IF NOT EXISTS organization_id VARCHAR(64) DEFAULT \'default-org\'');
      await execute('ALTER TABLE courses ADD COLUMN IF NOT EXISTS organization_id VARCHAR(64) DEFAULT \'default-org\'');
      await execute('ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS organization_id VARCHAR(64) DEFAULT \'default-org\'');
      await execute('ALTER TABLE payments ADD COLUMN IF NOT EXISTS organization_id VARCHAR(64) DEFAULT \'default-org\'');
      await execute('ALTER TABLE faculty ADD COLUMN IF NOT EXISTS organization_id VARCHAR(64) DEFAULT \'default-org\'');

      // Backfill NULL or orphaned organization_id values safely
      for (const tbl of ['users', 'courses', 'enrollments', 'payments']) {
        await execute(`UPDATE ${tbl} SET organization_id = 'default-org' WHERE organization_id IS NULL OR organization_id NOT IN (SELECT id FROM organizations)`);
        await execute(`CREATE INDEX IF NOT EXISTS idx_${tbl}_organization_id ON ${tbl}(organization_id)`);
        await execute(`DO $$ BEGIN ALTER TABLE ${tbl} ADD CONSTRAINT fk_${tbl}_organization FOREIGN KEY (organization_id) REFERENCES organizations(id); EXCEPTION WHEN duplicate_object THEN NULL; END $$;`);
      }
    } catch {}

    // Ensure online_exam_sessions exists
    try {
      await execute(`
        CREATE TABLE IF NOT EXISTS online_exam_sessions (
          id VARCHAR(64) PRIMARY KEY,
          exam_id VARCHAR(64),
          user_id VARCHAR(64),
          attempt_id VARCHAR(64),
          device_fingerprint VARCHAR(255),
          ip_address VARCHAR(64),
          user_agent TEXT,
          status VARCHAR(40) DEFAULT 'active',
          started_at TIMESTAMPTZ DEFAULT NOW(),
          ended_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ DEFAULT NOW()
        )
      `);
    } catch {}

    // Auto-run SQL migrations for tables not in schema.prisma (audit_logs, online_exam_sessions, etc.)
    const migrationFiles = [
      '002_btech_admission_system.sql',
      '003_system_control.sql',
      '004_exam_security_fixed2.sql',
      '005_proctoring_session_fixes.sql',
      '006_invigilator_assignments.sql',
    ];
    for (const file of migrationFiles) {
      try {
        const sqlPath = path.join(__dirname, '..', 'migrations', file);
        const altSqlPath = path.join(__dirname, 'migrations', file);
        const targetPath = fs.existsSync(sqlPath) ? sqlPath : fs.existsSync(altSqlPath) ? altSqlPath : null;
        if (targetPath) {
          const sql = fs.readFileSync(targetPath, 'utf-8');
          await pool.query(sql);
        }
      } catch (migErr: any) {
        console.warn(`[DB] Migration ${file} note:`, migErr?.message || migErr);
      }
    }

    // Initialize Redis (optional in production if REDIS_URL is not set)
    try {
      await initRedis();
      console.log('[DB] Redis connected');
    } catch (redisErr) {
      console.warn('[DB] Redis unavailable, continuing without Redis:', (redisErr as any)?.message || redisErr);
    }

    initialized = true;
    console.log('[DB] Database layer initialized');
  } catch (err) {
    console.error('[DB] Initialization failed:', err);
    throw err;
  }
}

export async function shutdownDatabase(): Promise<void> {
  await closePool();
  await closeRedis();
  console.log('[DB] Database connections closed');
}

// Re-export healthCheck as testDBConnection for backward compatibility
export { healthCheck as testDBConnection };

// ============================================
// AUTH DATABASE LAYER
// ============================================

export const authDB = {
  async findUserByEmail(email: string): Promise<any | null> {
    return queryOne(
      `SELECT
        id, full_name as "fullName", email, mobile, password_hash as "passwordHash",
        role, avatar_url as "avatarUrl", state, district, target_exam as "targetExam",
        is_email_verified as "isEmailVerified", is_active as "isActive",
        last_login_at as "lastLoginAt", created_at as "createdAt", updated_at as "updatedAt"
      FROM users WHERE email = $1 LIMIT 1`,
      [email.toLowerCase()]
    );
  },

  async findUserByMobile(mobile: string): Promise<any | null> {
    return queryOne(
      `SELECT
        id, full_name as "fullName", email, mobile, password_hash as "passwordHash",
        role, avatar_url as "avatarUrl", state, district, target_exam as "targetExam",
        is_email_verified as "isEmailVerified", is_active as "isActive",
        last_login_at as "lastLoginAt", created_at as "createdAt", updated_at as "updatedAt"
      FROM users WHERE mobile = $1`,
      [mobile]
    );
  },

  async findUserById(id: string): Promise<any | null> {
    return queryOne(
      `SELECT
        id, full_name as "fullName", email, mobile, password_hash as "passwordHash",
        role, avatar_url as "avatarUrl", state, district, target_exam as "targetExam",
        is_email_verified as "isEmailVerified", is_active as "isActive",
        last_login_at as "lastLoginAt", created_at as "createdAt", updated_at as "updatedAt"
      FROM users WHERE id = $1`,
      [id]
    );
  },

  async createUser(data: {
    fullName: string; email: string; mobile: string;
    passwordHash: string; role: string; targetExam: string;
    isEmailVerified: boolean; isActive: boolean;
  }): Promise<any> {
    const id = uuidv4();
    const now = new Date().toISOString();

    const user = {
      id,
      ...data,
      avatarUrl: null,
      state: null,
      district: null,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: null
    };

    await execute(
      `INSERT INTO "users" ("id", "full_name", "email", "mobile", "password_hash", "role", "target_exam", "is_email_verified", "is_active", "created_at", "updated_at")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [id, data.fullName, data.email.toLowerCase(), data.mobile, data.passwordHash, data.role,
       data.targetExam, data.isEmailVerified, data.isActive, now, now]
    );

    return user;
  },

  async updateProfile(id: string, data: any): Promise<void> {
    const allowedFields = ['fullName', 'mobile', 'targetExam', 'avatarUrl', 'state', 'district', 'isActive'];
    const fieldToColumn: Record<string, string> = {
      fullName: 'full_name',
      mobile: 'mobile',
      targetExam: 'target_exam',
      avatarUrl: 'avatar_url',
      state: 'state',
      district: 'district',
      isActive: 'is_active'
    };
    const updates: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    for (const [key, value] of Object.entries(data)) {
      if (allowedFields.includes(key) && value !== undefined) {
        const column = fieldToColumn[key];
        updates.push(`${column} = $${paramIndex}`);
        values.push(value);
        paramIndex++;
      }
    }

    if (updates.length === 0) return;

    updates.push(`updated_at = $${paramIndex}`);
    values.push(new Date().toISOString());
    values.push(id);

    await execute(
      `UPDATE users SET ${updates.join(', ')} WHERE id = $${paramIndex + 1}`,
      values
    );
  },

  async updateLastLogin(id: string): Promise<void> {
    const now = new Date().toISOString();
    await execute('UPDATE "users" SET "last_login_at" = $1, "updated_at" = $1 WHERE "id" = $2', [now, id]);
  },

  async updatePassword(id: string, passwordHash: string): Promise<void> {
    await execute('UPDATE "users" SET "password_hash" = $1, "updated_at" = $2 WHERE "id" = $3', [passwordHash, new Date().toISOString(), id]);
  },

  async verifyUserEmail(id: string): Promise<void> {
    const now = new Date().toISOString();
    await execute('UPDATE "users" SET "is_email_verified" = true, "updated_at" = $1 WHERE "id" = $2', [now, id]);
  },

  async updateUserActiveStatus(id: string, isActive: boolean): Promise<boolean> {
    const result = await execute('UPDATE users SET is_active = $1, updated_at = $2 WHERE id = $3', [isActive, new Date().toISOString(), id]);
    return result.rowCount > 0;
  },

  async deleteUser(id: string): Promise<boolean> {
    const result = await execute('DELETE FROM users WHERE id = $1', [id]);
    return result.rowCount > 0;
  },

  async getAllUsers(): Promise<any[]> {
    return query(`
      SELECT
        id, full_name as "fullName", email, mobile, role,
        organization_id as "organizationId",
        is_active as "isActive", is_email_verified as "isEmailVerified",
        target_exam as "targetExam", created_at as "createdAt", updated_at as "updatedAt",
        last_login_at as "lastLoginAt"
      FROM users
      ORDER BY created_at DESC
    `);
  },

  async getUserById(id: string): Promise<any | null> {
    return queryOne(`
      SELECT
        id, full_name as "fullName", email, mobile, role,
        organization_id as "organizationId",
        is_active as "isActive", is_email_verified as "isEmailVerified",
        target_exam as "targetExam", created_at as "createdAt", updated_at as "updatedAt",
        last_login_at as "lastLoginAt"
      FROM users WHERE id = $1`,
      [id]
    );
  },

  async getUsersWithEnrollments(organizationId: string): Promise<any[]> {
    return query(`
      SELECT
        u.id, u.full_name as "fullName", u.email, u.mobile, u.role,
        u.is_active as "isActive", u.is_email_verified as "isEmailVerified",
        u.target_exam as "targetExam", u.created_at as "createdAt", u.updated_at as "updatedAt",
        COUNT(DISTINCT e.course_id) as "enrolledCourses"
      FROM users u
      LEFT JOIN enrollments e ON e.user_id = u.id AND e.status = 'ACTIVE'
      WHERE COALESCE(u.organization_id, 'default-org') = $1
      GROUP BY u.id
      ORDER BY u.created_at DESC
    `, [organizationId]);
  },

  // OTP Management
  async createOTP(identifier: string, type: string, otpHash: string, purpose: string, expiresAt: Date): Promise<void> {
    const id = uuidv4();
    const now = new Date().toISOString();
    await execute(
      `INSERT INTO otps (id, identifier, type, otp_hash, purpose, expires_at, attempts, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, 0, $7)`,
      [id, identifier, type, otpHash, purpose, expiresAt.toISOString(), now]
    );
  },

  async getLatestOTP(identifier: string, type: string, purpose: string): Promise<any | null> {
    return queryOne(
      `SELECT
        id, identifier, type, otp_hash as "otpHash", purpose,
        expires_at as "expiresAt", attempts,
        used_at as "usedAt", created_at as "createdAt"
      FROM otps WHERE identifier = $1 AND type = $2 AND purpose = $3 ORDER BY created_at DESC LIMIT 1`,
      [identifier, type, purpose]
    );
  },

  async incrementOTPAttempts(id: string): Promise<void> {
    await execute('UPDATE otps SET attempts = attempts + 1 WHERE id = $1', [id]);
  },

  async markOTPUsed(id: string): Promise<void> {
    await execute('UPDATE otps SET used_at = $1 WHERE id = $2', [new Date().toISOString(), id]);
  },

  // Session Management (Redis-backed)
  async createSession(userId: string, sessionId: string, refreshToken: string, expiresAt: Date): Promise<void> {
    const now = new Date().toISOString();
    await execute(
      `INSERT INTO sessions (id, user_id, refresh_token, expires_at, created_at)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id) DO UPDATE SET refresh_token = EXCLUDED.refresh_token, expires_at = EXCLUDED.expires_at`,
      [sessionId, userId, refreshToken, expiresAt.toISOString(), now]
    );

    // Also store in Redis for fast lookup
    await setSession(sessionId, { userId, refreshToken, expiresAt: expiresAt.toISOString() },
      Math.floor((expiresAt.getTime() - Date.now()) / 1000));
  },

  async findSession(userId: string, sessionId: string): Promise<any | null> {
    // Try Redis first
    const redisSession = await getSession(sessionId);
    if (redisSession && redisSession.userId === userId) {
      return redisSession;
    }

    // Fallback to DB
    return queryOne(
      `SELECT
        id, user_id as "userId", refresh_token as "refreshToken",
        expires_at as "expiresAt", created_at as "createdAt"
      FROM sessions WHERE id = $1 AND user_id = $2 LIMIT 1`,
      [sessionId, userId]
    );
  },

  async deleteSession(sessionId: string): Promise<void> {
    await execute('DELETE FROM sessions WHERE id = $1', [sessionId]);
    await deleteSession(sessionId);
  },

  async deleteAllUserSessions(userId: string): Promise<void> {
    await execute('DELETE FROM sessions WHERE user_id = $1', [userId]);
    // Note: Redis sessions would need pattern deletion - handled separately if needed
  }
};

// ============================================
// LMS DATABASE LAYER
// ============================================

// Type definitions for live class methods
interface LiveClassMethods {
  getLiveClassesByCourseId(courseId: string): Promise<any[]>;
  getLiveClassesByCourseIds(courseIds: string[]): Promise<any[]>;
  getLiveClassById(id: string): Promise<any | null>;
  createLiveClass(data: any): Promise<any>;
  updateLiveClass(id: string, data: any): Promise<any | null>;
  deleteLiveClass(id: string): Promise<boolean>;
  getLiveClassRegistrations(liveClassId: string): Promise<any[]>;
  getLiveClassRegistrationsByUser(userId: string): Promise<any[]>;
  getLiveClassRegistration(userId: string, liveClassId: string): Promise<any | null>;
  createLiveClassRegistration(userId: string, liveClassId: string): Promise<any>;
  unregisterFromLiveClass(userId: string, liveClassId: string): Promise<boolean>;
  getLiveClassAttendees(liveClassId: string, status?: string, limit?: number, offset?: number): Promise<any[]>;
  createLiveClassSession(data: any): Promise<any>;
  leaveLiveClassSession(liveClassId: string, userId: string): Promise<boolean>;
  getCurrentLiveClassSession(liveClassId: string, userId: string): Promise<any | null>;
}

// Raised when a write would link records that belong to different organizations.
export class TenantMismatchError extends Error {
  status = 403;
  code = 'TENANT_MISMATCH';
  constructor(message = 'Cross-organization access denied') {
    super(message);
    this.name = 'TenantMismatchError';
  }
}

// razorpay_signature is deliberately left out: it must never reach an API response.
const PAYMENT_COLUMNS = `
  p.id, p.user_id, p.course_id, p.razorpay_order_id, p.razorpay_payment_id,
  p.amount, p.currency, p.status, p.method, p.email, p.contact, p.fee, p.tax,
  p.error_code, p.error_description, p.organization_id, p.created_at, p.updated_at`;

export const lmsDB: any = {
  // COURSES
  async getCourses(includeUnpublished = false): Promise<any[]> {
    const sql = includeUnpublished
      ? `SELECT
          c.id, c.title, c.description, c.type, c.slug, c.duration, c.fee, c.price,
          c.discounted_price as "discountedPrice", c.thumbnail_url as "thumbnailUrl",
          c.badge, c.is_published as "isPublished", c.organization_id as "organizationId",
          c.instructor_id as "instructorId", c.created_at as "createdAt",
          c.updated_at as "updatedAt",
          COALESCE((SELECT COUNT(*) FROM enrollments e WHERE e.course_id = c.id AND e.status = 'ACTIVE'), 0)::int as enrollments
        FROM courses c ORDER BY c.created_at DESC`
      : `SELECT
          c.id, c.title, c.description, c.type, c.slug, c.duration, c.fee, c.price,
          c.discounted_price as "discountedPrice", c.thumbnail_url as "thumbnailUrl",
          c.badge, c.is_published as "isPublished", c.organization_id as "organizationId",
          c.instructor_id as "instructorId", c.created_at as "createdAt",
          c.updated_at as "updatedAt",
          COALESCE((SELECT COUNT(*) FROM enrollments e WHERE e.course_id = c.id AND e.status = 'ACTIVE'), 0)::int as enrollments
        FROM courses c WHERE c.is_published = true ORDER BY c.created_at DESC`;
    return query(sql);
  },

  async getCourseById(id: string): Promise<any | null> {
    const cols = `
      id, title, description, type, slug, duration, fee, price,
      discounted_price as "discountedPrice", thumbnail_url as "thumbnailUrl",
      badge, is_published as "isPublished", organization_id as "organizationId",
      instructor_id as "instructorId", created_at as "createdAt",
      updated_at as "updatedAt"
    `;
    // Check if id is a valid UUID format before querying
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (uuidRegex.test(id)) {
      const course = await queryOne(`SELECT ${cols} FROM courses WHERE id = $1 LIMIT 1`, [id]);
      if (course) return course;
    }
    // Fall back to slug lookup
    return queryOne(`SELECT ${cols} FROM courses WHERE slug = $1 LIMIT 1`, [id]);
  },

  async createCourse(data: any): Promise<any> {
    const id = data.id || uuidv4();
    const now = new Date().toISOString();
    const course = { id, ...data, createdAt: now, updatedAt: now, isPublished: data.isPublished ?? true };

    await execute(
      `INSERT INTO courses (id, title, description, type, slug, duration, fee, price, discounted_price, thumbnail_url, badge, is_published, organization_id, instructor_id, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
      [course.id, course.title, course.description || '', course.type || 'course', course.slug || course.id,
       course.duration || '', course.fee || '', course.price || 0, course.discountedPrice || null,
       course.thumbnailUrl || null, course.badge || null, course.isPublished,
       course.organizationId || 'default-org', course.instructorId || null, now, now]
    );
    return course;
  },

  async updateCourse(id: string, data: any): Promise<void> {
    const allowed = ['title', 'description', 'type', 'slug', 'duration', 'fee', 'price', 'discountedPrice', 'thumbnailUrl', 'badge', 'isPublished'];
    const updates: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    for (const [key, value] of Object.entries(data)) {
      if (allowed.includes(key) && value !== undefined) {
        const column = key.replace(/([A-Z])/g, '_$1').toLowerCase();
        updates.push(`${column} = $${paramIndex}`);
        values.push(value);
        paramIndex++;
      }
    }

    if (updates.length === 0) return;

    updates.push(`updated_at = $${paramIndex}`);
    values.push(new Date().toISOString());
    values.push(id);

    await execute(`UPDATE courses SET ${updates.join(', ')} WHERE id = $${paramIndex + 1}`, values);
  },

  async deleteCourse(id: string): Promise<void> {
    await execute('DELETE FROM courses WHERE id = $1', [id]);
  },

  async getTestSeriesById(id: string): Promise<any | null> {
    return this.getCourseById(id);
  },

  // SECTIONS
  async getSectionsByCourseId(courseId: string): Promise<any[]> {
    return query(
      `SELECT id, course_id as "courseId", title, description, order_index as "orderIndex",
              created_at as "createdAt", updated_at as "updatedAt"
       FROM sections WHERE course_id = $1 ORDER BY order_index ASC`,
      [courseId]
    );
  },

  async getSectionById(id: string): Promise<any | null> {
    return queryOne(
      `SELECT id, course_id as "courseId", title, description, order_index as "orderIndex",
              created_at as "createdAt", updated_at as "updatedAt"
       FROM sections WHERE id = $1 LIMIT 1`,
      [id]
    );
  },

  async createSection(data: any): Promise<any> {
    const id = data.id || uuidv4();
    const now = new Date().toISOString();
    const section = { id, ...data, createdAt: now, updatedAt: now };

    await execute(
      'INSERT INTO sections (id, course_id, title, description, order_index, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [section.id, section.courseId, section.title, section.description || '', section.orderIndex || 0, now, now]
    );
    return section;
  },

  async updateSection(id: string, data: string | { title?: string; description?: string; orderIndex?: number }): Promise<void> {
    const now = new Date().toISOString();
    if (typeof data === 'string') {
      await execute('UPDATE sections SET title = $1, updated_at = $2 WHERE id = $3', [data, now, id]);
      return;
    }
    const updates: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;
    if (data.title !== undefined) { updates.push(`title = $${paramIndex++}`); values.push(data.title); }
    if (data.description !== undefined) { updates.push(`description = $${paramIndex++}`); values.push(data.description); }
    if (data.orderIndex !== undefined) { updates.push(`order_index = $${paramIndex++}`); values.push(data.orderIndex); }
    if (updates.length === 0) return;
    updates.push(`updated_at = $${paramIndex++}`);
    values.push(now, id);
    await execute(`UPDATE sections SET ${updates.join(', ')} WHERE id = $${paramIndex}`, values);
  },

  async deleteSection(id: string): Promise<void> {
    await execute('DELETE FROM sections WHERE id = $1', [id]);
  },

  // LESSONS
  async getLessonsBySectionId(sectionId: string): Promise<any[]> {
    return query(
      `SELECT id, section_id as "sectionId", course_id as "courseId", title, type,
              video_url as "videoUrl", duration, duration_seconds as "durationSeconds",
              order_index as "orderIndex", is_free as "isFree", is_published as "isPublished",
              live_class_type as "liveClassType", live_scheduled_at as "liveScheduledAt",
              live_meeting_url as "liveMeetingUrl", live_status as "liveStatus",
              recording_url as "recordingUrl", live_stream_key as "liveStreamKey",
              playback_hls_url as "playbackHlsUrl", custom_rtmp_url as "customRtmpUrl",
              notes_pdf_url as "notesPdfUrl", dpp_pdf_url as "dppPdfUrl",
              created_at as "createdAt", updated_at as "updatedAt"
       FROM lessons WHERE section_id = $1 ORDER BY order_index ASC`,
      [sectionId]
    );
  },

  async getLessonById(id: string): Promise<any | null> {
    const result = await queryOne(
      `SELECT id, section_id as "sectionId", course_id as "courseId", title, type,
              video_url as "videoUrl", duration, duration_seconds as "durationSeconds",
              order_index as "orderIndex", is_free as "isFree", is_published as "isPublished",
              live_class_type as "liveClassType", live_scheduled_at as "liveScheduledAt",
              live_meeting_url as "liveMeetingUrl", live_status as "liveStatus",
              recording_url as "recordingUrl", live_stream_key as "liveStreamKey",
              playback_hls_url as "playbackHlsUrl", custom_rtmp_url as "customRtmpUrl",
              notes_pdf_url as "notesPdfUrl", dpp_pdf_url as "dppPdfUrl",
              created_at as "createdAt", updated_at as "updatedAt"
       FROM lessons WHERE id = $1 LIMIT 1`,
      [id]
    );
    return result || null;
  },

  async createLesson(data: any): Promise<any> {
    const id = data.id || uuidv4();
    const now = new Date().toISOString();
    const lesson = { id, ...data, createdAt: now, updatedAt: now };

    await execute(
      `INSERT INTO lessons (id, section_id, course_id, title, type, video_url, duration, duration_seconds, order_index, is_free, is_published, live_class_type, live_scheduled_at, live_meeting_url, live_status, recording_url, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)`,
      [lesson.id, lesson.sectionId, lesson.courseId, lesson.title, lesson.type, lesson.videoUrl, lesson.duration,
       lesson.durationSeconds || 0, lesson.orderIndex || 0, lesson.isFree || false, lesson.isPublished !== false,
       lesson.liveClassType || null, lesson.liveScheduledAt || null, lesson.liveMeetingUrl || null,
       lesson.liveStatus || null, lesson.recordingUrl || null, now, now]
    );
    return lesson;
  },

  async updateLesson(id: string, data: any): Promise<void> {
    const allowed = ['title', 'type', 'videoUrl', 'duration', 'durationSeconds', 'orderIndex', 'isFree', 'isPublished', 'liveClassType', 'liveScheduledAt', 'liveMeetingUrl', 'liveStatus', 'recordingUrl', 'playbackHlsUrl', 'customRtmpUrl', 'liveStreamKey', 'notesPdfUrl', 'dppPdfUrl'];
    const updates: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    for (const [key, value] of Object.entries(data)) {
      if (allowed.includes(key) && value !== undefined) {
        const column = key.replace(/([A-Z])/g, '_$1').toLowerCase();
        updates.push(`${column} = $${paramIndex}`);
        values.push(value);
        paramIndex++;
      }
    }

    if (updates.length === 0) return;

    updates.push(`updated_at = $${paramIndex}`);
    values.push(new Date().toISOString());
    values.push(id);

    await execute(`UPDATE lessons SET ${updates.join(', ')} WHERE id = $${paramIndex + 1}`, values);
  },

  async deleteLesson(id: string): Promise<void> {
    await execute('DELETE FROM lessons WHERE id = $1', [id]);
  },

  // ENROLLMENTS
  // organizationId must always come from the authenticated server-side context.
  async isEnrolled(userId: string, courseId: string): Promise<boolean> {
    const result = await queryOne(
      `SELECT e.id FROM enrollments e
       JOIN users u ON u.id = e.user_id
       JOIN courses c ON c.id = e.course_id
       WHERE e.user_id = $1 AND e.course_id = $2 AND e.status = 'ACTIVE'
         AND COALESCE(u.organization_id, 'default-org') = COALESCE(c.organization_id, 'default-org')
       LIMIT 1`,
      [userId, courseId]
    );
    return !!result;
  },

  async createEnrollment(userId: string, courseId: string, paymentOrderId: any, amountPaid: number, organizationId: string): Promise<any> {
    if (!organizationId) throw new TenantMismatchError('Organization context is required');
    const now = new Date().toISOString();
    const id = uuidv4();

    // The user and the course must both belong to organizationId, or nothing is inserted.
    const result = await execute(
      `INSERT INTO enrollments (id, user_id, course_id, payment_order_id, amount_paid, enrolled_at, status, organization_id, created_at, updated_at)
       SELECT $1::varchar, u.id, c.id, $4::varchar, $5::float8, $6::timestamp, 'ACTIVE', $7::varchar, $6::timestamp, $6::timestamp
       FROM users u CROSS JOIN courses c
       WHERE u.id = $2 AND c.id = $3
         AND COALESCE(u.organization_id, 'default-org') = $7::varchar
         AND COALESCE(c.organization_id, 'default-org') = $7::varchar`,
      [id, userId, courseId, paymentOrderId || null, amountPaid || 0, now, organizationId]
    );
    if (!result.rowCount) throw new TenantMismatchError();
    return { id, userId, courseId, paymentOrderId, amountPaid, organizationId, enrolledAt: now, status: 'ACTIVE' };
  },

  async deleteEnrollment(userId: string, courseId: string, organizationId: string): Promise<boolean> {
    const result = await execute(
      `DELETE FROM enrollments WHERE user_id = $1 AND course_id = $2 AND COALESCE(organization_id, 'default-org') = $3`,
      [userId, courseId, organizationId]
    );
    return (result.rowCount || 0) > 0;
  },

  async getUserEnrollments(userId: string, organizationId: string): Promise<any[]> {
    return query(`
      SELECT e.*, c.title, c.description, c.thumbnail_url, c.duration, c.type, c.slug
      FROM enrollments e
      JOIN courses c ON c.id = e.course_id
      WHERE e.user_id = $1 AND e.status = 'ACTIVE'
        AND COALESCE(e.organization_id, 'default-org') = $2
        AND COALESCE(c.organization_id, 'default-org') = $2
      ORDER BY e.enrolled_at DESC
    `, [userId, organizationId]);
  },

  async getCourseEnrollments(courseId: string, organizationId: string): Promise<any[]> {
    return query(`
      SELECT e.* FROM enrollments e
      JOIN courses c ON c.id = e.course_id
      WHERE e.course_id = $1 AND e.status = 'ACTIVE'
        AND COALESCE(e.organization_id, 'default-org') = $2
        AND COALESCE(c.organization_id, 'default-org') = $2
      ORDER BY e.enrolled_at DESC
    `, [courseId, organizationId]);
  },

  async getEnrollments(organizationId: string, limit = 100, offset = 0): Promise<any[]> {
    return query(`
      SELECT * FROM enrollments
      WHERE status = 'ACTIVE' AND COALESCE(organization_id, 'default-org') = $1
      ORDER BY enrolled_at DESC
      LIMIT $2 OFFSET $3
    `, [organizationId, limit, offset]);
  },

  async getSystemStats(organizationId: string): Promise<any> {
    const [totalUsers, totalEnrollments, activeUsers24h] = await Promise.all([
      queryOne(`SELECT COUNT(*) as cnt FROM users WHERE COALESCE(organization_id, 'default-org') = $1`, [organizationId]),
      queryOne(`SELECT COUNT(*) as cnt FROM enrollments WHERE status = 'ACTIVE' AND COALESCE(organization_id, 'default-org') = $1`, [organizationId]),
      queryOne(
        `SELECT COUNT(DISTINCT cp.student_id) as cnt FROM course_progress cp
         JOIN users u ON u.id = cp.student_id
         WHERE cp.updated_at > NOW() - INTERVAL '24 hours' AND COALESCE(u.organization_id, 'default-org') = $1`,
        [organizationId]
      )
    ]);
    return {
      totalUsers: parseInt(totalUsers?.cnt || '0'),
      totalEnrollments: parseInt(totalEnrollments?.cnt || '0'),
      activeUsers24h: parseInt(activeUsers24h?.cnt || '0')
    };
  },

  // PROGRESS
  async getUserProgress(userId: string, courseId: string): Promise<any[]> {
    return query('SELECT * FROM course_progress WHERE student_id = $1 AND course_id = $2', [userId, courseId]);
  },

  async saveProgress(userId: string, data: any): Promise<boolean> {
    const now = new Date().toISOString();
    await execute(
      `INSERT INTO course_progress (student_id, course_id, lesson_id, completed, watched_seconds, last_position, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (student_id, lesson_id) DO UPDATE SET completed = EXCLUDED.completed, watched_seconds = EXCLUDED.watched_seconds, last_position = EXCLUDED.last_position, updated_at = EXCLUDED.updated_at`,
      [userId, data.courseId, data.lessonId, data.completed ? true : false, data.watchedSeconds || 0, data.lastPosition || 0, now]
    );
    return true;
  },

  async getStudentProgressMetrics(userId: string): Promise<any> {
    const enrollments = await query('SELECT course_id FROM enrollments WHERE user_id = $1 AND status = \'ACTIVE\'', [userId]);
    const completed = await queryOne('SELECT COUNT(*) as cnt FROM course_progress WHERE student_id = $1 AND completed = true', [userId]);
    return { totalEnrolled: enrollments.length, lessonsCompleted: parseInt(completed?.cnt || '0') };
  },

  // QUIZZES
  async getQuizzesByCourseId(courseId: string): Promise<any[]> {
    return query('SELECT * FROM quizzes WHERE course_id = $1 ORDER BY sequence_number ASC', [courseId]);
  },

  async createQuiz(data: any): Promise<any> {
    const now = new Date().toISOString();
    const quiz = { id: data.id || uuidv4(), ...data, createdAt: now, updatedAt: now };

    await execute(
      `INSERT INTO quizzes (id, course_id, title, description, duration, total_marks, passing_marks, sequence_number, is_published, shuffle_questions, shuffle_options, show_results_immediately, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [quiz.id, quiz.courseId, quiz.title, quiz.description || '', quiz.duration || 60, quiz.totalMarks || 100,
       quiz.passingMarks || 40, quiz.sequenceNumber || 1, quiz.isPublished !== false, quiz.shuffleQuestions || false,
       quiz.shuffleOptions || false, quiz.showResultsImmediately !== false, now, now]
    );
    return quiz;
  },

  async updateQuiz(id: string, data: any): Promise<void> {
    const now = new Date().toISOString();
    await execute(
      'UPDATE quizzes SET title = $1, description = $2, duration = $3, is_published = $4, updated_at = $5 WHERE id = $6',
      [data.title, data.description, data.duration, data.isPublished !== false, now, id]
    );
  },

  async deleteQuiz(id: string): Promise<void> {
    await execute('DELETE FROM quizzes WHERE id = $1', [id]);
  },

  // QUESTIONS
  async getQuestionsByQuizId(quizId: string): Promise<any[]> {
    return query('SELECT * FROM questions WHERE quiz_id = $1 ORDER BY order_index ASC', [quizId]);
  },

  async createQuestion(data: any): Promise<any> {
    const now = new Date().toISOString();
    const question = { id: data.id || uuidv4(), ...data, createdAt: now, updatedAt: now };

    await execute(
      `INSERT INTO questions (id, quiz_id, question_text, type, options, correct_answer, explanation, marks, order_index, difficulty, tags, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [question.id, question.quizId, question.questionText, question.type || 'MCQ',
       JSON.stringify(question.options || []), JSON.stringify(question.correctAnswer), question.explanation || '',
       question.marks || 1, question.orderIndex || 0, question.difficulty || null, question.tags || null, now, now]
    );
    return question;
  },

  async updateQuestion(id: string, data: any): Promise<boolean> {
    const now = new Date().toISOString();
    const result = await execute(
      'UPDATE questions SET question_text = $1, options = $2, correct_answer = $3, explanation = $4, marks = $5, updated_at = $6 WHERE id = $7',
      [data.questionText, JSON.stringify(data.options || []), JSON.stringify(data.correctAnswer), data.explanation || '', data.marks || 1, now, id]
    );
    return result.rowCount > 0;
  },

  async deleteQuestion(id: string): Promise<void> {
    await execute('DELETE FROM questions WHERE id = $1', [id]);
  },

  // ASSIGNMENTS / MAINS TESTS
  async getAssignmentsByCourseId(courseId: string): Promise<any[]> {
    return query('SELECT * FROM assignments WHERE course_id = $1 ORDER BY due_date ASC', [courseId]);
  },

  async getAssignmentsByTestSeriesId(testSeriesId: string): Promise<any[]> {
    return this.getAssignmentsByCourseId(testSeriesId);
  },

  async getAllMainsAssignments(): Promise<any[]> {
    return query('SELECT * FROM assignments WHERE type = \'MAINS\' ORDER BY due_date DESC');
  },

  async getAssignmentById(id: string): Promise<any | null> {
    return queryOne('SELECT * FROM assignments WHERE id = $1 LIMIT 1', [id]);
  },

  async createAssignment(data: any): Promise<any> {
    const now = new Date().toISOString();
    const assignment = { id: data.id || uuidv4(), ...data, createdAt: now };

    await execute(
      'INSERT INTO assignments (id, course_id, title, description, type, due_date, max_score, instructions, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
      [assignment.id, assignment.courseId, assignment.title, assignment.description || '',
       assignment.type || 'MAINS', assignment.dueDate || null, assignment.maxScore || 100, assignment.instructions || null, now]
    );
    return assignment;
  },

  async updateAssignment(id: string, data: any): Promise<void> {
    const now = new Date().toISOString();
    await execute('UPDATE assignments SET title = $1, description = $2, due_date = $3, updated_at = $4 WHERE id = $5',
      [data.title, data.description, data.dueDate, now, id]);
  },

  async deleteAssignment(id: string): Promise<void> {
    await execute('DELETE FROM assignments WHERE id = $1', [id]);
  },

  async getAssignmentSubmissions(assignmentId: string): Promise<any[]> {
    return query(`
      SELECT s.*, u.full_name, u.email FROM assignment_submissions s
      JOIN users u ON u.id = s.user_id
      WHERE s.assignment_id = $1 ORDER BY s.submitted_at DESC
    `, [assignmentId]);
  },

  async submitAssignmentResponse(userId: string, assignmentId: string, submissionUrl: string, submissionText?: string): Promise<any> {
    const now = new Date().toISOString();
    const id = uuidv4();
    const sub = { id, userId, assignmentId, submissionUrl, submissionText, status: 'Submitted', submittedAt: now };

    await execute(
      'INSERT INTO assignment_submissions (id, user_id, assignment_id, submission_url, submission_text, status, submitted_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [id, userId, assignmentId, submissionUrl, submissionText || null, 'Submitted', now]
    );
    return sub;
  },

  async getStudentSubmissionForTest(userId: string, assignmentId: string): Promise<any | null> {
    return queryOne('SELECT * FROM assignment_submissions WHERE user_id = $1 AND assignment_id = $2 LIMIT 1', [userId, assignmentId]);
  },

  async getStudentMainsSubmissions(userId: string): Promise<any[]> {
    return query(`
      SELECT s.*, a.title as test_title FROM assignment_submissions s
      JOIN assignments a ON a.id = s.assignment_id
      WHERE s.user_id = $1 ORDER BY s.submitted_at DESC
    `, [userId]);
  },

  async getAllMainsSubmissionsForAdmin(): Promise<any[]> {
    return query(`
      SELECT s.*, u.full_name, u.email, a.title as test_title
      FROM assignment_submissions s
      JOIN users u ON u.id = s.user_id
      JOIN assignments a ON a.id = s.assignment_id
      ORDER BY s.submitted_at DESC
    `);
  },

  async evaluateMainsSubmission(submissionId: string, data: any): Promise<boolean> {
    const now = new Date().toISOString();
    const result = await execute(
      'UPDATE assignment_submissions SET grade = $1, feedback = $2, evaluated_copy_url = $3, status = $4, evaluated_at = $5, evaluated_by = $6 WHERE id = $7',
      [data.grade, data.feedback, data.evaluatedCopyUrl, data.status || 'Evaluated', now, data.evaluatedBy, submissionId]
    );
    return result.rowCount > 0;
  },

  async getAllStudentQuizAttempts(userId: string): Promise<any[]> {
    return query('SELECT * FROM quiz_attempts WHERE user_id = $1 ORDER BY completed_at DESC', [userId]);
  },

  async getStudentExamResults(userId: string): Promise<any[]> {
    // Get all completed attempts for the user with quiz and course details
    const attempts = await query(
      `SELECT qa.*, q.title as quiz_title, c.title as course_title
       FROM quiz_attempts qa
       JOIN quizzes q ON q.id = qa.quiz_id
       JOIN courses c ON c.id = q.course_id
       WHERE qa.user_id = $1 AND qa.status = 'completed'
       ORDER BY qa.completed_at DESC`,
      [userId]
    );

    // For each attempt, calculate rank and percentile
    const results = await Promise.all(attempts.map(async (attempt: any) => {
      // Get total students who took this quiz
      const totalStudentsRes = await queryOne(
        'SELECT COUNT(DISTINCT user_id) as count FROM quiz_attempts WHERE quiz_id = $1 AND status = $2',
        [attempt.quiz_id, 'completed']
      );
      const totalStudents = parseInt(totalStudentsRes?.count || '0');

      // Get rank - count how many students scored higher
      const rankRes = await queryOne(
        `SELECT COUNT(*) + 1 as rank FROM quiz_attempts
         WHERE quiz_id = $1 AND status = 'completed' AND score > $2`,
        [attempt.quiz_id, attempt.score]
      );
      const rank = parseInt(rankRes?.rank || '1');

      const percentage = attempt.total_marks > 0 ? (attempt.score / attempt.total_marks) * 100 : 0;
      const percentile = totalStudents > 0 ? ((totalStudents - rank + 1) / totalStudents) * 100 : 0;

      return {
        id: attempt.id,
        examId: attempt.exam_session_id || '',
        attemptId: attempt.id,
        quizId: attempt.quiz_id,
        quizTitle: attempt.quiz_title,
        courseTitle: attempt.course_title,
        score: attempt.score,
        totalMarks: attempt.total_marks,
        percentage,
        correctAnswers: attempt.correct_answers || 0,
        wrongAnswers: attempt.wrong_answers || 0,
        unanswered: attempt.unanswered || 0,
        timeTaken: attempt.time_spent_seconds || 0,
        rank,
        totalStudents,
        percentile,
        status: attempt.status || 'COMPLETED',
        submittedAt: attempt.completed_at
      };
    }));

    return results;
  },

  async getQuizById(quizId: string): Promise<any | null> {
    return queryOne('SELECT * FROM quizzes WHERE id = $1 LIMIT 1', [quizId]);
  },

  async getQuizAttemptsByUserAndQuiz(userId: string, quizId: string): Promise<any[]> {
    return query('SELECT * FROM quiz_attempts WHERE user_id = $1 AND quiz_id = $2 ORDER BY completed_at DESC', [userId, quizId]);
  },

  async getQuizAttemptsByUserAndCourse(userId: string, courseId: string): Promise<any[]> {
    return query(
      `SELECT qa.*, q.title as quiz_title, q.duration, c.title as course_title
       FROM quiz_attempts qa
       JOIN quizzes q ON q.id = qa.quiz_id
       JOIN courses c ON c.id = q.course_id
       WHERE qa.user_id = $1 AND c.id = $2
       ORDER BY qa.completed_at DESC`,
      [userId, courseId]
    );
  },

  async getAllQuizAttemptsByQuizIds(quizIds: string[]): Promise<any[]> {
    if (!quizIds.length) return [];
    const placeholders = quizIds.map((_, i) => `$${i + 1}`).join(',');
    return query(`SELECT qa.*, u.full_name as student_name, u.email as student_email, u.mobile as student_mobile FROM quiz_attempts qa JOIN users u ON u.id = qa.user_id WHERE qa.quiz_id IN (${placeholders}) ORDER BY qa.completed_at DESC`, quizIds);
  },

  async getQuizAttemptById(attemptId: string): Promise<any | null> {
    return queryOne('SELECT * FROM quiz_attempts WHERE id = $1 LIMIT 1', [attemptId]);
  },

  async createQuizAttempt(data: any): Promise<any> {
    const now = new Date().toISOString();
    const attempt = { id: data.id || uuidv4(), ...data, createdAt: now };

    await execute(
      `INSERT INTO quiz_attempts (id, user_id, quiz_id, course_id, score, total_marks, percentage, passed, time_spent_seconds, answers, proctor_data, status, started_at, completed_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
      [attempt.id, attempt.userId, attempt.quizId, attempt.courseId, attempt.score, attempt.totalMarks,
       attempt.percentage, attempt.passed, attempt.timeSpentSeconds, JSON.stringify(attempt.answers || []),
       JSON.stringify(attempt.proctorData || {}), attempt.status || 'completed', attempt.startedAt || now,
       attempt.completedAt || now, now]
    );
    return attempt;
  },

  async getTestSeriesEnrolledStudents(testSeriesId: string, organizationId: string): Promise<any[]> {
    return query(`
      SELECT u.id, u.full_name, u.email, u.mobile, e.enrolled_at, e.amount_paid
      FROM enrollments e
      JOIN users u ON u.id = e.user_id
      JOIN courses c ON c.id = e.course_id
      WHERE e.course_id = $1 AND e.status = 'ACTIVE'
        AND COALESCE(e.organization_id, 'default-org') = $2
        AND COALESCE(u.organization_id, 'default-org') = $2
        AND COALESCE(c.organization_id, 'default-org') = $2
      ORDER BY e.enrolled_at DESC
    `, [testSeriesId, organizationId]);
  },

  // PAYMENTS
  // organizationId must always come from the authenticated server-side context.
  async createPayment(data: any): Promise<any> {
    if (!data.organizationId) throw new TenantMismatchError('Organization context is required');
    const now = new Date().toISOString();
    const payment = { id: data.id || uuidv4(), ...data, createdAt: now };

    // The payer, and the course when there is one, must both belong to organizationId.
    const result = await execute(
      `INSERT INTO payments (id, user_id, course_id, razorpay_order_id, razorpay_payment_id, amount, currency, status, method, email, contact, fee, tax, organization_id, created_at, updated_at)
       SELECT $1::varchar, u.id, $3::varchar, $4::varchar, $5::varchar, $6::float8, $7::varchar, $8::varchar, $9::varchar,
              $10::varchar, $11::varchar, $12::float8, $13::float8, $14::varchar, $15::timestamp, $15::timestamp
       FROM users u
       WHERE u.id = $2
         AND COALESCE(u.organization_id, 'default-org') = $14::varchar
         AND ($3::varchar IS NULL OR EXISTS (
           SELECT 1 FROM courses c WHERE c.id = $3::varchar AND COALESCE(c.organization_id, 'default-org') = $14::varchar
         ))`,
      [payment.id, payment.userId, payment.courseId || null, payment.razorpayOrderId, payment.razorpayPaymentId || null,
       payment.amount, payment.currency || 'INR', payment.status || 'CREATED', payment.method || null, payment.email || null,
       payment.contact || null, payment.fee || null, payment.tax || null, payment.organizationId, now]
    );
    if (!result.rowCount) throw new TenantMismatchError();
    return payment;
  },

  async updatePayment(id: string, data: any, organizationId: string): Promise<boolean> {
    const result = await execute(
      `UPDATE payments SET status = $1, razorpay_payment_id = $2, razorpay_signature = $3, updated_at = $4
       WHERE id = $5 AND COALESCE(organization_id, 'default-org') = $6`,
      [data.status, data.razorpayPaymentId || null, data.razorpaySignature || null, new Date().toISOString(), id, organizationId]
    );
    return (result.rowCount || 0) > 0;
  },

  // Unscoped on purpose: callers must compare organization_id with the caller's own.
  async getPaymentById(id: string): Promise<any | null> {
    return queryOne(
      `SELECT ${PAYMENT_COLUMNS}, u.full_name, u.email as user_email, c.title as course_title
       FROM payments p
       JOIN users u ON u.id = p.user_id
       LEFT JOIN courses c ON c.id = p.course_id
         AND COALESCE(c.organization_id, 'default-org') = COALESCE(p.organization_id, 'default-org')
       WHERE p.id = $1`,
      [id]
    );
  },

  // Unscoped on purpose: callers must compare organization_id with the caller's own.
  async findPaymentByRazorpayOrderId(orderId: string): Promise<any | null> {
    return queryOne(`SELECT ${PAYMENT_COLUMNS} FROM payments p WHERE p.razorpay_order_id = $1 LIMIT 1`, [orderId]);
  },

  async getPaymentsByUser(userId: string, organizationId: string): Promise<any[]> {
    return query(
      `SELECT ${PAYMENT_COLUMNS}, c.title as course_title
       FROM payments p
       LEFT JOIN courses c ON c.id = p.course_id AND COALESCE(c.organization_id, 'default-org') = $2
       WHERE p.user_id = $1 AND COALESCE(p.organization_id, 'default-org') = $2
       ORDER BY p.created_at DESC`,
      [userId, organizationId]
    );
  },

  async getAllPayments(organizationId: string): Promise<any[]> {
    return query(
      `SELECT ${PAYMENT_COLUMNS}, u.full_name, u.email as user_email, c.title as course_title
       FROM payments p
       LEFT JOIN users u ON u.id = p.user_id AND COALESCE(u.organization_id, 'default-org') = $1
       LEFT JOIN courses c ON c.id = p.course_id AND COALESCE(c.organization_id, 'default-org') = $1
       WHERE COALESCE(p.organization_id, 'default-org') = $1
       ORDER BY p.created_at DESC`,
      [organizationId]
    );
  },

  /**
   * Marks the payment behind a Razorpay order as paid and enrolls its owner, atomically.
   * User, course and organization always come from the stored row, never from the caller;
   * `expect` only narrows what may be settled.
   */
  async settlePayment(input: {
    orderId: string; paymentId: string; signature?: string | null;
    expect?: { userId?: string; organizationId?: string; courseId?: string; amount?: number; currency?: string };
  }): Promise<{ ok: boolean; reason?: string; payment?: any; alreadySettled?: boolean }> {
    const { orderId, paymentId, signature, expect = {} } = input;
    return withTransaction(async (client) => {
      const { rows } = await client.query(
        `SELECT p.id, p.user_id, p.course_id, p.amount, p.currency, p.status, p.razorpay_payment_id,
                COALESCE(p.organization_id, 'default-org') AS payment_org,
                COALESCE(u.organization_id, 'default-org') AS user_org,
                CASE WHEN c.id IS NULL THEN NULL ELSE COALESCE(c.organization_id, 'default-org') END AS course_org
         FROM payments p
         JOIN users u ON u.id = p.user_id
         LEFT JOIN courses c ON c.id = p.course_id
         WHERE p.razorpay_order_id = $1
         FOR UPDATE OF p`,
        [orderId]
      );
      if (rows.length === 0) return { ok: false, reason: 'PAYMENT_NOT_FOUND' };
      if (rows.length > 1) return { ok: false, reason: 'AMBIGUOUS_ORDER' };
      const row = rows[0];

      if (
        (expect.organizationId !== undefined && expect.organizationId !== row.payment_org) ||
        row.user_org !== row.payment_org ||
        (row.course_org !== null && row.course_org !== row.payment_org)
      ) return { ok: false, reason: 'TENANT_MISMATCH' };
      if (expect.userId !== undefined && expect.userId !== row.user_id) return { ok: false, reason: 'OWNER_MISMATCH' };
      if (expect.courseId !== undefined && expect.courseId !== row.course_id) return { ok: false, reason: 'COURSE_MISMATCH' };
      if (
        (expect.amount !== undefined && Number(expect.amount) !== Number(row.amount)) ||
        (expect.currency !== undefined && String(expect.currency).toUpperCase() !== row.currency)
      ) return { ok: false, reason: 'AMOUNT_MISMATCH' };

      const payment = { id: row.id, userId: row.user_id, courseId: row.course_id, organizationId: row.payment_org, amount: Number(row.amount) };
      if (row.status === 'PAID') {
        return row.razorpay_payment_id === paymentId
          ? { ok: true, payment, alreadySettled: true }
          : { ok: false, reason: 'ALREADY_SETTLED' };
      }
      if (!['CREATED', 'FAILED'].includes(row.status)) return { ok: false, reason: 'INVALID_STATE' };

      const now = new Date().toISOString();
      await client.query(
        `UPDATE payments SET status = 'PAID', razorpay_payment_id = $1, razorpay_signature = $2,
                error_code = NULL, error_description = NULL, updated_at = $3 WHERE id = $4`,
        [paymentId, signature || null, now, row.id]
      );
      if (row.course_id) {
        await client.query(
          `INSERT INTO enrollments (id, user_id, course_id, payment_order_id, amount_paid, enrolled_at, status, organization_id, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, 'ACTIVE', $7, $6, $6)
           ON CONFLICT (user_id, course_id) DO UPDATE
             SET status = 'ACTIVE', payment_order_id = EXCLUDED.payment_order_id,
                 amount_paid = EXCLUDED.amount_paid, updated_at = EXCLUDED.updated_at
             WHERE enrollments.status <> 'ACTIVE'`,
          [uuidv4(), row.user_id, row.course_id, orderId, row.amount, now, row.payment_org]
        );
      }
      return { ok: true, payment };
    });
  },

  // Never downgrades a payment that has already been settled.
  async markPaymentFailed(orderId: string, paymentId: string, errorCode?: string, errorDescription?: string): Promise<boolean> {
    const result = await execute(
      `UPDATE payments SET status = 'FAILED', razorpay_payment_id = $2, error_code = $3, error_description = $4, updated_at = $5
       WHERE razorpay_order_id = $1 AND status IN ('CREATED', 'FAILED')`,
      [orderId, paymentId, errorCode ? String(errorCode).slice(0, 50) : null, errorDescription || null, new Date().toISOString()]
    );
    return (result.rowCount || 0) > 0;
  },

  // FACULTY
  async getFaculty(organizationId?: string): Promise<any[]> {
    if (organizationId) {
      return query(
        'SELECT *, organization_id AS "organizationId" FROM faculty WHERE is_active = true AND organization_id = $1 ORDER BY display_order ASC',
        [organizationId]
      );
    }
    return query('SELECT *, organization_id AS "organizationId" FROM faculty WHERE is_active = true AND organization_id = $1 ORDER BY display_order ASC', ['default-org']);
  },

  async getFacultyById(id: string, organizationId?: string): Promise<any | null> {
    const rows = organizationId
      ? await query('SELECT *, organization_id AS "organizationId" FROM faculty WHERE id = $1 AND organization_id = $2', [id, organizationId])
      : await query('SELECT *, organization_id AS "organizationId" FROM faculty WHERE id = $1', [id]);
    return rows[0] || null;
  },

  async createFaculty(data: any): Promise<any> {
    const now = new Date().toISOString();
    const orgId = data.organizationId || 'default-org';
    const faculty = { id: data.id || uuidv4(), ...data, organizationId: orgId, createdAt: now };

    await execute(
      'INSERT INTO faculty (id, name, role, bio, experience, avatar_url, display_order, is_active, organization_id, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)',
      [faculty.id, faculty.name, faculty.role, faculty.bio || '', faculty.experience || '', faculty.avatarUrl || '', faculty.displayOrder || 0, faculty.isActive !== false, orgId, now, now]
    );
    return faculty;
  },

  async updateFaculty(id: string, data: any, organizationId?: string): Promise<number> {
    if (organizationId) {
      const result = await execute(
        'UPDATE faculty SET name = $1, role = $2, bio = $3, experience = $4, avatar_url = $5, updated_at = $6 WHERE id = $7 AND organization_id = $8',
        [data.name, data.role, data.bio, data.experience, data.avatarUrl, new Date().toISOString(), id, organizationId]
      );
      return result.rowCount || 0;
    }
    const result = await execute('UPDATE faculty SET name = $1, role = $2, bio = $3, experience = $4, avatar_url = $5, updated_at = $6 WHERE id = $7',
      [data.name, data.role, data.bio, data.experience, data.avatarUrl, new Date().toISOString(), id]);
    return result.rowCount || 0;
  },

  async deleteFaculty(id: string, organizationId?: string): Promise<number> {
    if (organizationId) {
      const result = await execute('DELETE FROM faculty WHERE id = $1 AND organization_id = $2', [id, organizationId]);
      return result.rowCount || 0;
    }
    const result = await execute('DELETE FROM faculty WHERE id = $1', [id]);
    return result.rowCount || 0;
  },

  // CHAT MESSAGES
  async getChatMessages(courseId: string, limit = 100): Promise<any[]> {
    return query('SELECT m.*, u.full_name, u.role FROM chat_messages m JOIN users u ON u.id = m.user_id WHERE m.course_id = $1 AND m.is_deleted = false ORDER BY m.created_at DESC LIMIT $2', [courseId, limit]);
  },

  async createChatMessage(data: any): Promise<any> {
    const now = new Date().toISOString();
    const msg = { id: uuidv4(), ...data, createdAt: now };

    await execute(
      'INSERT INTO chat_messages (id, course_id, user_id, message, message_type, file_url, file_name, file_size, reply_to, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)',
      [msg.id, msg.courseId, msg.userId, msg.message, msg.messageType || 'text', msg.fileUrl || null, msg.fileName || null, msg.fileSize || null, msg.replyTo || null, now]
    );
    return msg;
  },

  // EXAM SCHEDULES
  async createExamSchedule(data: any): Promise<any> {
    const now = new Date().toISOString();
    const schedule = { id: uuidv4(), ...data, createdAt: now, updatedAt: now };

    await execute(
      `INSERT INTO exam_schedules (id, course_id, title, description, start_date, end_date, quiz_ids, instructions, is_active, created_by, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [schedule.id, schedule.courseId, schedule.title, schedule.description || '', schedule.startDate, schedule.endDate,
       schedule.quizIds || [], schedule.instructions || '', schedule.isActive !== false, schedule.createdBy, now, now]
    );
    return schedule;
  },

  async getExamSchedules(courseId: string): Promise<any[]> {
    return query('SELECT * FROM exam_schedules WHERE course_id = $1 ORDER BY start_date DESC', [courseId]);
  },

  // EXAM MODULES
  async getExamModules(): Promise<any[]> {
    // Get all courses that are exam modules (type = 'exam', 'entrance_exam', or 'test_series' with quizzes)
    return query(
      `SELECT c.*,
        (SELECT json_agg(es.*) FROM exam_schedules es WHERE es.course_id = c.id) as schedules,
        (SELECT json_agg(q.*) FROM quizzes q WHERE q.course_id = c.id) as quizzes
       FROM courses c
       WHERE c.type IN ('exam', 'entrance_exam', 'test_series')
       ORDER BY c.created_at DESC`
    );
  },

  async getExamModuleByCourseId(courseId: string): Promise<any | null> {
    const course = await queryOne('SELECT * FROM courses WHERE id = $1 LIMIT 1', [courseId]);
    if (!course) return null;

    const schedules = await query('SELECT * FROM exam_schedules WHERE course_id = $1 ORDER BY start_date DESC', [courseId]);
    const quizzes = await query('SELECT * FROM quizzes WHERE course_id = $1 ORDER BY created_at DESC', [courseId]);

    return { ...course, schedules, quizzes };
  },

  async getExamQuiz(courseId: string, quizId: string): Promise<any | null> {
    const quiz = await queryOne('SELECT * FROM quizzes WHERE id = $1 AND course_id = $2 LIMIT 1', [quizId, courseId]);
    if (!quiz) return null;

    const questions = await query('SELECT * FROM questions WHERE quiz_id = $1 ORDER BY order_index ASC', [quizId]);

    // Options are stored in questions.options JSONB column
    return { ...quiz, questions: questions.map(q => ({ ...q, options: q.options || [] })) };
  },

  async submitExamQuiz(userId: string, courseId: string, quizId: string, answers: any, timeSpentSeconds: number, proctorData?: any): Promise<any> {
    // Validate quiz belongs to course
    const quiz = await queryOne('SELECT * FROM quizzes WHERE id = $1 AND course_id = $2 LIMIT 1', [quizId, courseId]);
    if (!quiz) throw new Error('Quiz not found');

    // Calculate score - questions have options in JSONB column
    const questions = await query('SELECT id, marks, negative_marks, options, correct_answer FROM questions WHERE quiz_id = $1', [quizId]);

    let score = 0;
    let correct = 0;
    let wrong = 0;
    let unanswered = 0;
    const totalMarks = questions.reduce((sum: number, q: any) => sum + (q.marks || 1), 0);

    questions.forEach((q: any) => {
      const userAnswer = answers[q.id] || [];
      const correctAnswer = q.correct_answer;
      if (userAnswer.length === 0) {
        unanswered++;
      } else if (Array.isArray(correctAnswer) ? correctAnswer.some((ca: any) => userAnswer.includes(ca)) : userAnswer.includes(correctAnswer)) {
        score += q.marks || 1;
        correct++;
      } else {
        score -= q.negative_marks || 0;
        wrong++;
      }
    });

    const attemptId = uuidv4();
    const now = new Date().toISOString();

    await execute(
      `INSERT INTO quiz_attempts (id, user_id, quiz_id, exam_session_id, answers, score, total_marks, correct_answers, wrong_answers, unanswered, time_spent_seconds, status, started_at, completed_at, proctor_data)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'completed', $12, $13, $14)`,
      [attemptId, userId, quizId, proctorData?.attemptId || null, JSON.stringify(answers), score, totalMarks, correct, wrong, unanswered, timeSpentSeconds, now, now, proctorData ? JSON.stringify(proctorData) : null]
    );

    return { attemptId, score, totalMarks, correct, wrong, unanswered, percentage: totalMarks > 0 ? (score / totalMarks) * 100 : 0 };
  },

  async getStudentExamModules(userId: string): Promise<any[]> {
    // Get enrolled courses that are exam modules
    const enrollments = await query(
      `SELECT e.*, c.* FROM enrollments e
       JOIN courses c ON c.id = e.course_id
       WHERE e.user_id = $1 AND e.status = 'active' AND (c.type = 'exam' OR c.type = 'entrance_exam')
         AND COALESCE(e.organization_id, 'default-org') = COALESCE(c.organization_id, 'default-org')
       ORDER BY e.enrolled_at DESC`,
      [userId]
    );

    // Add schedules and quizzes for each
    for (const enrollment of enrollments) {
      enrollment.schedules = await query('SELECT * FROM exam_schedules WHERE course_id = $1 ORDER BY start_date DESC', [enrollment.course_id]);
      enrollment.quizzes = await query('SELECT * FROM quizzes WHERE course_id = $1 ORDER BY created_at DESC', [enrollment.course_id]);
    }

    return enrollments;
  },

  async getExamSchedule(courseId: string): Promise<any | null> {
    // Get the active/upcoming schedule for a course
    return queryOne(
      `SELECT * FROM exam_schedules WHERE course_id = $1 AND is_active = true
       AND (end_date IS NULL OR end_date >= NOW())
       ORDER BY start_date ASC LIMIT 1`,
      [courseId]
    );
  },

  async getExamResults(userId: string, courseId: string): Promise<any[]> {
    return query(
      `SELECT qa.*, q.title as quiz_title, c.title as course_title
       FROM quiz_attempts qa
       JOIN quizzes q ON q.id = qa.quiz_id
       JOIN courses c ON c.id = q.course_id
       WHERE qa.user_id = $1 AND c.id = $2 AND qa.status = 'completed'
       ORDER BY qa.completed_at DESC`,
      [userId, courseId]
    );
  },

  // BACKUP/RESTORE
  async exportBackup(): Promise<any> {
    const tables = ['users', 'sessions', 'otps', 'courses', 'sections', 'lessons', 'enrollments', 'course_progress', 'quizzes', 'questions', 'quiz_attempts', 'assignments', 'assignment_submissions', 'payments', 'faculty', 'chat_messages', 'exam_schedules', 'proctor_events', 'notifications'];
    const backup: any = {};

    for (const table of tables) {
      try {
        backup[table] = await query(`SELECT * FROM ${table}`);
      } catch (_) {
        backup[table] = [];
      }
    }
    return backup;
  },

  async importBackup(data: any): Promise<boolean> {
    // This would require careful ordering due to foreign keys
    // For now, just return true
    return true;
  }
};

// ============================================
// ANALYTICS HELPERS
// ============================================

export const analyticsDB = {
  async refreshMaterializedViews(): Promise<void> {
    await execute('REFRESH MATERIALIZED VIEW CONCURRENTLY student_stats');
    await execute('REFRESH MATERIALIZED VIEW CONCURRENTLY course_analytics');
  },

  async getStudentStats(userId: string): Promise<any> {
    return queryOne('SELECT * FROM student_stats WHERE user_id = $1', [userId]);
  },

  async getCourseAnalytics(courseId?: string): Promise<any[]> {
    if (courseId) {
      return query('SELECT * FROM course_analytics WHERE course_id = $1', [courseId]);
    }
    return query('SELECT * FROM course_analytics ORDER BY total_enrolled DESC');
  }
};

// ============================================
// EXAM SECURITY DATABASE LAYER
// (Question encryption, SEB configs, proctor audit logs, session binding)
// ============================================

export const examSecurityDB = {
  // EXAM QUESTION PAPERS (Encrypted)
  async createQuestionPaper(data: {
    examId: string; version: number; encryptedQuestions: Buffer;
    encryptionAlg: string; encryptionKeyId: string; iv: Buffer; authTag: Buffer;
    contentHash: string; decryptableAfter?: Date; decryptableUntil?: Date; createdBy: string;
  }): Promise<any> {
    const now = new Date().toISOString();
    const id = uuidv4();
    await execute(
      `INSERT INTO exam_question_papers (id, exam_id, version, encrypted_questions, encryption_alg, encryption_key_id, iv, auth_tag, content_hash, decryptable_after, decryptable_until, created_by, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [id, data.examId, data.version, data.encryptedQuestions, data.encryptionAlg, data.encryptionKeyId,
       data.iv, data.authTag, data.contentHash, data.decryptableAfter?.toISOString() || null,
       data.decryptableUntil?.toISOString() || null, data.createdBy, now]
    );
    return { id, ...data, createdAt: now };
  },

  async getQuestionPaper(examId: string, version?: number): Promise<any | null> {
    if (version) {
      return queryOne('SELECT * FROM exam_question_papers WHERE exam_id = $1 AND version = $2 LIMIT 1', [examId, version]);
    }
    return queryOne('SELECT * FROM exam_question_papers WHERE exam_id = $1 ORDER BY version DESC LIMIT 1', [examId]);
  },

  async getQuestionPapers(examId: string): Promise<any[]> {
    return query('SELECT * FROM exam_question_papers WHERE exam_id = $1 ORDER BY version DESC', [examId]);
  },

  async activateQuestionPaper(id: string, activatedBy: string): Promise<void> {
    await execute(
      `UPDATE exam_question_papers SET activated_at = $1, activated_by = $2 WHERE id = $3`,
      [new Date().toISOString(), activatedBy, id]
    );
  },

  // SEB CONFIGS
  async createSebConfig(data: any): Promise<any> {
    const now = new Date().toISOString();
    const id = uuidv4();
    await execute(
      `INSERT INTO seb_configs (id, name, exam_id, center_code, config, allow_reload, allow_quit, quit_password_hash, browser_exam_key, allowed_domains, blocked_urls, require_camera, require_mic, force_fullscreen, disable_dev_tools, disable_print_screen, disable_clipboard, disable_task_switcher, proxy_config, valid_from, valid_until, is_active, created_by, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25)`,
      [id, data.name, data.examId || null, data.centerCode || null, JSON.stringify(data.config || {}),
       data.allowReload ?? false, data.allowQuit ?? false, data.quitPasswordHash || null, data.browserExamKey || null,
       data.allowedDomains || ['localhost', '127.0.0.1'], data.blockedUrls || ['*'],
       data.requireCamera ?? true, data.requireMic ?? false, data.forceFullscreen ?? true,
       data.disableDevTools ?? true, data.disablePrintScreen ?? true, data.disableClipboard ?? true,
       data.disableTaskSwitcher ?? true, data.proxyConfig ? JSON.stringify(data.proxyConfig) : null,
       data.validFrom?.toISOString() || null, data.validUntil?.toISOString() || null,
       data.isActive !== false, data.createdBy, now, now]
    );
    return { id, ...data, createdAt: now, updatedAt: now };
  },

  async getSebConfigById(id: string): Promise<any | null> {
    return queryOne('SELECT * FROM seb_configs WHERE id = $1 LIMIT 1', [id]);
  },

  async getSebConfigs(examId?: string, centerCode?: string): Promise<any[]> {
    let sql = 'SELECT * FROM seb_configs WHERE is_active = true';
    const values: any[] = [];
    let paramIndex = 1;
    if (examId) { sql += ` AND (exam_id = $${paramIndex} OR exam_id IS NULL)`; values.push(examId); paramIndex++; }
    if (centerCode) { sql += ` AND (center_code = $${paramIndex} OR center_code IS NULL)`; values.push(centerCode); paramIndex++; }
    sql += ' ORDER BY exam_id DESC NULLS LAST, created_at DESC';
    return query(sql, values);
  },

  async updateSebConfig(id: string, data: any): Promise<void> {
    const allowed = ['name', 'examId', 'centerCode', 'config', 'allowReload', 'allowQuit', 'quitPasswordHash', 'browserExamKey',
      'allowedDomains', 'blockedUrls', 'requireCamera', 'requireMic', 'forceFullscreen', 'disableDevTools',
      'disablePrintScreen', 'disableClipboard', 'disableTaskSwitcher', 'proxyConfig', 'validFrom', 'validUntil', 'isActive'];
    const updates: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;
    for (const [key, value] of Object.entries(data)) {
      if (allowed.includes(key) && value !== undefined) {
        const column = key.replace(/([A-Z])/g, '_$1').toLowerCase();
        updates.push(`${column} = $${paramIndex}`);
        values.push(typeof value === 'object' ? JSON.stringify(value) : value);
        paramIndex++;
      }
    }
    if (updates.length === 0) return;
    updates.push(`updated_at = $${paramIndex}`);
    values.push(new Date().toISOString());
    values.push(id);
    await execute(`UPDATE seb_configs SET ${updates.join(', ')} WHERE id = $${paramIndex + 1}`, values);
  },

  async deleteSebConfig(id: string): Promise<void> {
    await execute('DELETE FROM seb_configs WHERE id = $1', [id]);
  },

  // PROCTOR AUDIT LOGS
  async logProctorEvent(data: {
    attemptId: string; userId: string; examId: string;
    eventType: string; severity: 'info' | 'warning' | 'critical';
    message: string; violationCountAtEvent?: number; timeElapsedSeconds?: number; metadata?: any;
  }): Promise<any> {
    const now = new Date().toISOString();
    const id = uuidv4();
    // Chain hash is auto-generated by DB trigger
    await execute(
      `INSERT INTO proctor_audit_logs (id, attempt_id, user_id, exam_id, event_type, severity, message, violation_count_at_event, time_elapsed_seconds, metadata, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [id, data.attemptId, data.userId, data.examId, data.eventType, data.severity, data.message,
       data.violationCountAtEvent || null, data.timeElapsedSeconds || null, data.metadata ? JSON.stringify(data.metadata) : null, now]
    );
    return { id, ...data, createdAt: now };
  },

  async getProctorAuditLogs(attemptId: string): Promise<any[]> {
    return query('SELECT * FROM proctor_audit_logs WHERE attempt_id = $1 ORDER BY created_at', [attemptId]);
  },

  async getProctorAuditLogsByExam(examId: string, limit = 500): Promise<any[]> {
    return query('SELECT * FROM proctor_audit_logs WHERE exam_id = $1 ORDER BY created_at DESC LIMIT $2', [examId, limit]);
  },

  async verifyAuditChain(attemptId: string): Promise<any[]> {
    // Calls the verify_proctor_audit_chain function
    return query('SELECT * FROM verify_proctor_audit_chain($1)', [attemptId]);
  },

  // EXAM SESSIONS (Device binding)
  async createExamSession(data: {
    attemptId: string; userId: string; examId: string;
    fingerprintHash: string; userAgent: string; screenResolution?: string; timezone?: string; language?: string;
    sebClientHash?: string; sebBrowserExamKey?: string; sebValidated?: boolean;
    ipAddress?: string; ipCountry?: string; ipRegion?: string; isVpn?: boolean; isProxy?: boolean;
  }): Promise<any> {
    const now = new Date().toISOString();
    const id = uuidv4();
    await execute(
      `INSERT INTO exam_sessions (id, attempt_id, user_id, exam_id, fingerprint_hash, user_agent, screen_resolution, timezone, language, seb_client_hash, seb_browser_exam_key, seb_validated, ip_address, ip_country, ip_region, is_vpn, is_proxy, started_at, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, 'active')`,
      [id, data.attemptId, data.userId, data.examId, data.fingerprintHash, data.userAgent,
       data.screenResolution || null, data.timezone || null, data.language || null,
       data.sebClientHash || null, data.sebBrowserExamKey || null, data.sebValidated || false,
       data.ipAddress || null, data.ipCountry || null, data.ipRegion || null, data.isVpn || false, data.isProxy || false, now]
    );
    return { id, ...data, startedAt: now, status: 'active' };
  },

  async getExamSessionByAttempt(attemptId: string): Promise<any | null> {
    return queryOne('SELECT * FROM exam_sessions WHERE attempt_id = $1 LIMIT 1', [attemptId]);
  },

  async getExamSessionById(id: string): Promise<any | null> {
    return queryOne('SELECT * FROM exam_sessions WHERE id = $1 LIMIT 1', [id]);
  },

  async updateExamSession(id: string, data: any): Promise<void> {
    const allowed = ['sebValidated', 'ipAddress', 'ipCountry', 'ipRegion', 'isVpn', 'isProxy', 'status', 'endedAt', 'terminationReason'];
    const updates: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;
    for (const [key, value] of Object.entries(data)) {
      if (allowed.includes(key) && value !== undefined) {
        const column = key.replace(/([A-Z])/g, '_$1').toLowerCase();
        updates.push(`${column} = $${paramIndex}`);
        values.push(value);
        paramIndex++;
      }
    }
    if (updates.length === 0) return;
    updates.push(`updated_at = $${paramIndex}`);
    values.push(new Date().toISOString());
    values.push(id);
    await execute(`UPDATE exam_sessions SET ${updates.join(', ')} WHERE id = $${paramIndex + 1}`, values);
  },

  async endExamSession(id: string, status: 'completed' | 'terminated' | 'abandoned', reason?: string): Promise<void> {
    await execute(
      `UPDATE exam_sessions SET status = $1, ended_at = $2, termination_reason = $3, updated_at = $2 WHERE id = $4`,
      [status, new Date().toISOString(), reason || null, id]
    );
  },

  // PRE-EXAM CHECK
  async validateExamToken(token: string): Promise<{ valid: boolean; data?: any; error?: string }> {
    try {
      const session = await queryOne('SELECT * FROM online_exam_sessions WHERE session_token = $1 LIMIT 1', [token]);

      if (!session) {
        return { valid: false, error: 'Invalid exam token' };
      }

      if (session.status === 'COMPLETED' || session.status === 'TERMINATED' || session.status === 'AUTO_SUBMITTED') {
        return { valid: false, error: 'Exam session has already been completed' };
      }

      const shiftInfo = await queryOne(`
        SELECT es.*, ec.name as center_name, ec.address as center_address, ec.code as center_code, c.title as exam_title, c.slug as exam_slug
        FROM exam_shifts es
        JOIN exam_centers ec ON ec.id = es.exam_center_id
        JOIN courses c ON c.id = ec.exam_id
        WHERE es.id = $1 LIMIT 1
      `, [session.exam_shift_id]);

      if (!shiftInfo) {
        return { valid: false, error: 'Exam shift not found' };
      }

      const now = new Date();
      const shiftStart = new Date(`${shiftInfo.shift_date}T${shiftInfo.start_time}`);
      const shiftEnd = new Date(`${shiftInfo.shift_date}T${shiftInfo.end_time}`);

      if (now < shiftStart) {
        return { valid: false, error: 'Exam has not started yet' };
      }
      if (now > shiftEnd) {
        return { valid: false, error: 'Exam has ended' };
      }

      const proctorSettings = await queryOne(
        'SELECT * FROM system_settings WHERE key = $1 LIMIT 1',
        ['proctoring.enabled']
      );

      return {
        valid: true,
        data: {
          sessionId: session.id,
          examShiftId: session.exam_shift_id,
          examId: session.exam_id,
          centerId: session.exam_center_id,
          shift: shiftInfo,
          proctoring: proctorSettings?.value || { enabled: true, faceDetection: true, tabSwitchLimit: 3, sebRequired: true },
          candidate: {
            userId: session.user_id,
            rollNumber: session.roll_number,
            name: session.candidate_name,
            photo: session.candidate_photo
          }
        }
      };
    } catch (err: any) {
      return { valid: false, error: err.message };
    }
  },

  async validateDeviceForExam(token: string, fingerprint: string): Promise<any> {
    try {
      const session = await queryOne('SELECT * FROM online_exam_sessions WHERE session_token = $1 LIMIT 1', [token]);

      if (!session) {
        return { valid: false, error: 'Invalid exam token' };
      }

      const existingSession = await queryOne('SELECT * FROM exam_sessions WHERE attempt_id = $1 LIMIT 1', [session.id]);

      if (existingSession) {
        if (existingSession.fingerprint_hash !== fingerprint) {
          await examSecurityDB.logProctorEvent({
            attemptId: session.id,
            userId: session.user_id,
            examId: session.exam_id,
            eventType: 'DEVICE_MISMATCH',
            severity: 'critical',
            message: 'Device fingerprint mismatch - possible device change',
            violationCountAtEvent: 0,
            metadata: { expectedFingerprint: existingSession.fingerprint_hash, receivedFingerprint: fingerprint }
          });
          return { valid: false, error: 'Device validation failed. You can only take the exam on the registered device.' };
        }
        return { valid: true, data: { sessionId: existingSession.id, message: 'Device validated successfully' } };
      }

      const fpHash = await queryOne('SELECT * FROM system_settings WHERE key = $1 LIMIT 1', ['security.device_fingerprint_hash_algorithm']);
      const algorithm = fpHash?.value || 'sha256';

      const crypto = require('crypto');
      const hash = crypto.createHash(algorithm).update(fingerprint).digest('hex');

      return { valid: true, data: { fingerprintHash: hash, message: 'Device fingerprint accepted for registration' } };
    } catch (err: any) {
      return { valid: false, error: err.message };
    }
  },

  async checkVPNProxy(ip: string): Promise<any> {
    // In production, integrate with IP geolocation service (ipapi.co, ipinfo.io, etc.)
    // For now, return safe defaults
    try {
      // Skip check for localhost/private IPs
      if (ip === '::1' || ip === '127.0.0.1' || ip.startsWith('192.168.') || ip.startsWith('10.') || ip.startsWith('172.')) {
        return {
          isVpn: false,
          isProxy: false,
          isTor: false,
          riskLevel: 'low',
          country: 'IN',
          region: 'Bihar',
          city: 'Patna',
          isp: 'Local Network',
          message: 'Local network - VPN check skipped'
        };
      }

      // Try to use ipapi.co (free tier: 1000 requests/day)
      // In production, use a proper service with API key
      const geoUrl = `http://ip-api.com/json/${ip}?fields=status,message,country,countryCode,region,regionName,city,isp,org,as,proxy,hosting,query`;

      const response = await fetch(geoUrl);
      const data: any = await response.json();

      if (data.status === 'success') {
        const isVpn = data.proxy === true || data.hosting === true;
        const isProxy = data.proxy === true;
        const isTor = false; // Would need specialized Tor detection

        return {
          isVpn,
          isProxy,
          isTor,
          riskLevel: isVpn ? 'high' : isProxy ? 'medium' : 'low',
          country: data.countryCode || 'IN',
          region: data.regionName || 'Bihar',
          city: data.city || 'Patna',
          isp: data.isp || data.org || 'Unknown ISP',
          message: isVpn ? 'VPN/Proxy detected' : isProxy ? 'Proxy detected' : 'No VPN/Proxy detected'
        };
      }
    } catch (err) {
      console.warn('VPN/Proxy check failed, using defaults:', err);
    }

    // Fallback defaults
    return {
      isVpn: false,
      isProxy: false,
      isTor: false,
      riskLevel: 'low',
      country: 'IN',
      region: 'Bihar',
      city: 'Patna',
      isp: 'Local ISP',
      message: 'No VPN/Proxy detected (fallback)'
    };
  },

  // LIVE EXAM
  async startExamSession(userId: string, token: string): Promise<any | null> {
    try {
      const validation = await this.validateExamToken(token);
      if (!validation.valid) return null;

      const sessionData = validation.data!;
      const attemptId = sessionData.sessionId;

      // Create exam session with device binding
      const existingSession = await queryOne('SELECT * FROM exam_sessions WHERE attempt_id = $1 LIMIT 1', [attemptId]);
      if (existingSession) {
        await execute(
          `UPDATE exam_sessions SET status = 'active', updated_at = NOW() WHERE attempt_id = $1`,
          [attemptId]
        );
        return { attemptId, examSessionId: existingSession.id, status: 'resumed', ...sessionData };
      }

      // Create new exam session
      const newSession = await this.createExamSession({
        attemptId,
        userId,
        examId: sessionData.examId,
        fingerprintHash: '', // Will be updated via validate-device
        userAgent: 'Exam Browser',
        sebValidated: false
      });

      // Update online_exam_sessions status
      await execute(
        `UPDATE online_exam_sessions SET status = 'ACTIVE', started_at = NOW() WHERE id = $1`,
        [attemptId]
      );

      // Log proctoring event
      await this.logProctorEvent({
        attemptId,
        userId,
        examId: sessionData.examId,
        eventType: 'EXAM_STARTED',
        severity: 'info',
        message: 'Exam session started',
        timeElapsedSeconds: 0
      });

      return { attemptId, examSessionId: newSession.id, status: 'started', ...sessionData };
    } catch (err: any) {
      console.error('startExamSession error:', err);
      return null;
    }
  },

  async saveExamAnswers(attemptId: string, userId: string, data: any): Promise<any> {
    try {
      const { answers, timeElapsedSeconds, currentQuestionIndex } = data;

      await execute(
        `UPDATE quiz_attempts SET answers = $1::jsonb, time_spent_seconds = $2, current_question_index = $3, updated_at = NOW()
         WHERE exam_session_id = $4 AND user_id = $5 AND status = 'in_progress'`,
        [JSON.stringify(answers), timeElapsedSeconds || 0, currentQuestionIndex || 0, attemptId, userId]
      );

      // Log save event
      await this.logProctorEvent({
        attemptId,
        userId,
        examId: '',
        eventType: 'ANSWERS_SAVED',
        severity: 'info',
        message: 'Answers auto-saved',
        timeElapsedSeconds: timeElapsedSeconds,
        metadata: { questionCount: Object.keys(answers || {}).length }
      });

      return { success: true, savedAt: new Date().toISOString() };
    } catch (err: any) {
      console.error('saveExamAnswers error:', err);
      throw err;
    }
  },

  async submitExam(attemptId: string, userId: string, data: any): Promise<any> {
    try {
      const { answers, timeSpentSeconds, proctorData, submissionType } = data;

      // Get the quiz ID from the exam session
      const onlineSession = await queryOne('SELECT * FROM online_exam_sessions WHERE id = $1 LIMIT 1', [attemptId]);
      if (!onlineSession) throw new Error('Exam session not found');

      // Get the quiz for this exam
      const quiz = await queryOne('SELECT * FROM quizzes WHERE course_id = $1 AND is_exam = true LIMIT 1', [onlineSession.exam_id]);
      if (!quiz) throw new Error('Exam quiz not found');

      // Calculate score
      const questions = await query('SELECT id, marks, negative_marks, correct_answer FROM questions WHERE quiz_id = $1', [quiz.id]);

      let score = 0;
      let correct = 0;
      let wrong = 0;
      let unanswered = 0;
      const totalMarks = questions.reduce((sum: number, q: any) => sum + (q.marks || 1), 0);

      questions.forEach((q: any) => {
        const userAnswer = answers?.[q.id] || [];
        const correctAnswer = q.correct_answer;
        if (userAnswer.length === 0) {
          unanswered++;
        } else if (Array.isArray(correctAnswer) ? correctAnswer.some((ca: any) => userAnswer.includes(ca)) : userAnswer.includes(correctAnswer)) {
          score += q.marks || 1;
          correct++;
        } else {
          score -= q.negative_marks || 0;
          wrong++;
        }
      });

      const attemptRecordId = uuidv4();
      const now = new Date().toISOString();

      // Save quiz attempt
      await execute(
        `INSERT INTO quiz_attempts (id, user_id, quiz_id, exam_session_id, answers, score, total_marks, correct_answers, wrong_answers, unanswered, time_spent_seconds, status, started_at, completed_at, proctor_data)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'completed', $12, $13, $14)`,
        [attemptRecordId, userId, quiz.id, attemptId, JSON.stringify(answers), score, totalMarks, correct, wrong, unanswered, timeSpentSeconds, now, now, proctorData ? JSON.stringify(proctorData) : null]
      );

      // Update exam session
      await execute(
        `UPDATE exam_sessions SET status = 'completed', ended_at = NOW(), updated_at = NOW() WHERE attempt_id = $1`,
        [attemptId]
      );

      // Update online_exam_sessions
      await execute(
        `UPDATE online_exam_sessions SET status = $1, completed_at = NOW() WHERE id = $2`,
        [submissionType === 'AUTO_SUBMIT' ? 'AUTO_SUBMITTED' : 'COMPLETED', attemptId]
      );

      // Log proctoring event
      await this.logProctorEvent({
        attemptId,
        userId,
        examId: onlineSession.exam_id,
        eventType: submissionType === 'AUTO_SUBMIT' ? 'EXAM_AUTO_SUBMITTED' : 'EXAM_SUBMITTED',
        severity: 'info',
        message: submissionType === 'AUTO_SUBMIT' ? 'Exam auto-submitted due to violations' : 'Exam submitted by student',
        timeElapsedSeconds: timeSpentSeconds,
        metadata: { score, totalMarks, correct, wrong, unanswered, submissionType }
      });

      return {
        attemptId: attemptRecordId,
        score,
        totalMarks,
        correct,
        wrong,
        unanswered,
        percentage: totalMarks > 0 ? (score / totalMarks) * 100 : 0,
        submittedAt: now
      };
    } catch (err: any) {
      console.error('submitExam error:', err);
      throw err;
    }
  },

  async saveProctoringEvents(attemptId: string, userId: string, events: any[]): Promise<void> {
    if (!events.length) return;

    for (const event of events) {
      await this.logProctorEvent({
        attemptId,
        userId,
        examId: event.examId || '',
        eventType: event.type,
        severity: event.severity || 'info',
        message: event.message,
        violationCountAtEvent: event.violationCount,
        timeElapsedSeconds: event.timeElapsedSeconds,
        metadata: event.metadata
      });
    }
  },

  async getExamResult(attemptId: string, userId: string): Promise<any | null> {
    const attempt = await queryOne(
      `SELECT qa.*, q.title as quiz_title, c.title as course_title
       FROM quiz_attempts qa
       JOIN quizzes q ON q.id = qa.quiz_id
       JOIN courses c ON c.id = q.course_id
       WHERE qa.exam_session_id = $1 AND qa.user_id = $2 LIMIT 1`,
      [attemptId, userId]
    );

    if (!attempt) return null;

    // Get detailed breakdown - questions have correct_answer in JSONB
    const answers = attempt.answers || {};
    const questions = await query('SELECT * FROM questions WHERE quiz_id = $1', [attempt.quiz_id]);

    const breakdown = questions.map((q: any) => {
      const correctAnswer = q.correct_answer;
      const userAnswers = answers[q.id] || [];
      const isCorrect = userAnswers.length > 0 && (Array.isArray(correctAnswer) ? correctAnswer.some((ca: any) => userAnswers.includes(ca)) : userAnswers.includes(correctAnswer));
      const isAnswered = userAnswers.length > 0;
      const earnedMarks = isCorrect ? (q.marks || 1) : (isAnswered ? -(q.negative_marks || 0) : 0);

      return {
        questionId: q.id,
        questionNumber: q.order_index,
        questionText: q.question_text,
        marks: q.marks || 1,
        negativeMarks: q.negative_marks || 0,
        userAnswer: userAnswers[0] || null,
        correctAnswer: correctAnswer,
        isCorrect,
        isAnswered,
        earnedMarks
      };
    });

    return {
      ...attempt,
      breakdown
    };
  }
};

// ============================================
// SYSTEM CONTROL DATABASE LAYER
// (admin-driven settings, error logs, audit trail)
// ============================================

export const systemDB = {
  // SETTINGS
  async getAllSettings(): Promise<any[]> {
    return query('SELECT * FROM system_settings ORDER BY category, key');
  },

  async getSettingsByCategory(category: string): Promise<any[]> {
    return query('SELECT * FROM system_settings WHERE category = $1 ORDER BY key', [category]);
  },

  async getSetting(key: string): Promise<any | null> {
    return queryOne('SELECT * FROM system_settings WHERE key = $1 LIMIT 1', [key]);
  },

  async getSettingValue(key: string, fallback: any = null): Promise<any> {
    const row = await queryOne('SELECT value, value_type FROM system_settings WHERE key = $1 LIMIT 1', [key]);
    if (!row) return fallback;
    return row.value; // pg driver auto-parses JSONB
  },

  async setSetting(key: string, value: any, updatedBy?: string): Promise<any> {
    const row = await queryOne(
      `UPDATE system_settings
       SET value = $1::jsonb, updated_by = $2, updated_at = NOW()
       WHERE key = $3
       RETURNING *`,
      [JSON.stringify(value), updatedBy || 'admin', key]
    );
    return row;
  },

  async createSetting(data: {
    key: string; value: any; valueType: string; category: string;
    label: string; description?: string; updatedBy?: string;
  }): Promise<any> {
    const row = await queryOne(
      `INSERT INTO system_settings (key, value, value_type, category, label, description, updated_by)
       VALUES ($1, $2::jsonb, $3, $4, $5, $6, $7)
       ON CONFLICT (key) DO UPDATE SET value = $2::jsonb, label = $5, description = $6, updated_by = $7, updated_at = NOW()
       RETURNING *`,
      [data.key, JSON.stringify(data.value), data.valueType, data.category, data.label, data.description || null, data.updatedBy || 'admin']
    );
    return row;
  },

  async deleteSetting(key: string): Promise<void> {
    await execute('DELETE FROM system_settings WHERE key = $1', [key]);
  },

  // ERROR LOGS
  async logError(data: {
    level?: string; source: string; context?: string; message: string;
    stack?: string; metadata?: any; userId?: string;
  }): Promise<any> {
    // Deduplicate: same source+context+message bumps occurrence count
    const existing = await queryOne(
      `SELECT id, occurrence_count FROM error_logs
       WHERE source = $1 AND COALESCE(context, '') = COALESCE($2, '') AND message = $3 AND resolved = false
       ORDER BY created_at DESC LIMIT 1`,
      [data.source, data.context || null, data.message]
    );

    if (existing) {
      await execute(
        `UPDATE error_logs SET occurrence_count = occurrence_count + 1, last_seen_at = NOW() WHERE id = $1`,
        [existing.id]
      );
      return { id: existing.id, deduplicated: true };
    }

    const id = uuidv4();
    await execute(
      `INSERT INTO error_logs (id, level, source, context, message, stack, metadata, user_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
      [id, data.level || 'error', data.source, data.context || null, data.message,
       data.stack || null, data.metadata ? JSON.stringify(data.metadata) : null, data.userId || null]
    );
    return { id, deduplicated: false };
  },

  async getErrorLogs(opts: { level?: string; resolved?: boolean; source?: string; limit?: number; offset?: number } = {}): Promise<any[]> {
    const conditions: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    if (opts.level) { conditions.push(`level = $${paramIndex++}`); values.push(opts.level); }
    if (opts.resolved !== undefined) { conditions.push(`resolved = $${paramIndex++}`); values.push(opts.resolved); }
    if (opts.source) { conditions.push(`source = $${paramIndex++}`); values.push(opts.source); }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = Math.min(opts.limit || 100, 500);
    const offset = opts.offset || 0;

    return query(
      `SELECT * FROM error_logs ${whereClause} ORDER BY last_seen_at DESC LIMIT ${limit} OFFSET ${offset}`,
      values
    );
  },

  async getErrorStats(): Promise<any> {
    return queryOne(`
      SELECT
        COUNT(*) FILTER (WHERE resolved = false) AS unresolved,
        COUNT(*) FILTER (WHERE resolved = false AND level IN ('error', 'fatal')) AS unresolved_critical,
        COUNT(*) FILTER (WHERE resolved = false AND last_seen_at > NOW() - INTERVAL '24 hours') AS unresolved_last_24h,
        COUNT(*) AS total,
        COALESCE(SUM(occurrence_count) FILTER (WHERE resolved = false), 0) AS total_occurrences
      FROM error_logs
    `);
  },

  async resolveError(id: string, resolvedBy: string, note?: string): Promise<void> {
    await execute(
      `UPDATE error_logs SET resolved = true, resolved_by = $2, resolved_at = NOW(), resolution_note = $3 WHERE id = $1`,
      [id, resolvedBy, note || null]
    );
  },

  async resolveAllErrors(source: string | undefined, resolvedBy: string): Promise<number> {
    const result = source
      ? await execute(`UPDATE error_logs SET resolved = true, resolved_by = $2, resolved_at = NOW() WHERE resolved = false AND source = $1`, [source, resolvedBy])
      : await execute(`UPDATE error_logs SET resolved = true, resolved_by = $2, resolved_at = NOW() WHERE resolved = false`, [resolvedBy]);
    return result?.rowCount || 0;
  },

  async deleteError(id: string): Promise<void> {
    await execute('DELETE FROM error_logs WHERE id = $1', [id]);
  },

  // AUDIT LOG
  async logAudit(data: {
    actorId: string; actorEmail?: string; action: string;
    entityType?: string; entityId?: string;
    oldValue?: any; newValue?: any; ipAddress?: string; userAgent?: string;
  }): Promise<void> {
    await execute(
      `INSERT INTO audit_logs (actor_id, actor_email, action, entity_type, entity_id, old_value, new_value, ip_address, user_agent)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9)`,
      [data.actorId, data.actorEmail || null, data.action, data.entityType || null, data.entityId || null,
       data.oldValue ? JSON.stringify(data.oldValue) : null, data.newValue ? JSON.stringify(data.newValue) : null,
       data.ipAddress || null, data.userAgent || null]
    );
  },

  async getAuditLogs(limit = 100, offset = 0): Promise<any[]> {
    return query(
      `SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ${Math.min(limit, 500)} OFFSET ${offset}`
    );
  },

  // SYSTEM HEALTH SNAPSHOT (for admin overview)
  async getSystemHealth(): Promise<any> {
    const [dbHealthy, errorStats, activeSessions, recentLogins] = await Promise.all([
      healthCheck().catch(() => false),
      systemDB.getErrorStats(),
      queryOne(`SELECT COUNT(*) AS count FROM online_exam_sessions WHERE status = 'IN_PROGRESS'`),
      queryOne(`SELECT COUNT(*) AS count FROM users WHERE last_login_at > NOW() - INTERVAL '24 hours'`)
    ]);

    return {
      database: dbHealthy ? 'online' : 'down',
      errors: errorStats,
      activeExamSessions: parseInt(activeSessions?.count || '0', 10),
      activeUsers24h: parseInt(recentLogins?.count || '0', 10),
      checkedAt: new Date().toISOString()
    };
  },

  // Safe wrapper: refresh analytics without failing if materialized views don't exist yet
  async refreshAnalyticsSafe(): Promise<void> {
    try {
      await execute('SELECT refresh_admission_analytics()');
    } catch {
      console.warn('[systemDB] refresh_admission_analytics() not available - skipping');
    }
  }
};

// ============================================
// ADMISSION SYSTEM DATABASE LAYER
// ============================================

export const admissionDB = {
  // ADMISSION FORMS / APPLICATIONS
  async createAdmissionForm(data: any): Promise<any> {
    const now = new Date().toISOString();
    const id = data.id || uuidv4();

    // Generate form number
    const exam = await queryOne('SELECT slug FROM courses WHERE id = $1', [data.examId]);
    const examCode = exam?.slug?.toUpperCase().substring(0, 6).replace(/-/g, '') || 'BTECH';
    const seq = await queryOne('SELECT COUNT(*) + 1 as seq FROM admission_forms WHERE exam_id = $1', [data.examId]);
    const formNumber = `${examCode}${String(seq?.seq || 1).padStart(6, '0')}`;

    const form = { id, ...data, formNumber, createdAt: now, updatedAt: now };

    await execute(
      `INSERT INTO admission_forms (
        id, form_number, exam_id, full_name, dob, gender, category, nationality, pwd_percentage,
        email, mobile, alt_mobile, address_line1, address_line2, city, state, pincode,
        permanent_address_same, perm_address_line1, perm_address_line2, perm_city, perm_state, perm_pincode,
        qualifying_exam, board_university, passing_year, roll_number, marks_obtained, total_marks, percentage,
        physics_marks, chemistry_marks, mathematics_marks,
        exam_center_preference_1, exam_center_preference_2, exam_center_preference_3, shift_preference,
        photo_url, signature_url, id_proof_url, marksheet_url, category_cert_url, pwd_cert_url, domicile_cert_url,
        status, application_fee, payment_id, payment_status, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36,$37,$38,$39,$40,$41,$42,$43,$44,$45,$46,$47,$48,$49,$50)`,
      [
        form.id, form.formNumber, form.examId, form.fullName, form.dob, form.gender, form.category, form.nationality || 'Indian', form.pwdPercentage,
        form.email, form.mobile, form.altMobile, form.addressLine1, form.addressLine2, form.city, form.state, form.pincode,
        form.permanentAddressSame !== false, form.permAddressLine1, form.permAddressLine2, form.permCity, form.permState, form.permPincode,
        form.qualifyingExam, form.boardUniversity, form.passingYear, form.rollNumber, form.marksObtained, form.totalMarks, form.percentage,
        form.physicsMarks, form.chemistryMarks, form.mathematicsMarks,
        form.examCenterPreference1, form.examCenterPreference2, form.examCenterPreference3, form.shiftPreference,
        form.photoUrl, form.signatureUrl, form.idProofUrl, form.marksheetUrl, form.categoryCertUrl, form.pwdCertUrl, form.domicileCertUrl,
        form.status || 'DRAFT', form.applicationFee || 0, form.paymentId, form.paymentStatus || 'PENDING', now, now
      ].slice(0, 50)
    );
    return form;
  },

  async getAdmissionFormById(id: string): Promise<any | null> {
    return queryOne('SELECT * FROM admission_forms WHERE id = $1 LIMIT 1', [id]);
  },

  async getAdmissionFormByFormNumber(formNumber: string): Promise<any | null> {
    return queryOne('SELECT * FROM admission_forms WHERE form_number = $1 LIMIT 1', [formNumber]);
  },

  async getAdmissionForms(filters: any = {}): Promise<any[]> {
    let sql = 'SELECT * FROM admission_forms WHERE 1=1';
    const values: any[] = [];
    let paramIndex = 1;

    if (filters.examId) {
      sql += ` AND exam_id = $${paramIndex}`;
      values.push(filters.examId);
      paramIndex++;
    }
    if (filters.status) {
      sql += ` AND status = $${paramIndex}`;
      values.push(filters.status);
      paramIndex++;
    }
    if (filters.category) {
      sql += ` AND category = $${paramIndex}`;
      values.push(filters.category);
      paramIndex++;
    }
    if (filters.email) {
      sql += ` AND email = $${paramIndex}`;
      values.push(filters.email.toLowerCase());
      paramIndex++;
    }
    if (filters.mobile) {
      sql += ` AND mobile = $${paramIndex}`;
      values.push(filters.mobile);
      paramIndex++;
    }
    if (filters.dateFrom) {
      sql += ` AND created_at >= $${paramIndex}`;
      values.push(filters.dateFrom);
      paramIndex++;
    }
    if (filters.dateTo) {
      sql += ` AND created_at <= $${paramIndex}`;
      values.push(filters.dateTo);
      paramIndex++;
    }

    sql += ' ORDER BY created_at DESC';

    if (filters.limit) {
      sql += ` LIMIT $${paramIndex}`;
      values.push(filters.limit);
      paramIndex++;
    }
    if (filters.offset) {
      sql += ` OFFSET $${paramIndex}`;
      values.push(filters.offset);
    }

    return query(sql, values);
  },

  async getAdmissionFormCount(filters: any = {}): Promise<number> {
    let sql = 'SELECT COUNT(*) as cnt FROM admission_forms WHERE 1=1';
    const values: any[] = [];
    let paramIndex = 1;

    if (filters.examId) {
      sql += ` AND exam_id = $${paramIndex}`;
      values.push(filters.examId);
      paramIndex++;
    }
    if (filters.status) {
      sql += ` AND status = $${paramIndex}`;
      values.push(filters.status);
      paramIndex++;
    }
    if (filters.category) {
      sql += ` AND category = $${paramIndex}`;
      values.push(filters.category);
      paramIndex++;
    }

    const result = await queryOne(sql, values);
    return parseInt(result?.cnt || '0');
  },

  async updateAdmissionForm(id: string, data: any): Promise<void> {
    const allowed = [
      'fullName', 'dob', 'gender', 'category', 'nationality', 'pwdPercentage',
      'email', 'mobile', 'altMobile', 'addressLine1', 'addressLine2', 'city', 'state', 'pincode',
      'permanentAddressSame', 'permAddressLine1', 'permAddressLine2', 'permCity', 'permState', 'permPincode',
      'qualifyingExam', 'boardUniversity', 'passingYear', 'rollNumber', 'marksObtained', 'totalMarks', 'percentage',
      'physicsMarks', 'chemistryMarks', 'mathematicsMarks',
      'examCenterPreference1', 'examCenterPreference2', 'examCenterPreference3', 'shiftPreference',
      'photoUrl', 'signatureUrl', 'idProofUrl', 'marksheetUrl', 'categoryCertUrl', 'pwdCertUrl', 'domicileCertUrl',
      'status', 'applicationFee', 'paymentId', 'paymentStatus',
      'reviewedBy', 'reviewedAt', 'rejectionReason', 'submittedAt', 'confirmedAt'
    ];
    const updates: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    for (const [key, value] of Object.entries(data)) {
      if (allowed.includes(key) && value !== undefined) {
        const column = key.replace(/([A-Z])/g, '_$1').toLowerCase();
        updates.push(`${column} = $${paramIndex}`);
        values.push(value);
        paramIndex++;
      }
    }

    if (updates.length === 0) return;

    updates.push(`updated_at = $${paramIndex}`);
    values.push(new Date().toISOString());
    values.push(id);

    await execute(`UPDATE admission_forms SET ${updates.join(', ')} WHERE id = $${paramIndex + 1}`, values);
  },

  async submitAdmissionForm(id: string): Promise<void> {
    const now = new Date().toISOString();
    await execute(
      `UPDATE admission_forms SET status = 'SUBMITTED', submitted_at = $1, updated_at = $1 WHERE id = $2`,
      [now, id]
    );
  },

  async reviewAdmissionForm(id: string, reviewedBy: string, status: string, rejectionReason?: string): Promise<void> {
    const now = new Date().toISOString();
    await execute(
      `UPDATE admission_forms SET status = $1, reviewed_by = $2, reviewed_at = $3, rejection_reason = $4, updated_at = $3 WHERE id = $5`,
      [status, reviewedBy, now, rejectionReason || null, id]
    );
  },

  // EXAM CENTERS
  async createExamCenter(data: any): Promise<any> {
    const now = new Date().toISOString();
    const id = data.id || uuidv4();
    const center = { id, ...data, createdAt: now, updatedAt: now };

    await execute(
      `INSERT INTO exam_centers (
        id, exam_id, code, name, type, address_line1, address_line2, city, state, pincode,
        landmark, latitude, longitude, total_capacity, allocated_capacity,
        has_cctv, has_biometric, has_jammer, computer_count,
        center_incharge_name, center_incharge_mobile, center_incharge_email,
        is_active, instructions, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26)`,
      [
        center.id, center.examId, center.code, center.name, center.type || 'offline',
        center.addressLine1, center.addressLine2, center.city, center.state, center.pincode,
        center.landmark, center.latitude, center.longitude, center.totalCapacity || 500, center.allocatedCapacity || 0,
        center.hasCctv !== false, center.hasBiometric !== false, center.hasJammer !== false, center.computerCount,
        center.centerInchargeName, center.centerInchargeMobile, center.centerInchargeEmail,
        center.isActive !== false, center.instructions, now, now
      ]
    );
    return center;
  },

  async getExamCenters(examId: string | null, activeOnly = true): Promise<any[]> {
    let sql: string;
    let values: any[];
    if (examId) {
      sql = 'SELECT * FROM exam_centers WHERE exam_id = $1';
      values = [examId];
    } else {
      sql = 'SELECT * FROM exam_centers WHERE 1=1';
      values = [];
    }
    if (activeOnly) sql += ' AND is_active = true';
    sql += ' ORDER BY city, code';
    return query(sql, values);
  },

  async getExamCenterById(id: string): Promise<any | null> {
    return queryOne('SELECT * FROM exam_centers WHERE id = $1 LIMIT 1', [id]);
  },

  async updateExamCenter(id: string, data: any): Promise<void> {
    const allowed = ['code', 'name', 'type', 'addressLine1', 'addressLine2', 'city', 'state', 'pincode', 'landmark',
      'latitude', 'longitude', 'totalCapacity', 'hasCctv', 'hasBiometric', 'hasJammer', 'computerCount',
      'centerInchargeName', 'centerInchargeMobile', 'centerInchargeEmail', 'isActive', 'instructions'];
    const updates: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    for (const [key, value] of Object.entries(data)) {
      if (allowed.includes(key) && value !== undefined) {
        const column = key.replace(/([A-Z])/g, '_$1').toLowerCase();
        updates.push(`${column} = $${paramIndex}`);
        values.push(value);
        paramIndex++;
      }
    }
    if (updates.length === 0) return;

    updates.push(`updated_at = $${paramIndex}`);
    values.push(new Date().toISOString());
    values.push(id);

    await execute(`UPDATE exam_centers SET ${updates.join(', ')} WHERE id = $${paramIndex + 1}`, values);
  },

  async incrementCenterAllocation(centerId: string, count = 1): Promise<void> {
    await execute(
      `UPDATE exam_centers SET allocated_capacity = allocated_capacity + $1, updated_at = $2 WHERE id = $3`,
      [count, new Date().toISOString(), centerId]
    );
  },

  // EXAM SHIFTS
  async createExamShift(data: any): Promise<any> {
    const now = new Date().toISOString();
    const id = data.id || uuidv4();
    const shift = { id, ...data, createdAt: now, updatedAt: now };

    await execute(
      `INSERT INTO exam_shifts (id, exam_id, exam_center_id, shift_date, shift_name, start_time, end_time, reporting_time, gate_closing_time, capacity, allocated_count, is_active, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
      [shift.id, shift.examId, shift.examCenterId, shift.shiftDate, shift.shiftName,
       shift.startTime, shift.endTime, shift.reportingTime, shift.gateClosingTime,
       shift.capacity || 0, shift.allocatedCount || 0, shift.isActive !== false, now, now]
    );
    return shift;
  },

  async getExamShifts(examId?: string, centerId?: string): Promise<any[]> {
    let sql = 'SELECT * FROM exam_shifts WHERE 1=1';
    const values: any[] = [];
    let paramIndex = 1;

    if (examId) {
      sql += ` AND exam_id = $${paramIndex}`;
      values.push(examId);
      paramIndex++;
    }
    if (centerId) {
      sql += ` AND exam_center_id = $${paramIndex}`;
      values.push(centerId);
    }
    sql += ' ORDER BY shift_date, start_time';
    return query(sql, values);
  },

  async getExamShiftById(id: string): Promise<any | null> {
    return queryOne('SELECT * FROM exam_shifts WHERE id = $1 LIMIT 1', [id]);
  },

  async updateExamShiftAllocatedCount(shiftId: string, count: number): Promise<void> {
    await execute(
      `UPDATE exam_shifts SET allocated_count = $1, updated_at = $2 WHERE id = $3`,
      [count, new Date().toISOString(), shiftId]
    );
  },

  // ADMIT CARDS
  async createAdmitCard(data: any): Promise<any> {
    const now = new Date().toISOString();
    const id = data.id || uuidv4();

    // Generate admit card number - use exam info from exam_shift
    const shiftInfo = await queryOne('SELECT es.shift_name, ec.code as center_code, c.slug as exam_slug FROM exam_shifts es JOIN exam_centers ec ON ec.id = es.exam_center_id JOIN courses c ON c.id = ec.exam_id WHERE es.id = $1', [data.examShiftId]);
    const examCode = shiftInfo?.exam_slug?.toUpperCase().substring(0, 6).replace(/-/g, '') || 'BTECH';
    const seq = await queryOne('SELECT COUNT(*) + 1 as seq FROM admit_cards WHERE exam_shift_id = $1', [data.examShiftId]);
    const admitCardNumber = `ADM${examCode}${String(seq?.seq || 1).padStart(6, '0')}`;

    // Generate roll number
    const center = await queryOne('SELECT code FROM exam_centers WHERE id = $1', [data.examCenterId]);
    const shift = await queryOne('SELECT shift_name FROM exam_shifts WHERE id = $1', [data.examShiftId]);
    const centerSeq = await queryOne('SELECT COUNT(*) + 1 as seq FROM admit_cards WHERE exam_center_id = $1 AND exam_shift_id = $2', [data.examCenterId, data.examShiftId]);
    const rollNumber = `${center?.code || 'CTR'}${shift?.shift_name?.charAt(0) || 'A'}${String(centerSeq?.seq || 1).padStart(4, '0')}`;

    const card = { id, ...data, admitCardNumber, rollNumber, createdAt: now, updatedAt: now };

    await execute(
      `INSERT INTO admit_cards (
        id, form_id, admit_card_number, exam_center_id, exam_shift_id, roll_number, seat_number, lab_number, system_number,
        exam_name, exam_date, shift_name, reporting_time, gate_closing_time, exam_start_time, exam_end_time,
        center_name, center_address, center_code,
        candidate_name, candidate_photo_url, candidate_signature_url, father_name, mother_name, category, dob, gender,
        qr_code_data, qr_code_url, barcode_data,
        is_downloaded, downloaded_at, download_count, is_verified, verified_at, verified_by, generated_at, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36,$37,$38,$39)`,
      [
        card.id, card.formId, card.admitCardNumber, card.examCenterId, card.examShiftId, card.rollNumber,
        card.seatNumber, card.labNumber, card.systemNumber,
        card.examName, card.examDate, card.shiftName, card.reportingTime, card.gateClosingTime,
        card.examStartTime, card.examEndTime, card.centerName, card.centerAddress, card.centerCode,
        card.candidateName, card.candidatePhotoUrl, card.candidateSignatureUrl, card.fatherName, card.motherName,
        card.category, card.dob, card.gender, card.qrCodeData, card.qrCodeUrl, card.barcodeData,
        false, null, 0, false, null, null, now, now, now
      ]
    );
    return card;
  },

  async getAdmitCardById(id: string): Promise<any | null> {
    return queryOne('SELECT * FROM admit_cards WHERE id = $1 LIMIT 1', [id]);
  },

  async getAdmitCardByFormId(formId: string): Promise<any | null> {
    return queryOne('SELECT * FROM admit_cards WHERE form_id = $1 LIMIT 1', [formId]);
  },

  async getAdmitCardByNumber(admitCardNumber: string): Promise<any | null> {
    return queryOne('SELECT * FROM admit_cards WHERE admit_card_number = $1 LIMIT 1', [admitCardNumber]);
  },

  async getAdmitCards(filters: any = {}): Promise<any[]> {
    let sql = 'SELECT * FROM admit_cards WHERE 1=1';
    const values: any[] = [];
    let paramIndex = 1;

    if (filters.examCenterId) {
      sql += ` AND exam_center_id = $${paramIndex}`;
      values.push(filters.examCenterId);
      paramIndex++;
    }
    if (filters.examShiftId) {
      sql += ` AND exam_shift_id = $${paramIndex}`;
      values.push(filters.examShiftId);
      paramIndex++;
    }
    if (filters.isDownloaded !== undefined) {
      sql += ` AND is_downloaded = $${paramIndex}`;
      values.push(filters.isDownloaded);
      paramIndex++;
    }
    if (filters.formId) {
      sql += ` AND form_id = $${paramIndex}`;
      values.push(filters.formId);
      paramIndex++;
    }

    sql += ' ORDER BY generated_at DESC';

    if (filters.limit) {
      sql += ` LIMIT $${paramIndex}`;
      values.push(filters.limit);
    }
    if (filters.offset) {
      sql += ` OFFSET $${paramIndex + 1}`;
      values.push(filters.offset);
    }

    return query(sql, values);
  },

  async verifyAdmitCard(id: string, verifiedBy: string): Promise<void> {
    const now = new Date().toISOString();
    await execute(
      `UPDATE admit_cards SET is_verified = true, verified_at = $1, verified_by = $2, updated_at = $1 WHERE id = $3`,
      [now, verifiedBy, id]
    );
  },

  // EXAM ATTENDANCE
  async createExamAttendance(data: any): Promise<any> {
    const now = new Date().toISOString();
    const id = data.id || uuidv4();
    const attendance = { id, ...data, createdAt: now, updatedAt: now };

    await execute(
      `INSERT INTO exam_attendance (
        id, admit_card_id, form_id, exam_shift_id, check_in_time, check_in_method, verified_by,
        biometric_verified, biometric_data, live_photo_url, face_match_score, face_verified,
        id_proof_verified, id_proof_type, id_proof_number, status, remarks,
        check_out_time, early_exit, early_exit_reason, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)`,
      [
        attendance.id, attendance.admitCardId, attendance.formId, attendance.examShiftId,
        attendance.checkInTime, attendance.checkInMethod, attendance.verifiedBy,
        attendance.biometricVerified, JSON.stringify(attendance.biometricData || {}),
        attendance.livePhotoUrl, attendance.faceMatchScore, attendance.faceVerified,
        attendance.idProofVerified, attendance.idProofType, attendance.idProofNumber,
        attendance.status || 'ABSENT', attendance.remarks,
        attendance.checkOutTime, attendance.earlyExit, attendance.earlyExitReason, now, now
      ]
    );
    return attendance;
  },

  async getExamAttendanceByAdmitCardId(admitCardId: string): Promise<any | null> {
    return queryOne('SELECT * FROM exam_attendance WHERE admit_card_id = $1 LIMIT 1', [admitCardId]);
  },

  async getExamAttendanceByShift(examShiftId: string): Promise<any[]> {
    return query('SELECT * FROM exam_attendance WHERE exam_shift_id = $1 ORDER BY check_in_time', [examShiftId]);
  },

  async updateExamAttendance(id: string, data: any): Promise<void> {
    const allowed = ['checkInTime', 'checkInMethod', 'verifiedBy', 'biometricVerified', 'biometricData',
      'livePhotoUrl', 'faceMatchScore', 'faceVerified', 'idProofVerified', 'idProofType', 'idProofNumber',
      'status', 'remarks', 'checkOutTime', 'earlyExit', 'earlyExitReason'];
    const updates: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    for (const [key, value] of Object.entries(data)) {
      if (allowed.includes(key) && value !== undefined) {
        const column = key.replace(/([A-Z])/g, '_$1').toLowerCase();
        updates.push(`${column} = $${paramIndex}`);
        values.push(typeof value === 'object' ? JSON.stringify(value) : value);
        paramIndex++;
      }
    }
    if (updates.length === 0) return;

    updates.push(`updated_at = $${paramIndex}`);
    values.push(new Date().toISOString());
    values.push(id);

    await execute(`UPDATE exam_attendance SET ${updates.join(', ')} WHERE id = $${paramIndex + 1}`, values);
  },

  // ONLINE EXAM SESSIONS
  async createOnlineExamSession(data: any): Promise<any> {
    const now = new Date().toISOString();
    const id = data.id || uuidv4();
    const sessionToken = uuidv4().replace(/-/g, '').substring(0, 32);
    const accessCode = Math.floor(100000 + Math.random() * 900000).toString();
    const session = { id, ...data, sessionToken, accessCode, createdAt: now, updatedAt: now };

    await execute(
      `INSERT INTO online_exam_sessions (
        id, admit_card_id, form_id, exam_shift_id, session_token, access_code,
        user_agent, ip_address, screen_resolution, timezone, browser_fingerprint, device_id,
        login_time, exam_start_time, exam_end_time, scheduled_end_time, time_remaining_seconds, extra_time_granted,
        fullscreen_entered_at, fullscreen_exits_count, last_fullscreen_exit_at,
        tab_switches_count, last_tab_switch_at, copy_paste_attempts, right_click_attempts, devtools_opened_count,
        proctoring_enabled, camera_access_granted, mic_access_granted, screen_share_active,
        face_detected, last_face_detected_at, face_missing_duration_seconds, multiple_faces_detected_count, last_multiple_faces_at,
        looking_away_count, last_looking_away_at,
        violation_count, warning_count, critical_violation_count, auto_submitted, auto_submit_reason,
        terminated_by, terminated_at, termination_reason,
        network_disconnects, total_offline_duration_seconds, last_heartbeat_at, last_sync_at,
        answers_synced_count, last_answer_sync_at, draft_answers, status, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36,$37,$38,$39,$40,$41,$42,$43,$44,$45,$46,$47,$48,$49,$50,$51,$52,$53,$54,$55)`,
      [
        session.id, session.admitCardId, session.formId, session.examShiftId, session.sessionToken, session.accessCode,
        session.userAgent, session.ipAddress, session.screenResolution, session.timezone, session.browserFingerprint, session.deviceId,
        session.loginTime, session.examStartTime, session.examEndTime, session.scheduledEndTime, session.timeRemainingSeconds || 0, session.extraTimeGranted || 0,
        session.fullscreenEnteredAt, session.fullscreenExitsCount || 0, session.lastFullscreenExitAt,
        session.tabSwitchesCount || 0, session.lastTabSwitchAt, session.copyPasteAttempts || 0, session.rightClickAttempts || 0, session.devtoolsOpenedCount || 0,
        session.proctoringEnabled !== false, session.cameraAccessGranted, session.micAccessGranted, session.screenShareActive,
        session.faceDetected, session.lastFaceDetectedAt, session.faceMissingDurationSeconds || 0, session.multipleFacesDetectedCount || 0, session.lastMultipleFacesAt,
        session.lookingAwayCount || 0, session.lastLookingAwayAt,
        session.violationCount || 0, session.warningCount || 0, session.criticalViolationCount || 0, session.autoSubmitted, session.autoSubmitReason,
        session.terminatedBy, session.terminatedAt, session.terminationReason,
        session.networkDisconnects || 0, session.totalOfflineDurationSeconds || 0, session.lastHeartbeatAt, session.lastSyncAt,
        session.answersSyncedCount || 0, session.lastAnswerSyncAt, JSON.stringify(session.draftAnswers || {}), session.status || 'NOT_STARTED', now, now
      ]
    );
    return session;
  },

  async getOnlineExamSessionById(id: string): Promise<any | null> {
    return queryOne('SELECT * FROM online_exam_sessions WHERE id = $1 LIMIT 1', [id]);
  },

  async getOnlineExamSessionByToken(sessionToken: string): Promise<any | null> {
    return queryOne('SELECT * FROM online_exam_sessions WHERE session_token = $1 LIMIT 1', [sessionToken]);
  },

  async getOnlineExamSessionByAdmitCardId(admitCardId: string): Promise<any | null> {
    return queryOne('SELECT * FROM online_exam_sessions WHERE admit_card_id = $1 LIMIT 1', [admitCardId]);
  },

  async getOnlineExamSessionsByShift(examShiftId: string): Promise<any[]> {
    return query('SELECT * FROM online_exam_sessions WHERE exam_shift_id = $1 ORDER BY login_time DESC', [examShiftId]);
  },

  async updateOnlineExamSession(id: string, data: any): Promise<void> {
    const allowed = [
      'loginTime', 'examStartTime', 'examEndTime', 'scheduledEndTime', 'timeRemainingSeconds', 'extraTimeGranted',
      'fullscreenEnteredAt', 'fullscreenExitsCount', 'lastFullscreenExitAt',
      'tabSwitchesCount', 'lastTabSwitchAt', 'copyPasteAttempts', 'rightClickAttempts', 'devtoolsOpenedCount',
      'cameraAccessGranted', 'micAccessGranted', 'screenShareActive',
      'faceDetected', 'lastFaceDetectedAt', 'faceMissingDurationSeconds', 'multipleFacesDetectedCount', 'lastMultipleFacesAt',
      'lookingAwayCount', 'lastLookingAwayAt',
      'violationCount', 'warningCount', 'criticalViolationCount', 'autoSubmitted', 'autoSubmitReason',
      'terminatedBy', 'terminatedAt', 'terminationReason',
      'networkDisconnects', 'totalOfflineDurationSeconds', 'lastHeartbeatAt', 'lastSyncAt',
      'answersSyncedCount', 'lastAnswerSyncAt', 'draftAnswers', 'status'
    ];
    const updates: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    for (const [key, value] of Object.entries(data)) {
      if (allowed.includes(key) && value !== undefined) {
        const column = key.replace(/([A-Z])/g, '_$1').toLowerCase();
        updates.push(`${column} = $${paramIndex}`);
        values.push(typeof value === 'object' ? JSON.stringify(value) : value);
        paramIndex++;
      }
    }
    if (updates.length === 0) return;

    updates.push(`updated_at = $${paramIndex}`);
    values.push(new Date().toISOString());
    values.push(id);

    await execute(`UPDATE online_exam_sessions SET ${updates.join(', ')} WHERE id = $${paramIndex + 1}`, values);
  },

  async saveOnlineExamAnswer(data: any): Promise<any> {
    const now = new Date().toISOString();
    const id = data.id || uuidv4();
    const answer = { id, ...data, createdAt: now, updatedAt: now };

    await execute(
      `INSERT INTO online_exam_answers (id, session_id, question_id, selected_option, is_marked_for_review, time_spent_seconds, answer_sequence, changed_count, first_answered_at, last_changed_at, synced_at, is_synced, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       ON CONFLICT (session_id, question_id, created_at) DO UPDATE SET
         selected_option = EXCLUDED.selected_option,
         is_marked_for_review = EXCLUDED.is_marked_for_review,
         time_spent_seconds = EXCLUDED.time_spent_seconds,
         answer_sequence = EXCLUDED.answer_sequence,
         changed_count = EXCLUDED.changed_count,
         last_changed_at = EXCLUDED.last_changed_at,
         synced_at = EXCLUDED.synced_at,
         is_synced = EXCLUDED.is_synced,
         updated_at = EXCLUDED.updated_at`,
      [
        answer.id, answer.sessionId, answer.questionId, JSON.stringify(answer.selectedOption),
        answer.isMarkedForReview || false, answer.timeSpentSeconds || 0, answer.answerSequence || 0,
        answer.changedCount || 0, answer.firstAnsweredAt, answer.lastChangedAt,
        answer.syncedAt, answer.isSynced || false, now, now
      ]
    );
    return answer;
  },

  async getOnlineExamAnswers(sessionId: string): Promise<any[]> {
    return query('SELECT * FROM online_exam_answers WHERE session_id = $1 ORDER BY answer_sequence', [sessionId]);
  },

  async syncOnlineExamAnswers(sessionId: string, answers: any[]): Promise<void> {
    const now = new Date().toISOString();
    for (const ans of answers) {
      await this.saveOnlineExamAnswer({ ...ans, sessionId, syncedAt: now, isSynced: true });
    }
    await execute(
      `UPDATE online_exam_sessions SET answers_synced_count = $1, last_answer_sync_at = $2, updated_at = $2 WHERE id = $3`,
      [answers.length, now, sessionId]
    );
  },

  // EXAM RESULTS
  async createExamResult(data: any): Promise<any> {
    const now = new Date().toISOString();
    const id = data.id || uuidv4();
    const result = { id, ...data, createdAt: now, updatedAt: now };

    await execute(
      `INSERT INTO exam_results (
        id, form_id, session_id, attendance_id,
        total_questions, attempted_questions, correct_answers, incorrect_answers, unanswered_questions, marked_for_review,
        physics_score, chemistry_score, mathematics_score,
        total_score, max_possible_score, percentage,
        normalized_score, normalized_percentage,
        all_india_rank, category_rank, state_rank, state_category_rank,
        all_india_percentile, category_percentile, state_percentile,
        is_qualified, qualifying_cutoff_score, qualifying_cutoff_percentile,
        answer_key_version, evaluated_at, evaluated_by, result_status,
        objection_window_opens_at, objection_window_closes_at,
        total_objections_raised, objections_accepted, score_after_objections,
        created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36,$37,$38,$39)`,
      [
        result.id, result.formId, result.sessionId, result.attendanceId,
        result.totalQuestions || 0, result.attemptedQuestions || 0, result.correctAnswers || 0, result.incorrectAnswers || 0, result.unansweredQuestions || 0, result.markedForReview || 0,
        result.physicsScore || 0, result.chemistryScore || 0, result.mathematicsScore || 0,
        result.totalScore || 0, result.maxPossibleScore || 0, result.percentage || 0,
        result.normalizedScore, result.normalizedPercentage,
        result.allIndiaRank, result.categoryRank, result.stateRank, result.stateCategoryRank,
        result.allIndiaPercentile, result.categoryPercentile, result.statePercentile,
        result.isQualified || false, result.qualifyingCutoffScore, result.qualifyingCutoffPercentile,
        result.answerKeyVersion, result.evaluatedAt, result.evaluatedBy, result.resultStatus || 'PROVISIONAL',
        result.objectionWindowOpensAt, result.objectionWindowClosesAt,
        result.totalObjectionsRaised || 0, result.objectionsAccepted || 0, result.scoreAfterObjections,
        now, now
      ]
    );
    return result;
  },

  async getExamResultByFormId(formId: string): Promise<any | null> {
    return queryOne('SELECT * FROM exam_results WHERE form_id = $1 LIMIT 1', [formId]);
  },

  async getExamResults(filters: any = {}): Promise<any[]> {
    let sql = 'SELECT * FROM exam_results WHERE 1=1';
    const values: any[] = [];
    let paramIndex = 1;

    if (filters.examId) {
      sql += ` AND form_id IN (SELECT id FROM admission_forms WHERE exam_id = $${paramIndex})`;
      values.push(filters.examId);
      paramIndex++;
    }
    if (filters.isQualified !== undefined) {
      sql += ` AND is_qualified = $${paramIndex}`;
      values.push(filters.isQualified);
      paramIndex++;
    }
    if (filters.resultStatus) {
      sql += ` AND result_status = $${paramIndex}`;
      values.push(filters.resultStatus);
      paramIndex++;
    }

    sql += ' ORDER BY all_india_rank ASC NULLS LAST, total_score DESC';

    if (filters.limit) {
      sql += ` LIMIT $${paramIndex}`;
      values.push(filters.limit);
    }
    if (filters.offset) {
      sql += ` OFFSET $${paramIndex + 1}`;
      values.push(filters.offset);
    }

    return query(sql, values);
  },

  async updateExamResult(id: string, data: any): Promise<void> {
    const allowed = [
      'totalQuestions', 'attemptedQuestions', 'correctAnswers', 'incorrectAnswers', 'unansweredQuestions', 'markedForReview',
      'physicsScore', 'chemistryScore', 'mathematicsScore',
      'totalScore', 'maxPossibleScore', 'percentage',
      'normalizedScore', 'normalizedPercentage',
      'allIndiaRank', 'categoryRank', 'stateRank', 'stateCategoryRank',
      'allIndiaPercentile', 'categoryPercentile', 'statePercentile',
      'isQualified', 'qualifyingCutoffScore', 'qualifyingCutoffPercentile',
      'answerKeyVersion', 'evaluatedAt', 'evaluatedBy', 'resultStatus',
      'objectionWindowOpensAt', 'objectionWindowClosesAt',
      'totalObjectionsRaised', 'objectionsAccepted', 'scoreAfterObjections'
    ];
    const updates: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    for (const [key, value] of Object.entries(data)) {
      if (allowed.includes(key) && value !== undefined) {
        const column = key.replace(/([A-Z])/g, '_$1').toLowerCase();
        updates.push(`${column} = $${paramIndex}`);
        values.push(value);
        paramIndex++;
      }
    }
    if (updates.length === 0) return;

    updates.push(`updated_at = $${paramIndex}`);
    values.push(new Date().toISOString());
    values.push(id);

    await execute(`UPDATE exam_results SET ${updates.join(', ')} WHERE id = $${paramIndex + 1}`, values);
  },

  // COUNSELING ROUNDS
  async createCounselingRound(data: any): Promise<any> {
    const now = new Date().toISOString();
    const id = data.id || uuidv4();
    const round = { id, ...data, createdAt: now, updatedAt: now };

    await execute(
      `INSERT INTO counseling_rounds (id, exam_id, round_number, round_name, round_type,
       registration_start, registration_end, choice_filling_start, choice_filling_end,
       seat_allotment_date, result_publication_date, reporting_start, reporting_end,
       is_active, is_completed, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
      [round.id, round.examId, round.roundNumber, round.roundName, round.roundType,
       round.registrationStart, round.registrationEnd, round.choiceFillingStart, round.choiceFillingEnd,
       round.seatAllotmentDate, round.resultPublicationDate, round.reportingStart, round.reportingEnd,
       round.isActive || false, round.isCompleted || false, now, now]
    );
    return round;
  },

  async getCounselingRounds(examId: string): Promise<any[]> {
    return query('SELECT * FROM counseling_rounds WHERE exam_id = $1 ORDER BY round_number', [examId]);
  },

  async getCounselingRoundById(id: string): Promise<any | null> {
    return queryOne('SELECT * FROM counseling_rounds WHERE id = $1 LIMIT 1', [id]);
  },

  async updateCounselingRound(id: string, data: any): Promise<void> {
    const allowed = ['roundName', 'roundType', 'registrationStart', 'registrationEnd', 'choiceFillingStart', 'choiceFillingEnd',
      'seatAllotmentDate', 'resultPublicationDate', 'reportingStart', 'reportingEnd', 'isActive', 'isCompleted'];
    const updates: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    for (const [key, value] of Object.entries(data)) {
      if (allowed.includes(key) && value !== undefined) {
        const column = key.replace(/([A-Z])/g, '_$1').toLowerCase();
        updates.push(`${column} = $${paramIndex}`);
        values.push(value);
        paramIndex++;
      }
    }
    if (updates.length === 0) return;

    updates.push(`updated_at = $${paramIndex}`);
    values.push(new Date().toISOString());
    values.push(id);

    await execute(`UPDATE counseling_rounds SET ${updates.join(', ')} WHERE id = $${paramIndex + 1}`, values);
  },

  // INSTITUTES
  async createInstitute(data: any): Promise<any> {
    const now = new Date().toISOString();
    const id = data.id || uuidv4();
    const institute = { id, ...data, createdAt: now, updatedAt: now };

    await execute(
      `INSERT INTO institutes (id, code, name, short_name, type, state, city, address, website_url, email, phone, established_year, nirf_rank, naac_grade, is_active, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
      [institute.id, institute.code, institute.name, institute.shortName, institute.type, institute.state, institute.city,
       institute.address, institute.websiteUrl, institute.email, institute.phone, institute.establishedYear,
       institute.nirfRank, institute.naacGrade, institute.isActive !== false, now, now]
    );
    return institute;
  },

  async getInstitutes(filters: any = {}): Promise<any[]> {
    let sql = 'SELECT * FROM institutes WHERE 1=1';
    const values: any[] = [];
    let paramIndex = 1;

    if (filters.type) {
      sql += ` AND type = $${paramIndex}`;
      values.push(filters.type);
      paramIndex++;
    }
    if (filters.state) {
      sql += ` AND state = $${paramIndex}`;
      values.push(filters.state);
      paramIndex++;
    }
    if (filters.isActive !== undefined) {
      sql += ` AND is_active = $${paramIndex}`;
      values.push(filters.isActive);
      paramIndex++;
    }
    sql += ' ORDER BY type, name';
    return query(sql, values);
  },

  async getInstituteById(id: string): Promise<any | null> {
    return queryOne('SELECT * FROM institutes WHERE id = $1 LIMIT 1', [id]);
  },

  // PROGRAMS
  async createProgram(data: any): Promise<any> {
    const now = new Date().toISOString();
    const id = data.id || uuidv4();
    const program = { id, ...data, createdAt: now, updatedAt: now };

    await execute(
      `INSERT INTO programs (id, institute_id, code, name, full_name, duration_years, degree_type, total_seats, tuition_fee_per_year, is_active, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [program.id, program.instituteId, program.code, program.name, program.fullName, program.durationYears || 4,
       program.degreeType || 'B.TECH', program.totalSeats || 60, program.tuitionFeePerYear, program.isActive !== false, now, now]
    );
    return program;
  },

  async getPrograms(filters: any = {}): Promise<any[]> {
    let sql = 'SELECT p.*, i.name as institute_name, i.code as institute_code, i.type as institute_type, i.state, i.city FROM programs p JOIN institutes i ON i.id = p.institute_id WHERE 1=1';
    const values: any[] = [];
    let paramIndex = 1;

    if (filters.instituteId) {
      sql += ` AND p.institute_id = $${paramIndex}`;
      values.push(filters.instituteId);
      paramIndex++;
    }
    if (filters.isActive !== undefined) {
      sql += ` AND p.is_active = $${paramIndex}`;
      values.push(filters.isActive);
      paramIndex++;
    }
    sql += ' ORDER BY i.type, i.name, p.code';
    return query(sql, values);
  },

  async getProgramById(id: string): Promise<any | null> {
    return queryOne('SELECT * FROM programs WHERE id = $1 LIMIT 1', [id]);
  },

  // SEAT MATRIX
  async createSeatMatrix(data: any): Promise<any> {
    const now = new Date().toISOString();
    const id = data.id || uuidv4();
    const matrix = { id, ...data, createdAt: now, updatedAt: now };

    await execute(
      `INSERT INTO seat_matrix (
        id, counseling_round_id, program_id, general_seats, ews_seats, obc_ncl_seats, sc_seats, st_seats, pwd_seats,
        tfw_seats, km_seats, os_seats, seats_filled, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      [matrix.id, matrix.counselingRoundId, matrix.programId, matrix.generalSeats || 0, matrix.ewsSeats || 0,
       matrix.obcNclSeats || 0, matrix.scSeats || 0, matrix.stSeats || 0, matrix.pwdSeats || 0,
       matrix.tfwSeats || 0, matrix.kmSeats || 0, matrix.osSeats || 0, matrix.seatsFilled || 0, now, now]
    );
    return matrix;
  },

  async getSeatMatrix(counselingRoundId: string): Promise<any[]> {
    return query('SELECT * FROM seat_matrix WHERE counseling_round_id = $1 ORDER BY program_id', [counselingRoundId]);
  },

  async updateSeatMatrixFilled(counselingRoundId: string, programId: string, filled: number): Promise<void> {
    await execute(
      `UPDATE seat_matrix SET seats_filled = $1, updated_at = $2 WHERE counseling_round_id = $3 AND program_id = $4`,
      [filled, new Date().toISOString(), counselingRoundId, programId]
    );
  },

  // STUDENT CHOICES
  async createStudentChoice(data: any): Promise<any> {
    const now = new Date().toISOString();
    const id = data.id || uuidv4();
    const choice = { id, ...data, createdAt: now, updatedAt: now };

    await execute(
      `INSERT INTO student_choices (id, form_id, counseling_round_id, choice_number, program_id, institute_id, seat_category, is_locked, locked_at, locked_by, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [choice.id, choice.formId, choice.counselingRoundId, choice.choiceNumber, choice.programId,
       choice.instituteId, choice.seatCategory, choice.isLocked || false, choice.lockedAt, choice.lockedBy, now, now]
    );
    return choice;
  },

  async getStudentChoices(formId: string, counselingRoundId: string): Promise<any[]> {
    return query('SELECT * FROM student_choices WHERE form_id = $1 AND counseling_round_id = $2 ORDER BY choice_number', [formId, counselingRoundId]);
  },

  async lockStudentChoices(formId: string, counselingRoundId: string, lockedBy: string): Promise<void> {
    const now = new Date().toISOString();
    await execute(
      `UPDATE student_choices SET is_locked = true, locked_at = $1, locked_by = $2, updated_at = $1 WHERE form_id = $3 AND counseling_round_id = $4`,
      [now, lockedBy, formId, counselingRoundId]
    );
  },

  // SEAT ALLOTMENTS
  async createSeatAllotment(data: any): Promise<any> {
    const now = new Date().toISOString();
    const id = data.id || uuidv4();
    const allotment = { id, ...data, createdAt: now, updatedAt: now };

    await execute(
      `INSERT INTO seat_allotments (
        id, form_id, counseling_round_id, program_id, institute_id, allotted_category, choice_number,
        status, float_option, freeze_option, slide_option,
        reported_at, reported_by, reporting_center_id, document_verification_status,
        seat_acceptance_fee, fee_paid, fee_payment_id, fee_paid_at,
        allotted_at, accepted_at, cancelled_at, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)`,
      [allotment.id, allotment.formId, allotment.counselingRoundId, allotment.programId, allotment.instituteId,
       allotment.allottedCategory, allotment.choiceNumber, allotment.status || 'ALLOTTED',
       allotment.floatOption !== false, allotment.freezeOption || false, allotment.slideOption || false,
       allotment.reportedAt, allotment.reportedBy, allotment.reportingCenterId, allotment.documentVerificationStatus || 'PENDING',
       allotment.seatAcceptanceFee, allotment.feePaid || false, allotment.feePaymentId, allotment.feePaidAt,
       now, allotment.acceptedAt, allotment.cancelledAt, now, now]
    );
    return allotment;
  },

  async getSeatAllotmentByFormAndRound(formId: string, counselingRoundId: string): Promise<any | null> {
    return queryOne('SELECT * FROM seat_allotments WHERE form_id = $1 AND counseling_round_id = $2 LIMIT 1', [formId, counselingRoundId]);
  },

  async getSeatAllotments(filters: any = {}): Promise<any[]> {
    let sql = 'SELECT * FROM seat_allotments WHERE 1=1';
    const values: any[] = [];
    let paramIndex = 1;

    if (filters.counselingRoundId) {
      sql += ` AND counseling_round_id = $${paramIndex}`;
      values.push(filters.counselingRoundId);
      paramIndex++;
    }
    if (filters.status) {
      sql += ` AND status = $${paramIndex}`;
      values.push(filters.status);
      paramIndex++;
    }
    if (filters.instituteId) {
      sql += ` AND institute_id = $${paramIndex}`;
      values.push(filters.instituteId);
      paramIndex++;
    }
    sql += ' ORDER BY allotted_at DESC';
    return query(sql, values);
  },

  async updateSeatAllotment(id: string, data: any): Promise<void> {
    const allowed = ['status', 'floatOption', 'freezeOption', 'slideOption', 'reportedAt', 'reportedBy',
      'reportingCenterId', 'documentVerificationStatus', 'seatAcceptanceFee', 'feePaid', 'feePaymentId', 'feePaidAt',
      'acceptedAt', 'cancelledAt'];
    const updates: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    for (const [key, value] of Object.entries(data)) {
      if (allowed.includes(key) && value !== undefined) {
        const column = key.replace(/([A-Z])/g, '_$1').toLowerCase();
        updates.push(`${column} = $${paramIndex}`);
        values.push(value);
        paramIndex++;
      }
    }
    if (updates.length === 0) return;

    updates.push(`updated_at = $${paramIndex}`);
    values.push(new Date().toISOString());
    values.push(id);

    await execute(`UPDATE seat_allotments SET ${updates.join(', ')} WHERE id = $${paramIndex + 1}`, values);
  },

  // DOCUMENT VERIFICATION
  async createDocumentVerification(data: any): Promise<any> {
    const now = new Date().toISOString();
    const id = data.id || uuidv4();
    const dv = { id, ...data, createdAt: now, updatedAt: now };

    await execute(
      `INSERT INTO document_verification (
        id, form_id, counseling_round_id, photo_verified, signature_verified, id_proof_verified,
        marksheet_verified, category_cert_verified, pwd_cert_verified, domicile_cert_verified,
        income_cert_verified, transfer_cert_verified, migration_cert_verified, gap_cert_verified,
        medical_cert_verified, overall_status, discrepancy_details,
        verified_by, verified_at, verification_center_id, verifier_remarks, admin_remarks,
        created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)`,
      [dv.id, dv.formId, dv.counselingRoundId, dv.photoVerified || false, dv.signatureVerified || false, dv.idProofVerified || false,
       dv.marksheetVerified || false, dv.categoryCertVerified || false, dv.pwdCertVerified || false, dv.domicileCertVerified || false,
       dv.incomeCertVerified || false, dv.transferCertVerified || false, dv.migrationCertVerified || false, dv.gapCertVerified || false,
       dv.medicalCertVerified || false, dv.overallStatus || 'PENDING', dv.discrepancyDetails,
       dv.verifiedBy, dv.verifiedAt, dv.verificationCenterId, dv.verifierRemarks, dv.adminRemarks, now, now]
    );
    return dv;
  },

  async getDocumentVerification(formId: string, counselingRoundId?: string): Promise<any | null> {
    let sql = 'SELECT * FROM document_verification WHERE form_id = $1';
    const values = [formId];
    if (counselingRoundId) {
      sql += ' AND counseling_round_id = $2';
      values.push(counselingRoundId);
    }
    sql += ' ORDER BY created_at DESC LIMIT 1';
    return queryOne(sql, values);
  },

  async updateDocumentVerification(id: string, data: any): Promise<void> {
    const allowed = ['photoVerified', 'signatureVerified', 'idProofVerified', 'marksheetVerified', 'categoryCertVerified',
      'pwdCertVerified', 'domicileCertVerified', 'incomeCertVerified', 'transferCertVerified', 'migrationCertVerified',
      'gapCertVerified', 'medicalCertVerified', 'overallStatus', 'discrepancyDetails',
      'verifiedBy', 'verifiedAt', 'verificationCenterId', 'verifierRemarks', 'adminRemarks'];
    const updates: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    for (const [key, value] of Object.entries(data)) {
      if (allowed.includes(key) && value !== undefined) {
        const column = key.replace(/([A-Z])/g, '_$1').toLowerCase();
        updates.push(`${column} = $${paramIndex}`);
        values.push(value);
        paramIndex++;
      }
    }
    if (updates.length === 0) return;

    updates.push(`updated_at = $${paramIndex}`);
    values.push(new Date().toISOString());
    values.push(id);

    await execute(`UPDATE document_verification SET ${updates.join(', ')} WHERE id = $${paramIndex + 1}`, values);
  },

  // BULK OPERATIONS
  async bulkCreateAdmissionForms(forms: any[]): Promise<any[]> {
    return withTransaction(async (client) => {
      const results = [];
      for (const form of forms) {
        const result = await this.createAdmissionForm(form);
        results.push(result);
      }
      return results;
    });
  },

  async bulkCreateAdmitCards(cards: any[]): Promise<any[]> {
    return withTransaction(async (client) => {
      const results = [];
      for (const card of cards) {
        const result = await this.createAdmitCard(card);
        results.push(result);
      }
      return results;
    });
  },

  // ANALYTICS
  async getAdmissionStats(examId: string): Promise<any> {
    return queryOne('SELECT * FROM admission_stats WHERE exam_id = $1', [examId]);
  },

  async getCenterAllocationStats(examId: string): Promise<any[]> {
    return query(`
      SELECT cas.*, ec.exam_id
      FROM center_allocation_stats cas
      JOIN exam_centers ec ON cas.center_id = ec.id
      WHERE ec.exam_id = $1
    `, [examId]);
  },

  async getCounselingSeatStats(counselingRoundId: string): Promise<any[]> {
    return query('SELECT * FROM counseling_seat_stats WHERE round_id = $1', [counselingRoundId]);
  },

  async refreshAnalytics(): Promise<void> {
    await execute('SELECT refresh_admission_analytics()');
  },

  // Safe wrapper: refresh analytics without failing if materialized views don't exist yet
  async refreshAnalyticsSafe(): Promise<void> {
    try {
      await execute('SELECT refresh_admission_analytics()');
    } catch {
      console.warn('[systemDB] refresh_admission_analytics() not available - skipping');
    }
  },

  // ========== ADMIT CARD (Student) ==========
  async getStudentAdmitCard(userId: string): Promise<any | null> {
    return queryOne(`
      SELECT ac.*, af.user_id
      FROM admit_cards ac
      JOIN admission_forms af ON af.id = ac.form_id
      WHERE af.user_id = $1 AND ac.generated_at IS NOT NULL
      ORDER BY ac.generated_at DESC LIMIT 1
    `, [userId]);
  },

  async markAdmitCardDownloaded(admitCardId: string, userId: string): Promise<any> {
    const now = new Date().toISOString();
    // Verify ownership
    const card = await queryOne(`
      SELECT ac.id FROM admit_cards ac
      JOIN admission_forms af ON af.id = ac.form_id
      WHERE ac.id = $1 AND af.user_id = $2
    `, [admitCardId, userId]);

    if (!card) {
      throw new Error('Admit card not found or access denied');
    }

    await execute(
      `UPDATE admit_cards SET is_downloaded = true, downloaded_at = $1, download_count = download_count + 1, updated_at = $1 WHERE id = $2`,
      [now, admitCardId]
    );

    return { success: true, downloadedAt: now };
  },

  // ========== PRE-EXAM CHECK ==========
  async validateExamToken(token: string): Promise<{ valid: boolean; data?: any; error?: string }> {
    try {
      // Token format: session_token from online_exam_sessions
      const session = await queryOne('SELECT * FROM online_exam_sessions WHERE session_token = $1 LIMIT 1', [token]);

      if (!session) {
        return { valid: false, error: 'Invalid exam token' };
      }

      // Check if session is already completed/terminated
      if (session.status === 'COMPLETED' || session.status === 'TERMINATED' || session.status === 'AUTO_SUBMITTED') {
        return { valid: false, error: 'Exam session has already been completed' };
      }

      // Get exam details from exam_shift
      const shiftInfo = await queryOne(`
        SELECT es.*, ec.name as center_name, ec.address as center_address, ec.code as center_code, c.title as exam_title, c.slug as exam_slug
        FROM exam_shifts es
        JOIN exam_centers ec ON ec.id = es.exam_center_id
        JOIN courses c ON c.id = ec.exam_id
        WHERE es.id = $1
      `, [session.exam_shift_id]);

      if (!shiftInfo) {
        return { valid: false, error: 'Exam center information not found' };
      }

      // Check if exam time is valid
      const now = new Date();
      const examDate = new Date(shiftInfo.exam_date);
      const examStart = new Date(`${shiftInfo.exam_date}T${shiftInfo.exam_start_time}`);
      const examEnd = new Date(`${shiftInfo.exam_date}T${shiftInfo.exam_end_time}`);

      // Get proctoring settings from system_settings
      const proctoringSettings = await query(`
        SELECT key, value FROM system_settings
        WHERE category = 'proctoring' OR category = 'exam_security'
      `);

      const settings: any = {};
      proctoringSettings.forEach(s => settings[s.key] = s.value);

      return {
        valid: true,
        data: {
          examId: session.exam_id || shiftInfo.exam_id,
          attemptId: session.id,
          token: session.session_token,
          examTitle: shiftInfo.exam_title || 'B.Tech Entrance Examination',
          examDate: shiftInfo.exam_date,
          shiftName: shiftInfo.shift_name,
          startTime: shiftInfo.exam_start_time,
          endTime: shiftInfo.exam_end_time,
          centerName: shiftInfo.center_name,
          duration: shiftInfo.duration_minutes || 180,
          requiresSEB: settings.seb_enforced || false,
          requiresCamera: settings.force_camera || true,
          requiresMic: settings.require_mic || false,
          proctoringLevel: settings.proctoring_level || 'HIGH',
          instructions: settings.exam_instructions || 'Follow all exam rules. Camera must remain on throughout the exam. 3 violations will auto-submit your exam.'
        }
      };
    } catch (err: any) {
      return { valid: false, error: err.message };
    }
  },

  async validateDeviceForExam(token: string, fingerprint: string): Promise<any> {
    const session = await queryOne('SELECT * FROM online_exam_sessions WHERE session_token = $1 LIMIT 1', [token]);
    if (!session) {
      return { valid: false, message: 'Invalid token' };
    }

    // Check if this device fingerprint matches the registered one
    const existingSession = await queryOne(
      'SELECT * FROM exam_sessions WHERE attempt_id = $1 AND fingerprint_hash = $2 LIMIT 1',
      [session.id, fingerprint]
    );

    if (existingSession) {
      // Update the exam session with device info
      await execute(
        `UPDATE online_exam_sessions SET browser_fingerprint = $1, device_id = $2, updated_at = NOW() WHERE id = $3`,
        [fingerprint, fingerprint.substring(0, 16), session.id]
      );
      return { valid: true, message: 'Device verified', isRegistered: true };
    }

    // Check if another device is already registered for this attempt
    const otherDevice = await queryOne(
      'SELECT * FROM exam_sessions WHERE attempt_id = $1 AND fingerprint_hash != $2 LIMIT 1',
      [session.id, fingerprint]
    );

    if (otherDevice) {
      // Check if re-entry is allowed
      const reEntryAllowed = await queryOne(
        "SELECT value FROM system_settings WHERE key = 'allow_re_entry'",
        []
      );

      if (reEntryAllowed?.value === false) {
        return {
          valid: false,
          message: 'This exam attempt is already registered to another device. Re-entry is not allowed.'
        };
      }
    }

    // Register this device
    const now = new Date().toISOString();
    const id = uuidv4();
    await execute(
      `INSERT INTO exam_sessions (id, attempt_id, user_id, exam_id, fingerprint_hash, user_agent, screen_resolution, timezone, language, ip_address, is_vpn, is_proxy, started_at, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'active')`,
      [
        id, session.id, session.user_id, session.exam_id, fingerprint,
        session.user_agent, session.screen_resolution, session.timezone,
        'en-IN', session.ip_address, false, false, now
      ]
    );

    return { valid: true, message: 'Device registered', isRegistered: false };
  },

  async checkVPNProxy(ip: string): Promise<any> {
    // In production, integrate with IP geolocation service (ipapi.co, ipinfo.io, maxmind, etc.)
    // For now, return mock response
    // TODO: Implement actual VPN/Proxy detection using IP geolocation API
    return {
      isVPN: false,
      isProxy: false,
      type: 'direct',
      country: 'IN',
      region: 'Bihar',
      city: 'Patna',
      checkedAt: new Date().toISOString()
    };
  },

  // ========== LIVE EXAM ==========
  async startExamSession(userId: string, token: string): Promise<any | null> {
    try {
      const session = await queryOne('SELECT * FROM online_exam_sessions WHERE session_token = $1 LIMIT 1', [token]);
      if (!session) return null;

      // Verify ownership
      if (session.user_id !== userId) {
        throw new Error('Unauthorized access to exam session');
      }

      // Check if already started
      if (session.status === 'IN_PROGRESS' || session.status === 'COMPLETED' || session.status === 'AUTO_SUBMITTED') {
        throw new Error('Exam session already started or completed');
      }

      // Get exam questions (decrypted if time window allows)
      const shiftInfo = await queryOne(`
        SELECT es.*, ec.name as center_name, ec.address as center_address, ec.code as center_code, c.title as exam_title, c.slug as exam_slug, c.duration_minutes
        FROM exam_shifts es
        JOIN exam_centers ec ON ec.id = es.exam_center_id
        JOIN courses c ON c.id = ec.exam_id
        WHERE es.id = $1
      `, [session.exam_shift_id]);

      if (!shiftInfo) {
        throw new Error('Exam shift not found');
      }

      // Get quiz/questions for this exam
      const quiz = await queryOne('SELECT * FROM quizzes WHERE course_id = $1 AND is_exam = true LIMIT 1', [shiftInfo.exam_id]);
      if (!quiz) {
        throw new Error('No exam quiz found for this course');
      }

      const questions = await query('SELECT * FROM questions WHERE quiz_id = $1 ORDER BY order_index', [quiz.id]);

      // Format questions - options are in questions.options JSONB column
      const formattedQuestions = questions.map((q: any, idx: number) => ({
        id: q.id,
        questionNumber: idx + 1,
        questionText: q.question_text,
        questionType: q.type || 'MCQ',
        options: (q.options || []).map((opt: any, optIdx: number) => ({
          id: opt.id || `opt-${optIdx}`,
          optionText: opt.text || opt.optionText,
          optionOrder: optIdx
        })),
        marks: q.marks || 1,
        negativeMarks: q.negative_marks || 0,
        sectionName: q.section_name || 'General'
      }));

      // Get sections
      const sections = await query('SELECT DISTINCT section_name, COUNT(*) as question_count, SUM(marks) as marks FROM questions WHERE quiz_id = $1 GROUP BY section_name ORDER BY MIN(order_index)', [quiz.id]);

      // Get proctoring settings
      const proctoringSettings = await query(`
        SELECT key, value FROM system_settings
        WHERE category = 'proctoring' OR category = 'exam_security'
      `);

      const settings: any = {};
      proctoringSettings.forEach(s => settings[s.key] = s.value);

      // Update session status
      const now = new Date().toISOString();
      const endTime = new Date(now);
      endTime.setMinutes(endTime.getMinutes() + (shiftInfo.duration_minutes || 180));

      await execute(
        `UPDATE online_exam_sessions
         SET status = 'IN_PROGRESS', exam_start_time = $1, scheduled_end_time = $2, time_remaining_seconds = $3, updated_at = $1
         WHERE id = $4`,
        [now, endTime.toISOString(), (shiftInfo.duration_minutes || 180) * 60, session.id]
      );

      // Log proctoring event
      await examSecurityDB.logProctorEvent({
        attemptId: session.id,
        userId,
        examId: shiftInfo.exam_id,
        eventType: 'exam_started',
        severity: 'info',
        message: 'Exam session started',
        timeElapsedSeconds: 0,
        metadata: { token, deviceFingerprint: session.browser_fingerprint }
      });

      return {
        id: session.id,
        examId: shiftInfo.exam_id,
        attemptId: session.id,
        token: session.session_token,
        examTitle: shiftInfo.exam_title,
        examDescription: shiftInfo.exam_slug,
        duration: shiftInfo.duration_minutes || 180,
        totalQuestions: formattedQuestions.length,
        totalMarks: formattedQuestions.reduce((sum: number, q: any) => sum + q.marks, 0),
        negativeMarking: settings.negative_marking || 0.25,
        passMarks: settings.pass_marks || 40,
        startTime: now,
        endTime: endTime.toISOString(),
        instructions: settings.exam_instructions || '',
        proctoring: {
          enabled: settings.proctoring_enabled !== false,
          forceCamera: settings.force_camera || true,
          faceDetection: settings.face_detection !== false,
          tabSwitchDetection: settings.tab_switch_detection !== false,
          devToolsDetection: settings.devtools_detection !== false,
          copyPastePrevention: settings.copy_paste_prevention !== false,
          maxViolations: settings.max_violations || 3,
          sebEnforced: settings.seb_enforced || false
        },
        questions: formattedQuestions,
        sections: sections.map((s: any) => ({
          id: s.section_name.toLowerCase().replace(/\s+/g, '-'),
          name: s.section_name,
          questionCount: parseInt(s.question_count),
          marks: parseInt(s.marks)
        })),
        studentInfo: {
          name: session.user_id, // Will be filled by frontend
          rollNumber: '',
          admitCardNumber: '',
          centerName: shiftInfo.center_name
        }
      };
    } catch (err: any) {
      throw new Error(err.message);
    }
  },

  async saveExamAnswers(attemptId: string, userId: string, data: any): Promise<any> {
    // Verify ownership
    const session = await queryOne('SELECT * FROM online_exam_sessions WHERE id = $1 AND user_id = $2 LIMIT 1', [attemptId, userId]);
    if (!session) {
      throw new Error('Exam session not found');
    }

    const { answers, markedForReview, currentQuestionIndex, timeRemaining, violations } = data;
    const now = new Date().toISOString();

    await execute(
      `UPDATE online_exam_sessions
       SET draft_answers = $1::jsonb, last_answer_sync_at = $2, answers_synced_count = answers_synced_count + 1,
           time_remaining_seconds = $3, violation_count = $4, updated_at = $2
       WHERE id = $5`,
      [JSON.stringify(answers), now, timeRemaining, violations, attemptId]
    );

    return { success: true, savedAt: now };
  },

  async submitExam(attemptId: string, userId: string, data: any): Promise<any> {
    const session = await queryOne('SELECT * FROM online_exam_sessions WHERE id = $1 AND user_id = $2 LIMIT 1', [attemptId, userId]);
    if (!session) {
      throw new Error('Exam session not found');
    }

    const { answers, timeTaken, violations, autoSubmitted } = data;
    const now = new Date().toISOString();
    const endTime = new Date(now);
    const startTime = new Date(session.exam_start_time || session.created_at);
    const actualTimeTaken = timeTaken || Math.floor((endTime.getTime() - startTime.getTime()) / 1000);

    // Calculate score
    const quiz = await queryOne('SELECT * FROM quizzes WHERE course_id = (SELECT exam_id FROM exam_shifts WHERE id = $1) AND is_exam = true LIMIT 1', [session.exam_shift_id]);
    if (!quiz) {
      throw new Error('Quiz not found');
    }

    const questions = await query('SELECT * FROM questions WHERE quiz_id = $1', [quiz.id]);

    let totalScore = 0;
    let totalMarks = 0;
    let correctAnswers = 0;
    let wrongAnswers = 0;
    let unanswered = 0;

    questions.forEach((q: any) => {
      totalMarks += q.marks || 1;
      const correctAnswer = q.correct_answer;
      const userAnswers = answers[q.id] || [];

      if (userAnswers.length === 0) {
        unanswered++;
      } else if (Array.isArray(correctAnswer) ? correctAnswer.some((ca: any) => userAnswers.includes(ca)) : userAnswers.includes(correctAnswer)) {
        correctAnswers++;
        totalScore += q.marks || 1;
      } else {
        wrongAnswers++;
        totalScore -= q.negative_marks || 0;
      }
    });

    const percentage = totalMarks > 0 ? (totalScore / totalMarks) * 100 : 0;

    // Create attempt record
    const attemptIdNew = uuidv4();
    await execute(
      `INSERT INTO quiz_attempts (id, quiz_id, user_id, score, total_marks, percentage, time_spent_seconds, answers, started_at, completed_at, status, is_exam, exam_session_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11, true, $12)`,
      [attemptIdNew, quiz.id, userId, totalScore, totalMarks, percentage, actualTimeTaken, JSON.stringify(answers), startTime.toISOString(), now, autoSubmitted ? 'AUTO_SUBMITTED' : 'COMPLETED', attemptId]
    );

    // Update session
    await execute(
      `UPDATE online_exam_sessions
       SET status = $1, exam_end_time = $2, time_remaining_seconds = 0, violation_count = $3,
           auto_submitted = $4, auto_submit_reason = $5, updated_at = $2
       WHERE id = $6`,
      [autoSubmitted ? 'AUTO_SUBMITTED' : 'COMPLETED', now, violations, autoSubmitted, autoSubmitted ? 'Max violations reached' : 'Manual submit', attemptId]
    );

    // End exam session in exam_sessions table
    await examSecurityDB.endExamSession(
      (await queryOne('SELECT id FROM exam_sessions WHERE attempt_id = $1 LIMIT 1', [attemptId]))?.id || '',
      autoSubmitted ? 'terminated' : 'completed',
      autoSubmitted ? 'Auto-submitted due to max violations' : 'Completed by student'
    );

    // Log proctoring event
    await examSecurityDB.logProctorEvent({
      attemptId,
      userId,
      examId: session.exam_id,
      eventType: autoSubmitted ? 'auto_submitted' : 'exam_completed',
      severity: autoSubmitted ? 'critical' : 'info',
      message: autoSubmitted ? 'Exam auto-submitted due to proctoring violations' : 'Exam submitted successfully',
      violationCountAtEvent: violations,
      timeElapsedSeconds: actualTimeTaken,
      metadata: { score: totalScore, percentage, correctAnswers, wrongAnswers, unanswered }
    });

    return {
      attemptId: attemptIdNew,
      score: totalScore,
      totalMarks,
      percentage: Math.round(percentage * 100) / 100,
      correctAnswers,
      wrongAnswers,
      unanswered,
      timeTaken: actualTimeTaken,
      autoSubmitted,
      submittedAt: now
    };
  },

  async saveProctoringEvents(attemptId: string, userId: string, events: any[]): Promise<void> {
    for (const event of events) {
      await examSecurityDB.logProctorEvent({
        attemptId,
        userId,
        examId: event.examId || '',
        eventType: event.type,
        severity: event.severity || 'info',
        message: event.message,
        violationCountAtEvent: event.violationCountAtEvent,
        timeElapsedSeconds: event.timeElapsedSeconds,
        metadata: event.metadata
      });
    }
  },

  async getExamResult(attemptId: string, userId: string): Promise<any | null> {
    const attempt = await queryOne(
      `SELECT qa.*, q.title as quiz_title, c.title as course_title
       FROM quiz_attempts qa
       JOIN quizzes q ON q.id = qa.quiz_id
       JOIN courses c ON c.id = q.course_id
       WHERE qa.exam_session_id = $1 AND qa.user_id = $2 LIMIT 1`,
      [attemptId, userId]
    );

    if (!attempt) return null;

    // Get detailed breakdown - questions have correct_answer in JSONB
    const answers = attempt.answers || {};
    const questions = await query('SELECT * FROM questions WHERE quiz_id = $1', [attempt.quiz_id]);

    const breakdown = questions.map((q: any) => {
      const correctAnswer = q.correct_answer;
      const userAnswers = answers[q.id] || [];
      const isCorrect = userAnswers.length > 0 && (Array.isArray(correctAnswer) ? correctAnswer.some((ca: any) => userAnswers.includes(ca)) : userAnswers.includes(correctAnswer));
      const isAnswered = userAnswers.length > 0;
      const earnedMarks = isCorrect ? (q.marks || 1) : (isAnswered ? -(q.negative_marks || 0) : 0);

      return {
        questionId: q.id,
        questionNumber: q.order_index,
        questionText: q.question_text,
        marks: q.marks || 1,
        negativeMarks: q.negative_marks || 0,
        userAnswer: userAnswers[0] || null,
        correctAnswer: correctAnswer,
        isCorrect,
        isAnswered,
        earnedMarks
      };
    });

    return {
      ...attempt,
      breakdown
    };
  }
};
// ============================================
// LIVE CLASS DATABASE LAYER
// ============================================

// LIVE CLASS METHODS (extend lmsDB)
const liveClassMethods = {
  async getLiveClassesByCourseId(courseId: string): Promise<any[]> {
    return query('SELECT * FROM live_classes WHERE course_id = $1 ORDER BY start_time ASC', [courseId]);
  },

  async getLiveClassesByCourseIds(courseIds: string[]): Promise<any[]> {
    if (!courseIds.length) return [];
    const placeholders = courseIds.map((_, i) => `$${i + 1}`).join(',');
    return query(`SELECT * FROM live_classes WHERE course_id IN (${placeholders}) ORDER BY start_time ASC`, courseIds);
  },

  async getLiveClassById(id: string): Promise<any | null> {
    return queryOne('SELECT * FROM live_classes WHERE id = $1 LIMIT 1', [id]);
  },

  async createLiveClass(data: any): Promise<any> {
    const now = new Date().toISOString();
    const liveClass = { id: data.id || uuidv4(), ...data, createdAt: now, updatedAt: now };

    await execute(
      `INSERT INTO live_classes (
        id, course_id, title, description, start_time, end_time, instructor_id,
        meeting_type, meeting_url, meeting_id, meeting_password, max_participants,
        is_recordable, is_recorded, recording_url, enable_chat, enable_qna,
        enable_polling, breakout_rooms, waiting_room, allow_download,
        notifications, tags, is_published, access_level, allowed_user_ids,
        created_by, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30)`,
      [
        liveClass.id, liveClass.courseId, liveClass.title, liveClass.description || '',
        liveClass.startTime, liveClass.endTime, liveClass.instructorId || null,
        liveClass.meetingType, liveClass.meetingUrl || null, liveClass.meetingId || null,
        liveClass.meetingPassword || null, liveClass.maxParticipants || 500,
        liveClass.isRecordable !== false, liveClass.isRecorded || false, liveClass.recordingUrl || null,
        liveClass.enableChat !== false, liveClass.enableQna !== false, liveClass.enablePolling || false,
        liveClass.breakoutRooms !== false, liveClass.waitingRoom !== false, liveClass.allowDownload || false,
        liveClass.notifications ? JSON.stringify(liveClass.notifications) : '{}',
        liveClass.tags ? JSON.stringify(liveClass.tags) : null,
        liveClass.isPublished !== false, liveClass.accessLevel || 'enrolled',
        liveClass.allowedUserIds ? JSON.stringify(liveClass.allowedUserIds) : null,
        liveClass.createdById || null, now, now
      ]
    );
    return liveClass;
  },

  async updateLiveClass(id: string, data: any): Promise<any | null> {
    const allowed = [
      'title', 'description', 'startTime', 'endTime', 'instructorId',
      'meetingType', 'meetingUrl', 'meetingId', 'meetingPassword', 'maxParticipants',
      'isRecordable', 'isRecorded', 'recordingUrl', 'enableChat', 'enableQna',
      'enablePolling', 'breakoutRooms', 'waitingRoom', 'allowDownload',
      'notifications', 'tags', 'isPublished', 'accessLevel', 'allowedUserIds'
    ];
    const updates: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    for (const [key, value] of Object.entries(data)) {
      if (allowed.includes(key) && value !== undefined) {
        const column = key.replace(/([A-Z])/g, '_$1').toLowerCase();
        if (column === 'startTime') updates.push(`start_time = $${paramIndex}`);
        else if (column === 'endTime') updates.push(`end_time = $${paramIndex}`);
        else if (column === 'isRecordable' || column === 'isRecorded' || column === 'enableChat' || column === 'enableQna' || column === 'enablePolling' || column === 'breakoutRooms' || column === 'waitingRoom' || column === 'allowDownload' || column === 'isPublished') updates.push(`${column} = $${paramIndex}`);
        else updates.push(`${column} = $${paramIndex}`);
        values.push(value);
        paramIndex++;
      }
    }

    if (updates.length === 0) return null;

    updates.push(`updated_at = $${paramIndex}`);
    values.push(new Date().toISOString());
    values.push(id);

    await execute(`UPDATE live_classes SET ${updates.join(', ')} WHERE id = $${paramIndex + 1}`, values);
    return queryOne('SELECT * FROM live_classes WHERE id = $1', [id]);
  },

  async deleteLiveClass(id: string): Promise<boolean> {
    const result = await execute('DELETE FROM live_classes WHERE id = $1', [id]);
    return result.rowCount > 0;
  },

  async getLiveClassRegistrations(liveClassId: string): Promise<any[]> {
    return query('SELECT * FROM live_class_registrations WHERE live_class_id = $1 AND status = \'REGISTERED\' ORDER BY registered_at DESC', [liveClassId]);
  },

  async getLiveClassRegistrationsByUser(userId: string): Promise<any[]> {
    return query(`
      SELECT lr.*, lc.title as live_class_title, lc.course_id, c.title as course_title
      FROM live_class_registrations lr
      JOIN live_classes lc ON lc.id = lr.live_class_id
      JOIN courses c ON c.id = lc.course_id
      WHERE lr.user_id = $1 AND lr.status = \'REGISTERED\'
      ORDER BY lr.registered_at DESC
    `, [userId]);
  },

  async getLiveClassRegistration(userId: string, liveClassId: string): Promise<any | null> {
    return queryOne('SELECT * FROM live_class_registrations WHERE user_id = $1 AND live_class_id = $2 LIMIT 1', [userId, liveClassId]);
  },

  async createLiveClassRegistration(userId: string, liveClassId: string): Promise<any> {
    const now = new Date().toISOString();
    const id = uuidv4();
    const registration = { id, userId, liveClassId, registeredAt: now, status: 'REGISTERED' };

    await execute(
      'INSERT INTO live_class_registrations (id, user_id, live_class_id, status, registered_at, created_at) VALUES ($1,$2,$3,$4,$5,$6)',
      [id, userId, liveClassId, 'REGISTERED', now, now]
    );
    return registration;
  },

  async unregisterFromLiveClass(userId: string, liveClassId: string): Promise<boolean> {
    const result = await execute(
      'UPDATE live_class_registrations SET status = $1, unregistered_at = $2, updated_at = $2 WHERE user_id = $3 AND live_class_id = $4 AND status = \'REGISTERED\'',
      ['UNREGISTERED', new Date().toISOString(), userId, liveClassId]
    );
    return result.rowCount > 0;
  },

  async getLiveClassAttendees(liveClassId: string, status = 'REGISTERED', limit = 100, offset = 0): Promise<any[]> {
    return query(
      `SELECT lr.*, u.full_name, u.email, u.mobile, c.title as course_title
       FROM live_class_registrations lr
       JOIN users u ON u.id = lr.user_id
       JOIN courses c ON c.id = (SELECT course_id FROM live_classes WHERE id = $1)
       WHERE lr.live_class_id = $1 AND lr.status = $2
       ORDER BY lr.registered_at DESC
       LIMIT $3 OFFSET $4`,
      [liveClassId, status, limit, offset]
    );
  },

  async createLiveClassSession(data: any): Promise<any> {
    const now = new Date().toISOString();
    const session = { id: data.id || uuidv4(), ...data, joinedAt: data.joinedAt || now, leftAt: null };

    await execute(
      'INSERT INTO live_class_sessions (id, live_class_id, user_id, joined_at, left_at, status, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [session.id, session.liveClassId, session.userId, session.joinedAt, null, 'ACTIVE', now]
    );
    return session;
  },

  async leaveLiveClassSession(liveClassId: string, userId: string): Promise<boolean> {
    const now = new Date().toISOString();
    const result = await execute(
      'UPDATE live_class_sessions SET left_at = $1, status = $2, updated_at = $3 WHERE live_class_id = $4 AND user_id = $5 AND status = \'ACTIVE\'',
      [now, 'LEFT', now, liveClassId, userId]
    );
    return result.rowCount > 0;
  },

  async getCurrentLiveClassSession(liveClassId: string, userId: string): Promise<any | null> {
    return queryOne(
      'SELECT * FROM live_class_sessions WHERE live_class_id = $1 AND user_id = $2 AND status = \'ACTIVE\'',
      [liveClassId, userId]
    );
  }
};

// Merge live class methods into lmsDB
Object.assign(lmsDB, liveClassMethods);

// Export pool for direct queries if needed
export { pool, query, queryOne, execute, withTransaction, paginate };