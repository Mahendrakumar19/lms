import { Response, NextFunction } from 'express';
import { AuthRequest } from '../middleware/auth';
import { authDB, lmsDB } from '../dbPostgres';
import { queryOne } from '../config/database';

export const DEFAULT_ORG = 'default-org';

// The only source of the caller's organization: the authenticated context, never the request body or query.
// Anonymous callers reach only public routes, and the public site belongs to default-org.
export const orgOf = (req: AuthRequest): string => req.user?.organizationId || DEFAULT_ORG;

export const isStaff = (req: AuthRequest): boolean => req.user?.role === 'admin' || req.user?.role === 'faculty';

export const belongsToOrg = (record: any, organizationId: string): boolean =>
  (record?.organizationId ?? record?.organization_id ?? DEFAULT_ORG) === organizationId;

export interface TenantFailure {
  status: number;
  body: { success: false; error: string; code: string };
}

const fail = (status: number, error: string, code: string): TenantFailure =>
  ({ status, body: { success: false, error, code } });

export const crossOrg = (): TenantFailure => fail(403, 'Cross-organization access denied', 'TENANT_MISMATCH');

export async function loadCourseInOrg(
  courseId: string,
  organizationId: string
): Promise<{ course?: any; failure?: TenantFailure }> {
  const course = typeof courseId === 'string' ? await lmsDB.getCourseById(courseId) : null;
  if (!course) return { failure: fail(404, 'Course not found.', 'LMS_002') };
  if (!belongsToOrg(course, organizationId)) return { failure: crossOrg() };
  return { course };
}

export async function loadUserInOrg(
  userId: string,
  organizationId: string
): Promise<{ user?: any; failure?: TenantFailure }> {
  const user = typeof userId === 'string' ? await authDB.getUserById(userId) : null;
  if (!user) return { failure: fail(404, 'User not found', 'USER_NOT_FOUND') };
  if (!belongsToOrg(user, organizationId)) return { failure: crossOrg() };
  return { user };
}

// For changing an account: same organization, and a platform super-admin can only be changed by another one.
export async function loadManagedUser(
  req: AuthRequest,
  userId: string
): Promise<{ user?: any; failure?: TenantFailure }> {
  const result = await loadUserInOrg(userId, orgOf(req));
  if (result.user?.role === 'super_admin' && !req.user?.isSuperAdmin) {
    return { failure: fail(403, 'Platform administrator access required', 'AUTH_SUPER_ADMIN_REQUIRED') };
  }
  return result;
}

// ============================================
// OWNERSHIP OF NESTED RECORDS
// ============================================

export interface Owner {
  organizationId: string;
  courseId: string | null;
  instructorId: string | null;
  userId: string | null;
}

const viaCourse = (from: string, where = 'x.id = $1') => `
  SELECT COALESCE(c.organization_id, 'default-org') AS "organizationId",
         c.id AS "courseId", c.instructor_id AS "instructorId", NULL AS "userId"
  FROM ${from} WHERE ${where} LIMIT 1`;

const viaUser = (from: string, where: string) => `
  SELECT COALESCE(u.organization_id, 'default-org') AS "organizationId",
         NULL AS "courseId", NULL AS "instructorId", u.id AS "userId"
  FROM ${from} WHERE ${where} LIMIT 1`;

const viaForm = (table: string) => viaCourse(
  `${table} x JOIN admission_forms f ON f.id = x.form_id JOIN courses c ON c.id = f.exam_id`);

const COURSE_SQL = `
  SELECT COALESCE(c.organization_id, 'default-org') AS "organizationId",
         c.id AS "courseId", c.instructor_id AS "instructorId", NULL AS "userId"
  FROM courses c WHERE c.id::text = $1 OR c.slug = $1 ORDER BY (c.id::text = $1) DESC LIMIT 1`;

const QUIZ_SQL = viaCourse('quizzes x JOIN courses c ON c.id = x.course_id');

// Most records have no organization_id of their own: they belong to the organization of the course
// (or user) they hang from, so ownership is always resolved by joining up to that parent.
const OWNER_SQL = {
  course: [COURSE_SQL],
  section: [viaCourse('sections x JOIN courses c ON c.id = x.course_id')],
  lesson: [viaCourse('lessons x JOIN courses c ON c.id = x.course_id')],
  quiz: [QUIZ_SQL],
  question: [viaCourse('questions x JOIN quizzes q ON q.id = x.quiz_id JOIN courses c ON c.id = q.course_id')],
  assignment: [viaCourse('assignments x JOIN courses c ON c.id = x.course_id')],
  submission: [viaCourse('assignment_submissions x JOIN assignments a ON a.id = x.assignment_id JOIN courses c ON c.id = a.course_id')],
  liveClass: [viaCourse('live_classes x JOIN courses c ON c.id = x.course_id')],
  // Proctoring tables store either a course id or a quiz id as exam_id.
  exam: [COURSE_SQL, QUIZ_SQL],
  attempt: [
    viaUser('quiz_attempts x JOIN users u ON u.id = x.user_id', 'x.id = $1'),
    viaUser('exam_sessions x JOIN users u ON u.id = x.user_id', 'x.attempt_id = $1'),
    viaUser('proctor_audit_logs x JOIN users u ON u.id = x.user_id', 'x.attempt_id = $1'),
  ],
  user: [viaUser('users u', 'u.id = $1')],
  questionPaper: [viaCourse('exam_question_papers x JOIN courses c ON c.id = x.exam_id')],
  sebConfig: [viaCourse('seb_configs x JOIN courses c ON c.id = x.exam_id')],
  center: [viaCourse('exam_centers x JOIN courses c ON c.id = x.exam_id')],
  shift: [viaCourse('exam_shifts x JOIN courses c ON c.id = x.exam_id')],
  form: [viaCourse('admission_forms x JOIN courses c ON c.id = x.exam_id')],
  admitCard: [viaForm('admit_cards')],
  admitCardNumber: [viaCourse(
    'admit_cards x JOIN admission_forms f ON f.id = x.form_id JOIN courses c ON c.id = f.exam_id',
    'x.admit_card_number = $1')],
  onlineSession: [viaForm('online_exam_sessions')],
  document: [viaForm('document_verification')],
  round: [viaCourse('counseling_rounds x JOIN courses c ON c.id = x.exam_id')],
  invigilatorAssignment: [viaUser('invigilator_assignments x JOIN users u ON u.id = x.user_id', 'x.id = $1')],
};

export type Resource = keyof typeof OWNER_SQL;

export async function ownerOf(resource: Resource, id: unknown): Promise<Owner | null> {
  if (typeof id !== 'string' || !id) return null;
  for (const sql of OWNER_SQL[resource]) {
    try {
      const owner = await queryOne<Owner>(sql, [id]);
      if (owner) return owner;
    } catch (err: any) {
      // 22P02: not a valid id for this column. 42P01: the feature's table does not exist here.
      if (err?.code === '42P01') console.warn(`[Tenant] ${resource} lookup skipped: ${err.message}`);
      else if (err?.code !== '22P02') throw err;
    }
  }
  return null;
}

const LABELS: Partial<Record<Resource, string>> = {
  course: 'Course', exam: 'Exam', liveClass: 'Live class', questionPaper: 'Question paper', sebConfig: 'SEB config',
  center: 'Exam center', shift: 'Exam shift', form: 'Admission form', admitCard: 'Admit card',
  admitCardNumber: 'Admit card', onlineSession: 'Session', round: 'Counseling round',
  invigilatorAssignment: 'Invigilator assignment',
};

const labelOf = (resource: Resource) => LABELS[resource] || resource[0].toUpperCase() + resource.slice(1);

export async function checkOwner(
  resource: Resource,
  id: unknown,
  organizationId: string
): Promise<{ owner?: Owner; failure?: TenantFailure }> {
  const owner = await ownerOf(resource, id);
  if (!owner) return { failure: fail(404, `${labelOf(resource)} not found`, 'NOT_FOUND') };
  if (owner.organizationId !== organizationId) return { failure: crossOrg() };
  return { owner };
}

export async function resolveCourseExamSchedule(courseKey: string, scheduleId: string, organizationId: string) {
  const row = await queryOne(`SELECT owner."courseId" AS "resolvedCourseId", owner."organizationId" AS "resolvedOrganizationId", s.*
    FROM (${COURSE_SQL}) owner LEFT JOIN exam_schedules s ON s.course_id = owner."courseId" AND s.id = $2`,
  [courseKey, scheduleId]);
  if (!row) return { failure: fail(404, 'Course not found', 'NOT_FOUND') };
  const { resolvedCourseId, resolvedOrganizationId, ...schedule } = row;
  if (resolvedOrganizationId !== organizationId) return { failure: crossOrg() };
  return { courseId: resolvedCourseId as string, schedule: schedule.id ? schedule : null };
}

type Source = `params.${string}` | `body.${string}` | `query.${string}`;

const read = (req: AuthRequest, source: Source): unknown => {
  const [where, key] = source.split('.') as ['params' | 'body' | 'query', string];
  const value = (req[where] as any)?.[key];
  return Array.isArray(value) && where === 'params' ? value[0] : value;
};

/**
 * Middleware: the record named by the request must belong to the caller's organization.
 * Use after authenticate/optionalAuth. The owner is left in res.locals.owner for later steps.
 *  - optional: skip the check when the request does not name a record
 */
export function inOrg(resource: Resource, source: Source, options: { optional?: boolean } = {}) {
  return async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const id = read(req, source);
      if (id === undefined || id === null || id === '') {
        if (options.optional) {
          next();
          return;
        }
        res.status(400).json({ success: false, error: `${source.split('.')[1]} is required` });
        return;
      }
      const { owner, failure } = await checkOwner(resource, id, orgOf(req));
      if (failure) {
        res.status(failure.status).json(failure.body);
        return;
      }
      res.locals.owner = owner;
      next();
    } catch (err: any) {
      console.error(`[Tenant] Ownership check failed for ${resource}:`, err);
      res.status(500).json({ success: false, error: 'Could not verify access' });
    }
  };
}

// After inOrg: only an organization admin or the course's own instructor may change course content.
export function canManageCourse(req: AuthRequest, res: Response, next: NextFunction): void {
  const owner: Owner | undefined = res.locals.owner;
  if (req.user?.role === 'admin' || (owner?.instructorId && owner.instructorId === req.user?.userId)) {
    next();
    return;
  }
  res.status(403).json({ success: false, error: 'Not authorized to modify this course' });
}

// After inOrg: staff of the organization, or a student enrolled in the course.
export async function enrolledOrStaff(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const owner: Owner | undefined = res.locals.owner;
    if (isStaff(req) || (owner?.courseId && await lmsDB.isEnrolled(req.user!.userId, owner.courseId))) {
      next();
      return;
    }
    res.status(403).json({ success: false, error: 'Not enrolled in this course', code: 'NOT_ENROLLED' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
}

// ============================================
// PLAN QUOTAS & SUBSCRIPTION STATUS ENFORCEMENT
// ============================================

export async function checkOrgActive(organizationId: string): Promise<TenantFailure | null> {
  if (!organizationId || organizationId === DEFAULT_ORG) return null;
  const org = await queryOne<{
    isActive: boolean;
    subscriptionStatus: string | null;
    subscriptionEndsAt: string | null;
  }>(
    `SELECT is_active AS "isActive",
            COALESCE(subscription_status, 'active') AS "subscriptionStatus",
            subscription_ends_at AS "subscriptionEndsAt"
     FROM organizations
     WHERE id = $1
     LIMIT 1`,
    [organizationId]
  );
  if (!org) {
    return fail(403, 'Organization not found.', 'TENANT_INACTIVE');
  }
  if (!org.isActive) {
    return fail(403, 'Your organization is awaiting approval or has been suspended.', 'TENANT_INACTIVE');
  }
  const status = String(org.subscriptionStatus || 'active').toLowerCase();
  if (status === 'suspended') {
    return fail(403, 'Your organization subscription is suspended. Please contact platform support.', 'TENANT_SUSPENDED');
  }
  if (status === 'expired') {
    return fail(403, 'Your organization subscription has expired. Please renew your plan to continue.', 'TENANT_EXPIRED');
  }
  if (org.subscriptionEndsAt && new Date(org.subscriptionEndsAt).getTime() < Date.now()) {
    return fail(403, 'Your organization subscription period has ended. Please renew your plan to continue.', 'TENANT_EXPIRED');
  }
  return null;
}

export async function checkOrgQuota(
  organizationId: string,
  resource: 'students' | 'courses'
): Promise<TenantFailure | null> {
  if (!organizationId || organizationId === DEFAULT_ORG) return null;
  const org = await queryOne<{ maxStudents: number; maxCourses: number; subscriptionPlan: string }>(
    `SELECT COALESCE(max_students, 100)::int AS "maxStudents",
            COALESCE(max_courses, 10)::int AS "maxCourses",
            COALESCE(subscription_plan, 'free') AS "subscriptionPlan"
     FROM organizations
     WHERE id = $1
     LIMIT 1`,
    [organizationId]
  );
  if (!org) return fail(403, 'Organization not found.', 'TENANT_INACTIVE');

  if (resource === 'students') {
    const countRow = await queryOne<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM users WHERE organization_id = $1 AND role = 'student'`,
      [organizationId]
    );
    const current = Number(countRow?.cnt || 0);
    if (org.maxStudents > 0 && current >= org.maxStudents) {
      return fail(
        403,
        `Student limit reached (${current}/${org.maxStudents}) on the ${org.subscriptionPlan} plan. Please upgrade to add more students.`,
        'QUOTA_STUDENTS_EXCEEDED'
      );
    }
  } else {
    const countRow = await queryOne<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM courses WHERE organization_id = $1`,
      [organizationId]
    );
    const current = Number(countRow?.cnt || 0);
    if (org.maxCourses > 0 && current >= org.maxCourses) {
      return fail(
        403,
        `Course limit reached (${current}/${org.maxCourses}) on the ${org.subscriptionPlan} plan. Please upgrade to create more courses.`,
        'QUOTA_COURSES_EXCEEDED'
      );
    }
  }
  return null;
}
