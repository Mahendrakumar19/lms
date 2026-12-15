import { AuthRequest } from '../middleware/auth';
import { authDB, lmsDB } from '../dbPostgres';

export const DEFAULT_ORG = 'default-org';

// The only source of the caller's organization: the authenticated context, never the request body or query.
export const orgOf = (req: AuthRequest): string => req.user?.organizationId || DEFAULT_ORG;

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
