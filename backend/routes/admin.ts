import { Router, Request, Response, NextFunction } from 'express';
import { ensureOrgBrandingColumns } from '../services/organizationBranding';
import { getEmailUsageStats } from '../services/email';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import bcrypt from 'bcryptjs';
import { authenticate, AuthRequest } from '../middleware/auth';
import { requireAdmin, requireSuperAdmin } from '../middleware/role';
import { systemDB, examSecurityDB, lmsDB, authDB } from '../dbPostgres';
import { orgOf, loadCourseInOrg, loadUserInOrg, loadManagedUser, ownerOf, inOrg, checkOrgActive, checkOrgQuota } from '../services/tenant';
import { withTransaction, queryOne, query, execute } from '../config/database';
import { controlEnabled, systemControls } from '../middleware/systemControls';
import { draftCmsKey, normalizeWebsiteCms, publishedCmsKey, websiteCmsSchema } from '../services/websiteCms';

const router = Router();

// Normalize Express 5 params (string | string[]) to string
const param = (v: string | string[]): string => (Array.isArray(v) ? v[0] : v);

// PUBLIC: non-sensitive settings for student/admin frontends (must be before the auth gate)
// GET /api/admin/settings/public
router.get('/settings/public', async (_req: Request, res: Response) => {
  try {
    const settings = await systemDB.getAllSettings();
    const publicFlags: Record<string, any> = {};
    for (const s of settings) {
      if (s.is_sensitive || s.key === draftCmsKey) continue;
      publicFlags[s.key] = s.value;
    }
    res.json({ success: true, data: publicFlags });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUBLIC: Website CMS content (Home, About, Blog, Branding)
// GET /api/admin/website/public
router.get('/website/public', async (_req: Request, res: Response) => {
  try {
    const setting = await systemDB.getSetting(publishedCmsKey);
    res.json({ success: true, data: normalizeWebsiteCms(setting?.value) });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUBLIC: Isolated tenant portal data by slug (branding + published courses ONLY for that org)
// GET /api/admin/organizations/public/:slug
router.get('/organizations/public/:slug', async (req: Request, res: Response) => {
  try {
    await ensureOrgBrandingColumns();
    const slug = param(req.params.slug).trim().toLowerCase();
    const org = await queryOne<any>(
      `SELECT id, name, slug, logo_url AS "logoUrl",
              COALESCE(primary_color, '#2563EB') AS "primaryColor",
              COALESCE(theme_preset, 'midnight') AS "themePreset",
              support_email AS "supportEmail",
              COALESCE(portal_cms, '{}'::jsonb) AS "portalCms"
       FROM organizations
       WHERE LOWER(slug) = $1 AND is_active = true`,
      [slug]
    );
    if (!org) {
      res.status(404).json({ success: false, error: 'Organization not found or suspended.' });
      return;
    }
    const courses = await query(
      `SELECT id, title, slug, description, type, duration, price, thumbnail_url AS "thumbnailUrl"
       FROM courses
       WHERE organization_id = $1 AND is_published = true
       ORDER BY created_at DESC`,
      [org.id]
    );
    res.json({ success: true, data: { organization: org, courses } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Simple per-IP rate limiter for public error ingestion (max 30 req / min)
const errorReportHits = new Map<string, { count: number; resetAt: number }>();
function limitErrorReports(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const entry = errorReportHits.get(key);
  if (!entry || now > entry.resetAt) {
    errorReportHits.set(key, { count: 1, resetAt: now + 60_000 });
    next();
    return;
  }
  if (entry.count >= 30) {
    res.status(429).json({ success: false, error: 'Too many error reports, try again later' });
    return;
  }
  entry.count += 1;
  next();
}

// PUBLIC: error reporting endpoint (frontend/proctor clients report errors without a token)
// POST /api/admin/errors
router.post('/errors', limitErrorReports, async (req: Request, res: Response) => {
  try {
    const schema = z.object({
      level: z.enum(['debug', 'info', 'warn', 'error', 'fatal']).optional(),
      source: z.enum(['backend', 'frontend', 'admin', 'proctor']),
      context: z.string().max(255).optional(),
      message: z.string().min(1).max(2000),
      stack: z.string().max(8000).optional(),
      metadata: z.any().optional(),
      userId: z.string().uuid().optional()
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'Invalid error report', details: parsed.error.flatten() });
      return;
    }

    const result = await systemDB.logError(parsed.data);
    res.status(201).json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// All admin routes below require authentication + admin role
router.use(authenticate, requireAdmin);

const organizationName = z.string().trim().min(2).max(160);
const organizationSetup = z.object({
  name: organizationName,
  slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(120),
  adminName: z.string().trim().min(2).max(100),
  adminEmail: z.string().trim().email().max(150).transform(email => email.toLowerCase()),
  adminPassword: z.string().min(12).refine(password => Buffer.byteLength(password, 'utf8') <= 72),
});

router.post('/organizations', requireSuperAdmin, async (req: AuthRequest, res: Response, next: NextFunction) => {
  const input = organizationSetup.safeParse(req.body);
  if (!input.success) {
    res.status(400).json({ success: false, error: 'Invalid organization or initial administrator details.' });
    return;
  }
  const { name, slug, adminName, adminEmail, adminPassword } = input.data;
  const id = uuidv4();
  const adminId = uuidv4();
  try {
    const passwordHash = await bcrypt.hash(adminPassword, 12);
    await withTransaction(async client => {
      await client.query('INSERT INTO organizations (id, name, slug) VALUES ($1, $2, $3)', [id, name, slug]);
      await client.query(
        `INSERT INTO users (id, full_name, email, password_hash, role, organization_id, updated_at)
         VALUES ($1, $2, $3, $4, 'admin', $5, NOW())`,
        [adminId, adminName, adminEmail, passwordHash, id]
      );
    });
    res.status(201).json({ success: true, data: { id, name, slug, adminId } });
  } catch (error: any) {
    if (error.code === '23505') {
      res.status(409).json({ success: false, error: 'Organization slug or email already exists.' });
      return;
    }
    next(error);
  }
});


// GET /api/admin/organizations - Super-admin: list all tenant organizations with usage counts
router.get('/organizations', requireSuperAdmin, async (_req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    await ensureOrgBrandingColumns();
    const rows = await query(
      `SELECT o.id, o.name, o.slug, o.is_active AS "isActive", o.onboarding_pending AS "pendingApproval",
              o.logo_url AS "logoUrl", o.primary_color AS "primaryColor", o.support_email AS "supportEmail",
              COALESCE(o.subscription_plan, 'free') AS "subscriptionPlan",
              COALESCE(o.subscription_status, 'active') AS "subscriptionStatus",
              o.subscription_started_at AS "subscriptionStartedAt",
              o.subscription_ends_at AS "subscriptionEndsAt",
              COALESCE(o.max_students, 100) AS "maxStudents",
              COALESCE(o.max_courses, 10) AS "maxCourses",
              COALESCE(o.allowed_features, '["courses","exams","certificates","portal","uploads"]'::jsonb) AS "allowedFeatures",
              o.created_at AS "createdAt",
              (SELECT COUNT(*)::int FROM users u WHERE u.organization_id = o.id) AS "userCount",
              (SELECT COUNT(*)::int FROM courses c WHERE c.organization_id = o.id) AS "courseCount",
              (SELECT COUNT(*)::int FROM enrollments e WHERE e.organization_id = o.id) AS "enrollmentCount"
       FROM organizations o
       ORDER BY o.created_at DESC`
    );
    res.json({ success: true, data: rows });
  } catch (error) { next(error); }
});

// PATCH /api/admin/organizations/:id/status - Super-admin: activate/suspend a tenant organization
router.patch('/organizations/:id/status', requireSuperAdmin, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const isActive = req.body?.isActive;
    if (typeof isActive !== 'boolean') {
      res.status(400).json({ success: false, error: 'isActive boolean is required.' });
      return;
    }
    if (id === 'default-org' && !isActive) {
      res.status(400).json({ success: false, error: 'default-org cannot be suspended.' });
      return;
    }
    await ensureOrgBrandingColumns();
    const updated = await queryOne(
      `UPDATE organizations SET is_active = $1,
       onboarding_pending = onboarding_pending AND NOT $1
       WHERE id = $2 RETURNING id, name, slug, is_active AS "isActive", onboarding_pending AS "pendingApproval"`,
      [isActive, id]
    );
    if (!updated) {
      res.status(404).json({ success: false, error: 'Organization not found.' });
      return;
    }
    res.json({ success: true, data: updated });
  } catch (error) { next(error); }
});

// PATCH /api/admin/organizations/:id/subscription - Super-admin: update org plan, dates, limits & features
const subscriptionUpdateSchema = z.object({
  subscriptionPlan: z.enum(['free', 'starter', 'pro', 'enterprise']),
  subscriptionStatus: z.enum(['active', 'trial', 'expired', 'suspended']),
  subscriptionStartedAt: z.string().optional().nullable(),
  subscriptionEndsAt: z.string().optional().nullable(),
  maxStudents: z.number().int().min(1).max(1000000),
  maxCourses: z.number().int().min(1).max(100000),
  allowedFeatures: z.array(z.string()).max(20),
});

router.patch('/organizations/:id/subscription', requireSuperAdmin, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    await ensureOrgBrandingColumns();
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const parsed = subscriptionUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: parsed.error.issues[0].message });
      return;
    }
    const d = parsed.data;
    const updated = await queryOne(
      `UPDATE organizations
       SET subscription_plan = $1,
           subscription_status = $2,
           subscription_started_at = COALESCE($3::timestamp, subscription_started_at),
           subscription_ends_at = $4::timestamp,
           max_students = $5,
           max_courses = $6,
           allowed_features = $7::jsonb
       WHERE id = $8
       RETURNING id, name, slug,
                 subscription_plan AS "subscriptionPlan",
                 subscription_status AS "subscriptionStatus",
                 subscription_started_at AS "subscriptionStartedAt",
                 subscription_ends_at AS "subscriptionEndsAt",
                 max_students AS "maxStudents",
                 max_courses AS "maxCourses",
                 allowed_features AS "allowedFeatures"`,
      [
        d.subscriptionPlan,
        d.subscriptionStatus,
        d.subscriptionStartedAt || null,
        d.subscriptionEndsAt || null,
        d.maxStudents,
        d.maxCourses,
        JSON.stringify(d.allowedFeatures),
        id,
      ]
    );
    if (!updated) {
      res.status(404).json({ success: false, error: 'Organization not found.' });
      return;
    }
    res.json({ success: true, data: updated });
  } catch (error) { next(error); }
});

router.get('/organization', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    await ensureOrgBrandingColumns();
    const orgId = orgOf(req);
    let organization = await queryOne<any>(
      `SELECT id, name, slug, is_active AS "isActive",
              logo_url AS "logoUrl",
              COALESCE(primary_color, '#2563EB') AS "primaryColor",
              COALESCE(theme_preset, 'midnight') AS "themePreset",
              support_email AS "supportEmail",
              join_code AS "joinCode",
              COALESCE(subscription_plan, 'free') AS "subscriptionPlan",
              COALESCE(subscription_status, 'active') AS "subscriptionStatus",
              COALESCE(subscription_started_at, created_at) AS "subscriptionStartedAt",
              subscription_ends_at AS "subscriptionEndsAt",
              COALESCE(max_students, 100) AS "maxStudents",
              COALESCE(max_courses, 10) AS "maxCourses",
              COALESCE(allowed_features, '["courses","exams","certificates","portal","uploads"]'::jsonb) AS "allowedFeatures",
              COALESCE(portal_cms, '{}'::jsonb) AS "portalCms",
              (SELECT COUNT(*)::int FROM users u WHERE u.organization_id = organizations.id AND LOWER(u.role) = 'student') AS "studentCount",
              (SELECT COUNT(*)::int FROM courses c WHERE c.organization_id = organizations.id) AS "courseCount"
       FROM organizations WHERE id = $1 AND is_active`,
      [orgId]
    );
    if (!organization) {
      res.status(404).json({ success: false, error: 'Organization not found.' });
      return;
    }
    if (!organization.joinCode) {
      const prefix = String(organization.slug || 'ORG').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase() || 'ORG';
      const generated = `${prefix}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      await execute('UPDATE organizations SET join_code = $1 WHERE id = $2', [generated, orgId]);
      organization = { ...organization, joinCode: generated };
    }
    res.json({ success: true, data: organization });
  } catch (error) { next(error); }
});

// POST /api/admin/organization/rotate-join-code - Generate a new invite join code for this org
router.post('/organization/rotate-join-code', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    await ensureOrgBrandingColumns();
    const orgId = orgOf(req);
    const org = await queryOne<any>('SELECT slug FROM organizations WHERE id = $1 AND is_active', [orgId]);
    if (!org) {
      res.status(404).json({ success: false, error: 'Organization not found.' });
      return;
    }
    const prefix = String(org.slug || 'ORG').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase() || 'ORG';
    const joinCode = `${prefix}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    await execute('UPDATE organizations SET join_code = $1 WHERE id = $2', [joinCode, orgId]);
    res.json({ success: true, data: { joinCode } });
  } catch (error) { next(error); }
});

const portalCmsSchema = z.object({
  announcement: z.string().trim().max(240).optional(),
  heroBadge: z.string().trim().max(80).optional(),
  heroTitle: z.string().trim().max(160).optional(),
  heroSubtitle: z.string().trim().max(400).optional(),
  ctaText: z.string().trim().max(60).optional(),
  aboutTitle: z.string().trim().max(120).optional(),
  aboutText: z.string().trim().max(1000).optional(),
  headerLinks: z.array(z.object({
    label: z.string().trim().min(1).max(32),
    href: z.string().trim().min(1).max(300),
  })).max(6).optional(),
  footerTagline: z.string().trim().max(240).optional(),
  contactPhone: z.string().trim().max(40).optional(),
  socialLinks: z.object({
    instagram: z.string().trim().max(300).optional(),
    youtube: z.string().trim().max(300).optional(),
    linkedin: z.string().trim().max(300).optional(),
    website: z.string().trim().max(300).optional(),
  }).optional(),
});

const organizationUpdate = z.object({
  name: organizationName.optional(),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(120).optional(),
  logoUrl: z.string().trim().max(2000).optional().nullable(),
  primaryColor: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  themePreset: z.enum(['midnight', 'aurora', 'sunset']).optional(),
  supportEmail: z.string().trim().email().max(150).optional().nullable(),
  portalCms: portalCmsSchema.optional(),
});

router.patch('/organization', async (req: AuthRequest, res: Response, next: NextFunction) => {
  const parsed = organizationUpdate.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: 'Invalid organization details.' });
    return;
  }
  try {
    await ensureOrgBrandingColumns();
    await execute(`ALTER TABLE organizations ADD COLUMN IF NOT EXISTS theme_preset VARCHAR(32) DEFAULT 'midnight'`);
    const { name, slug, logoUrl, primaryColor, themePreset, supportEmail, portalCms } = parsed.data;
    const targetOrgId = orgOf(req);
    const safeSlug = targetOrgId === 'default-org' ? null : (slug ?? null);
    const organization = await queryOne(
      `UPDATE organizations
       SET name = COALESCE($1, name),
           slug = COALESCE($2, slug),
           logo_url = COALESCE($3, logo_url),
           primary_color = COALESCE($4, primary_color),
           theme_preset = COALESCE($5, theme_preset),
           support_email = COALESCE($6, support_email),
           portal_cms = COALESCE($7::jsonb, portal_cms)
       WHERE id = $8 AND is_active
       RETURNING id, name, slug, is_active AS "isActive", logo_url AS "logoUrl",
                 COALESCE(primary_color, '#2563EB') AS "primaryColor",
                 COALESCE(theme_preset, 'midnight') AS "themePreset",
                 support_email AS "supportEmail",
                 COALESCE(portal_cms, '{}'::jsonb) AS "portalCms"`,
      [name ?? null, safeSlug, logoUrl ?? null, primaryColor ?? null, themePreset ?? null, supportEmail ?? null, portalCms ? JSON.stringify(portalCms) : null, targetOrgId]
    );
    if (!organization) {
      res.status(404).json({ success: false, error: 'Organization not found.' });
      return;
    }
    res.json({ success: true, data: organization });
  } catch (error: any) {
    if (error?.code === '23505') {
      res.status(409).json({ success: false, error: 'That slug is already used by another organization.' });
      return;
    }
    next(error);
  }
});

router.get('/website/draft', requireSuperAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const draft = await systemDB.getSetting(draftCmsKey);
    const published = draft ? null : await systemDB.getSetting(publishedCmsKey);
    res.json({ success: true, data: {
      content: normalizeWebsiteCms(draft?.value.content ?? published?.value),
      revision: draft?.value.revision ?? null,
    } });
  } catch {
    res.status(500).json({ success: false, error: 'Could not load the website draft.' });
  }
});

const websiteDraftSchema = z.object({ revision: z.uuid().nullable(), content: websiteCmsSchema });

router.put('/website/draft', requireSuperAdmin, async (req: AuthRequest, res: Response) => {
  const parsed = websiteDraftSchema.safeParse(req.body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    res.status(400).json({ success: false, error: `Invalid website draft (${issue.path.join('.')}): ${issue.message}` });
    return;
  }
  try {
    const revision = uuidv4();
    const draft = await queryOne(
      `INSERT INTO system_settings (key, value, value_type, category, label, is_sensitive, updated_by)
       SELECT $1::varchar, $2::jsonb, 'json', 'cms', 'Website CMS draft', true, $4::varchar
       WHERE $3::text IS NULL OR EXISTS (SELECT 1 FROM system_settings WHERE key = $1::varchar)
       ON CONFLICT (key) DO UPDATE
       SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = NOW()
       WHERE system_settings.value->>'revision' IS NOT DISTINCT FROM $3::text
       RETURNING key`,
      [draftCmsKey, JSON.stringify({ content: parsed.data.content, revision }), parsed.data.revision, req.user!.email]
    );
    if (!draft) {
      res.status(409).json({ success: false, error: 'The website draft changed in another session. Reload the editor before saving again.' });
      return;
    }
    res.json({ success: true, data: { revision } });
  } catch (err) {
    console.error('Website CMS draft write failed:', err);
    res.status(500).json({ success: false, error: 'Could not save the website draft.' });
  }
});

router.post('/website/publish', requireSuperAdmin, async (req: AuthRequest, res: Response) => {
  const revision = z.uuid().safeParse(req.body?.revision);
  if (!revision.success) {
    res.status(400).json({ success: false, error: 'Save a website draft before publishing.' });
    return;
  }
  try {
    const published = await withTransaction(async client => {
      const { rows: [draft] } = await client.query(
        'SELECT value FROM system_settings WHERE key = $1 FOR UPDATE', [draftCmsKey]
      );
      if (draft?.value.revision !== revision.data) return false;
      const live = await client.query(
        `INSERT INTO system_settings (key, value, value_type, category, label, updated_by)
         VALUES ($1, $2::jsonb, 'json', 'cms', 'Website CMS Content', $3)
         ON CONFLICT (key) DO UPDATE
         SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = NOW()
         WHERE system_settings.value->>'publishedRevision' IS DISTINCT FROM $4::text`,
        [publishedCmsKey, JSON.stringify({ ...draft.value.content, schemaVersion: 1, publishedRevision: revision.data }), req.user!.email, revision.data]
      );
      if (!live.rowCount) return true;
      await client.query(
        `INSERT INTO audit_logs (actor_id, actor_email, action, entity_type, entity_id, new_value, ip_address, user_agent)
         VALUES ($1, $2, 'WEBSITE_CMS_PUBLISHED', 'website_cms', $3, $4::jsonb, $5, $6)`,
        [req.user!.userId, req.user!.email, publishedCmsKey, JSON.stringify({ revision: revision.data }), req.ip, req.headers['user-agent']]
      );
      return true;
    });
    if (!published) {
      res.status(409).json({ success: false, error: 'The saved draft has changed. Reload the editor before publishing.' });
      return;
    }

    res.json({ success: true });
  } catch (err) {
    console.error('Website CMS publish failed:', err);
    res.status(500).json({ success: false, error: 'Could not finish publishing the website.' });
  }
});

// ============================================
// SYSTEM SETTINGS
// ============================================

// GET /api/admin/settings - all settings grouped by category
router.get('/settings', requireSuperAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const settings = await systemDB.getAllSettings();
    const grouped: Record<string, any[]> = {};
    for (const s of settings) {
      if (s.key === draftCmsKey || s.key === publishedCmsKey) continue;
      if (!grouped[s.category]) grouped[s.category] = [];
      grouped[s.category].push({
        key: s.key,
        value: s.value,
        valueType: s.value_type,
        label: s.label,
        description: s.description,
        updatedBy: s.updated_by,
        updatedAt: s.updated_at
      });
    }
    res.json({ success: true, data: grouped });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/admin/settings/:key - update one setting
const updateSettingSchema = z.object({
  value: z.any(),
  note: z.string().max(500).optional()
});

router.put('/settings/:key', requireSuperAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const key = param(req.params.key);
    if (key === draftCmsKey || key === publishedCmsKey) {
      res.status(400).json({ success: false, error: 'Manage website content in the Website CMS.' });
      return;
    }
    const parsed = updateSettingSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'Invalid request body', details: parsed.error.flatten() });
      return;
    }

    const existing = await systemDB.getSetting(key);
    if (!existing) {
      res.status(404).json({ success: false, error: `Setting "${key}" not found` });
      return;
    }

    const updated = await systemDB.setSetting(key, parsed.data.value, req.user?.email || 'admin');

    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: 'SETTING_UPDATED',
      entityType: 'system_setting',
      entityId: key,
      oldValue: existing.value,
      newValue: parsed.data.value,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    res.json({ success: true, data: updated, message: `Setting "${key}" updated` });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admin/settings - create a new custom setting (admin-defined toggles)
const createSettingSchema = z.object({
  key: z.string().min(3).max(100).regex(/^[a-z][a-z0-9_.]*$/).refine(key => key !== draftCmsKey && key !== publishedCmsKey),
  value: z.any(),
  valueType: z.enum(['boolean', 'number', 'string', 'json']),
  category: z.string().min(2).max(50),
  label: z.string().min(2).max(255),
  description: z.string().max(500).optional()
});

router.post('/settings', requireSuperAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = createSettingSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'Invalid setting payload', details: parsed.error.flatten() });
      return;
    }

    const existing = await systemDB.getSetting(parsed.data.key);
    if (existing) {
      res.status(409).json({ success: false, error: `Setting "${parsed.data.key}" already exists` });
      return;
    }

    const created = await systemDB.createSetting({
      ...parsed.data,
      updatedBy: req.user?.email || 'admin'
    });

    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: 'SETTING_CREATED',
      entityType: 'system_setting',
      entityId: parsed.data.key,
      newValue: parsed.data,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    res.status(201).json({ success: true, data: created });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/admin/settings/:key - remove custom setting
router.delete('/settings/:key', requireSuperAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const key = param(req.params.key);
    if (key === draftCmsKey || key === publishedCmsKey) {
      res.status(400).json({ success: false, error: 'Manage website content in the Website CMS.' });
      return;
    }
    const existing = await systemDB.getSetting(key);
    if (!existing) {
      res.status(404).json({ success: false, error: `Setting "${key}" not found` });
      return;
    }

    await systemDB.deleteSetting(key);

    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: 'SETTING_DELETED',
      entityType: 'system_setting',
      entityId: key,
      oldValue: existing.value,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    res.json({ success: true, message: `Setting "${key}" deleted` });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// FEATURE TOGGLES (quick enable/disable presets)
// ============================================

// POST /api/admin/toggles - quick switch for a known feature
const toggleSchema = z.object({
  feature: z.enum(['registration', 'exams', 'payments', 'admissions', 'maintenance']),
  enabled: z.boolean()
});

router.get('/toggles', async (req: AuthRequest, res: Response, next) => {
  try {
    const settings = new Map((await systemDB.getAllSettings()).map(row => [row.key, row.value]));
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, data: { editable: Boolean(req.user?.isSuperAdmin), controls: Object.entries(systemControls).map(([id, control]) => ({
      id, label: control.label, description: control.description, enabled: controlEnabled(settings.get(control.key), control.initial)
    })) } });
  } catch (error) { next(error); }
});

router.post('/toggles', requireSuperAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = toggleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'Invalid toggle request', details: parsed.error.flatten() });
      return;
    }

    const control = systemControls[parsed.data.feature];
    const key = control.key;
    const actor = req.user?.email || 'admin';
    const updated = await systemDB.setSetting(key, parsed.data.enabled, actor);
    if (!updated) await systemDB.createSetting({ key, value: parsed.data.enabled, valueType: 'boolean', category: 'system',
      label: control.label, description: control.description, updatedBy: actor });

    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: parsed.data.enabled ? 'FEATURE_ENABLED' : 'FEATURE_DISABLED',
      entityType: 'feature_toggle',
      entityId: parsed.data.feature,
      newValue: parsed.data.enabled,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    res.json({
      success: true,
      data: { feature: parsed.data.feature, enabled: parsed.data.enabled, setting: key },
      message: `${parsed.data.feature} ${parsed.data.enabled ? 'enabled' : 'disabled'}`
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// ERROR LOGS
// ============================================

// GET /api/admin/errors
router.get('/errors', requireSuperAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { level, resolved, source, limit, offset } = req.query;
    const logs = await systemDB.getErrorLogs({
      level: level as string | undefined,
      resolved: resolved === 'true' ? true : resolved === 'false' ? false : undefined,
      source: source as string | undefined,
      limit: limit ? parseInt(limit as string, 10) : 100,
      offset: offset ? parseInt(offset as string, 10) : 0
    });
    const stats = await systemDB.getErrorStats();
    res.json({ success: true, data: { logs, stats } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admin/errors/resolve-all (MUST be before :id route to avoid route shadowing)
router.post('/errors/resolve-all', requireSuperAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const source = req.body?.source;
    const count = await systemDB.resolveAllErrors(source, req.user?.email || 'admin');
    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: 'ERRORS_RESOLVED_ALL',
      entityType: 'error_log',
      entityId: source || 'all',
      newValue: { count },
      ipAddress: req.ip
    });
    res.json({ success: true, data: { resolved: count } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admin/errors/:id/resolve
router.post('/errors/:id/resolve', requireSuperAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const id = param(req.params.id);
    const note = req.body?.note;
    await systemDB.resolveError(id, req.user?.email || 'admin', note);
    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: 'ERROR_RESOLVED',
      entityType: 'error_log',
      entityId: id,
      newValue: { note },
      ipAddress: req.ip
    });
    res.json({ success: true, message: 'Error marked resolved' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// AUDIT LOG
// ============================================
router.get('/audit', async (req: AuthRequest, res: Response) => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 100;
    const offset = req.query.offset ? parseInt(req.query.offset as string, 10) : 0;
    const logs = await systemDB.getAuditLogs(limit, offset, req.user!.isSuperAdmin ? null : orgOf(req));
    res.json({ success: true, data: logs });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// SYSTEM HEALTH
// ============================================
router.get('/health', requireSuperAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const health = await systemDB.getSystemHealth();

    // Public settings snapshot so admin sees current master switches
    const settings = await systemDB.getAllSettings();
    const flags: Record<string, any> = {};
    for (const s of settings) if (!s.is_sensitive) flags[s.key] = s.value;

    res.json({ success: true, data: { ...health, flags } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// LMS COURSE MANAGEMENT
// ============================================

// GET /api/admin/lms/courses - List all courses (including unpublished)
router.get('/lms/courses', async (req: AuthRequest, res: Response) => {
  try {
    const courses = await lmsDB.getCourses(true, orgOf(req));
    res.json({ success: true, data: courses });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admin/lms/courses/:id - Get course details with sections and lessons
router.get('/lms/courses/:id', inOrg('course', 'params.id'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const course = await lmsDB.getCourseById(id);
    if (!course) {
      res.status(404).json({ success: false, error: 'Course not found', code: 'LMS_002' });
      return;
    }
    const sections = await lmsDB.getSectionsByCourseId(course.id);
    const sectionsWithLessons = await Promise.all(
      sections.map(async (section: any) => ({
        ...section,
        lessons: await lmsDB.getLessonsBySectionId(section.id)
      }))
    );
    res.json({ success: true, data: { ...course, sections: sectionsWithLessons } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admin/lms/courses - Create a new course
const createCourseSchema = z.object({
  title: z.string().min(1, 'Title is required'),
  description: z.string().optional(),
  type: z.enum(['course', 'exam', 'entrance_exam', 'test_series']).default('course'),
  slug: z.string().optional(),
  duration: z.string().optional(),
  fee: z.string().optional(),
  price: z.number().min(0).optional(),
  discountedPrice: z.number().min(0).optional(),
  thumbnailUrl: z.string().url().optional(),
  badge: z.string().optional(),
  isPublished: z.boolean().optional(),
});

router.post('/lms/courses', async (req: AuthRequest, res: Response) => {
  try {
    const parsed = createCourseSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'Invalid request', details: parsed.error.flatten() });
      return;
    }

    const course = await lmsDB.createCourse({ ...parsed.data, organizationId: orgOf(req) });
    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: 'COURSE_CREATED',
      entityType: 'course',
      entityId: course.id,
      newValue: { title: course.title, type: course.type },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    res.status(201).json({ success: true, data: course });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/admin/lms/courses/:id - Update a course
router.put('/lms/courses/:id', inOrg('course', 'params.id'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const existing = await lmsDB.getCourseById(id);
    if (!existing) {
      res.status(404).json({ success: false, error: 'Course not found' });
      return;
    }

    await lmsDB.updateCourse(id, req.body);

    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: 'COURSE_UPDATED',
      entityType: 'course',
      entityId: id,
      oldValue: existing.title,
      newValue: req.body.title || existing.title,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    res.json({ success: true, message: 'Course updated successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/admin/lms/courses/:id - Delete a course
router.delete('/lms/courses/:id', inOrg('course', 'params.id'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const existing = await lmsDB.getCourseById(id);
    if (!existing) {
      res.status(404).json({ success: false, error: 'Course not found' });
      return;
    }

    await lmsDB.deleteCourse(id);

    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: 'COURSE_DELETED',
      entityType: 'course',
      entityId: id,
      oldValue: existing.title,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    res.json({ success: true, message: 'Course deleted successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admin/lms/courses/:id/publish - Publish a course
router.post('/lms/courses/:id/publish', inOrg('course', 'params.id'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const existing = await lmsDB.getCourseById(id);
    if (!existing) {
      res.status(404).json({ success: false, error: 'Course not found' });
      return;
    }

    await lmsDB.updateCourse(id, { isPublished: true });

    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: 'COURSE_PUBLISHED',
      entityType: 'course',
      entityId: id,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    res.json({ success: true, message: 'Course published' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admin/lms/courses/:id/unpublish - Unpublish a course
router.post('/lms/courses/:id/unpublish', inOrg('course', 'params.id'), async (req: AuthRequest, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const existing = await lmsDB.getCourseById(id);
    if (!existing) {
      res.status(404).json({ success: false, error: 'Course not found' });
      return;
    }

    await lmsDB.updateCourse(id, { isPublished: false });

    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: 'COURSE_UNPUBLISHED',
      entityType: 'course',
      entityId: id,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    res.json({ success: true, message: 'Course unpublished' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// SECTION MANAGEMENT
// ============================================

// GET /api/admin/lms/courses/:courseId/sections - List sections (with lessons) for a course
router.get('/lms/courses/:courseId/sections', inOrg('course', 'params.courseId'), async (req: AuthRequest, res: Response) => {
  try {
    const courseId = res.locals.owner.courseId;
    const sections = await lmsDB.getSectionsByCourseId(courseId);
    const sectionsWithLessons = await Promise.all(
      sections.map(async (section: any) => ({
        ...section,
        lessons: await lmsDB.getLessonsBySectionId(section.id)
      }))
    );
    res.json({ success: true, data: sectionsWithLessons });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admin/lms/sections/:sectionId - Get single section with course and lessons
router.get('/lms/sections/:sectionId', inOrg('section', 'params.sectionId'), async (req: AuthRequest, res: Response) => {
  try {
    const sectionId = Array.isArray(req.params.sectionId) ? req.params.sectionId[0] : req.params.sectionId;
    const section = await lmsDB.getSectionById(sectionId);
    if (!section) {
      res.status(404).json({ success: false, error: 'Section not found' });
      return;
    }
    const [course, lessons] = await Promise.all([
      section.courseId ? lmsDB.getCourseById(section.courseId) : Promise.resolve(null),
      lmsDB.getLessonsBySectionId(sectionId)
    ]);
    res.json({ success: true, data: { ...section, course, lessons } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admin/lms/courses/:courseId/sections - Create a new section
router.post('/lms/courses/:courseId/sections', inOrg('course', 'params.courseId'), async (req: AuthRequest, res: Response) => {
  try {
    const courseId = res.locals.owner.courseId;
    const { title, description, orderIndex } = req.body;

    if (!title) {
      res.status(400).json({ success: false, error: 'Section title is required' });
      return;
    }

    const id = `sect-${courseId}-${Date.now()}`;
    const section = await lmsDB.createSection({ id, courseId, title: title.trim(), description: description || '', orderIndex: orderIndex || 1 });

    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: 'SECTION_CREATED',
      entityType: 'section',
      entityId: section.id,
      newValue: { title: section.title, courseId },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    res.status(201).json({ success: true, data: section });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/admin/lms/sections/:sectionId - Update section details
router.put('/lms/sections/:sectionId', inOrg('section', 'params.sectionId'), async (req: AuthRequest, res: Response) => {
  try {
    const sectionId = Array.isArray(req.params.sectionId) ? req.params.sectionId[0] : req.params.sectionId;
    const { title, description, orderIndex } = req.body;

    if (!title && description === undefined && orderIndex === undefined) {
      res.status(400).json({ success: false, error: 'At least one field to update is required' });
      return;
    }

    await lmsDB.updateSection(sectionId, {
      title: title !== undefined ? title.trim() : undefined,
      description,
      orderIndex: orderIndex !== undefined ? Number(orderIndex) : undefined
    });

    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: 'SECTION_UPDATED',
      entityType: 'section',
      entityId: sectionId,
      newValue: { title, description, orderIndex },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    res.json({ success: true, message: 'Section updated successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/admin/lms/sections/:sectionId - Delete a section
router.delete('/lms/sections/:sectionId', inOrg('section', 'params.sectionId'), async (req: AuthRequest, res: Response) => {
  try {
    const sectionId = Array.isArray(req.params.sectionId) ? req.params.sectionId[0] : req.params.sectionId;

    await lmsDB.deleteSection(sectionId);

    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: 'SECTION_DELETED',
      entityType: 'section',
      entityId: sectionId,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    res.json({ success: true, message: 'Section deleted successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// LESSON MANAGEMENT
// ============================================

// POST /api/admin/lms/sections/:sectionId/lessons - Create a lesson in a section
router.post('/lms/sections/:sectionId/lessons', inOrg('section', 'params.sectionId'), async (req: AuthRequest, res: Response) => {
  try {
    const sectionId = Array.isArray(req.params.sectionId) ? req.params.sectionId[0] : req.params.sectionId;
    const courseId = res.locals.owner.courseId; // from the section, never from the body
    const { title, type, videoUrl, duration, liveClassType, liveScheduledAt, liveMeetingUrl, liveStatus, recordingUrl, isFree, notesPdfUrl, dppPdfUrl, playbackHlsUrl, customRtmpUrl, liveStreamKey } = req.body;

    if (!title) {
      res.status(400).json({ success: false, error: 'Lesson title is required' });
      return;
    }

    const id = `les-${sectionId}-${Date.now()}`;
    const lesson = await lmsDB.createLesson({
      id,
      sectionId,
      courseId,
      title: title.trim(),
      type: type || 'video',
      videoUrl: videoUrl || '',
      duration: duration || '10 mins',
      durationSeconds: 600,
      orderIndex: 1,
      isFree: isFree ? true : false,
      isPublished: true,
      liveClassType,
      liveScheduledAt,
      liveMeetingUrl: liveMeetingUrl || null,
      liveStatus,
      recordingUrl,
      liveStreamKey,
      customRtmpUrl,
      playbackHlsUrl,
      notesPdfUrl,
      dppPdfUrl
    });

    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: 'LESSON_CREATED',
      entityType: 'lesson',
      entityId: lesson.id,
      newValue: { title: lesson.title, type: lesson.type, courseId },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    res.status(201).json({ success: true, data: lesson });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admin/lms/lessons/:lessonId - Get a single lesson
router.get('/lms/lessons/:lessonId', inOrg('lesson', 'params.lessonId'), async (req: AuthRequest, res: Response) => {
  try {
    const lessonId = Array.isArray(req.params.lessonId) ? req.params.lessonId[0] : req.params.lessonId;
    const lesson = await lmsDB.getLessonById(lessonId);
    if (!lesson) {
      res.status(404).json({ success: false, error: 'Lesson not found' });
      return;
    }
    res.json({ success: true, data: lesson });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/admin/lms/lessons/:lessonId - Update a lesson
router.put('/lms/lessons/:lessonId', inOrg('lesson', 'params.lessonId'), async (req: AuthRequest, res: Response) => {
  try {
    const lessonId = Array.isArray(req.params.lessonId) ? req.params.lessonId[0] : req.params.lessonId;

    await lmsDB.updateLesson(lessonId, req.body);

    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: 'LESSON_UPDATED',
      entityType: 'lesson',
      entityId: lessonId,
      newValue: { updatedFields: Object.keys(req.body) },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    res.json({ success: true, message: 'Lesson updated successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/admin/lms/lessons/:lessonId - Delete a lesson
router.delete('/lms/lessons/:lessonId', inOrg('lesson', 'params.lessonId'), async (req: AuthRequest, res: Response) => {
  try {
    const lessonId = Array.isArray(req.params.lessonId) ? req.params.lessonId[0] : req.params.lessonId;

    await lmsDB.deleteLesson(lessonId);

    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: 'LESSON_DELETED',
      entityType: 'lesson',
      entityId: lessonId,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    res.json({ success: true, message: 'Lesson deleted successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admin/lms/lessons/:lessonId/live-stream-credentials - Generate OBS stream credentials
router.post('/lms/lessons/:lessonId/live-stream-credentials', inOrg('lesson', 'params.lessonId'), async (req: AuthRequest, res: Response) => {
  try {
    const lessonId = Array.isArray(req.params.lessonId) ? req.params.lessonId[0] : req.params.lessonId;

    const lesson = await lmsDB.getLessonById(lessonId);
    if (!lesson) {
      res.status(404).json({ success: false, error: 'Lesson not found' });
      return;
    }

    const { regenerate } = req.body;
    let streamKey = lesson.liveStreamKey;
    if (!streamKey || regenerate) {
      streamKey = `fa_live_${Math.random().toString(36).substring(2, 10)}_${Date.now().toString(36)}`;
    }

    const customRtmpUrl = process.env.LIVE_RTMP_SERVER_URL || 'rtmp://stream.finalattemptias.com/live';
    const playbackHlsUrl = `${process.env.LIVE_HLS_PLAYBACK_URL || 'https://stream.finalattemptias.com/live'}/${streamKey}.m3u8`;

    await lmsDB.updateLesson(lessonId, {
      liveClassType: 'custom',
      liveStreamKey: streamKey,
      customRtmpUrl,
      playbackHlsUrl,
      liveMeetingUrl: playbackHlsUrl,
      videoUrl: lesson.videoUrl || playbackHlsUrl
    });

    res.json({
      success: true,
      data: {
        lessonId,
        rtmpServerUrl: customRtmpUrl,
        streamKey,
        playbackHlsUrl,
        obsSetup: {
          service: 'Custom...',
          server: customRtmpUrl,
          streamKey: streamKey,
          instructions: 'In OBS Studio -> Settings -> Stream -> Select "Custom...", paste Server URL and Stream Key, then click Start Streaming.'
        }
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admin/lms/lessons/:lessonId/live-status - Update live status
router.post('/lms/lessons/:lessonId/live-status', inOrg('lesson', 'params.lessonId'), async (req: AuthRequest, res: Response) => {
  try {
    const lessonId = Array.isArray(req.params.lessonId) ? req.params.lessonId[0] : req.params.lessonId;
    const { status, recordingUrl } = req.body;

    if (!['scheduled', 'live', 'ended'].includes(status)) {
      res.status(400).json({ success: false, error: 'Valid status (scheduled, live, ended) is required' });
      return;
    }

    const updatePayload: any = { liveStatus: status };
    if (recordingUrl) updatePayload.recordingUrl = recordingUrl;

    await lmsDB.updateLesson(lessonId, updatePayload);
    res.json({ success: true, message: `Live status updated to ${status}`, status });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// EMERGENCY ACTIONS
// ============================================

// POST /api/admin/emergency/clear-cache - flush Redis session cache
router.post('/emergency/clear-cache', requireSuperAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { redis } = await import('../config/redis');
    if (redis && redis.flushdb) {
      await redis.flushdb();
    }
    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: 'CACHE_FLUSHED',
      entityType: 'system',
      ipAddress: req.ip
    });
    res.json({ success: true, message: 'Redis cache cleared' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admin/emergency/refresh-analytics
router.post('/emergency/refresh-analytics', requireSuperAdmin, async (req: AuthRequest, res: Response) => {
  try {
    await systemDB.refreshAnalyticsSafe();
    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: 'ANALYTICS_REFRESHED',
      entityType: 'system',
      ipAddress: req.ip
    });
    res.json({ success: true, message: 'Analytics refreshed' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// EXAM SECURITY ADMIN ROUTES
// ============================================

// QUESTION PAPER ENCRYPTION
// POST /api/admin/exam-security/question-papers - Create encrypted question paper
const createQuestionPaperSchema = z.object({
  examId: z.string().uuid(),
  version: z.number().int().positive().default(1),
  questions: z.array(z.object({
    id: z.string(),
    questionText: z.string(),
    type: z.string(),
    options: z.array(z.string()),
    correctAnswer: z.number(),
    explanation: z.string().optional(),
    marks: z.number().default(1),
    orderIndex: z.number().default(0)
  })).min(1),
  decryptableAfter: z.string().datetime().optional(),
  decryptableUntil: z.string().datetime().optional()
});

router.post('/exam-security/question-papers', inOrg('course', 'body.examId'), async (req: AuthRequest, res: Response) => {
  try {
    const parsed = createQuestionPaperSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'Invalid request', details: parsed.error.flatten() });
      return;
    }

    // Check if encryption is enabled
    const encryptionEnabled = await systemDB.getSettingValue('exam.security.question_encryption.enabled', false);
    if (!encryptionEnabled) {
      res.status(400).json({ success: false, error: 'Question paper encryption is not enabled. Enable exam.security.question_encryption.enabled first.' });
      return;
    }

    const kmsKeyId = await systemDB.getSettingValue('exam.security.question_encryption.kms_key_id', '');
    if (!kmsKeyId) {
      res.status(400).json({ success: false, error: 'KMS Key ID not configured. Set exam.security.question_encryption.kms_key_id first.' });
      return;
    }

    // In production, encrypt with AWS KMS / HashiCorp Vault
    // For now, simulate encryption with AES-256-GCM using a derived key
    // NOTE: In production, use proper KMS envelope encryption
    const crypto = await import('crypto');
    const algorithm = 'aes-256-gcm';
    const key = crypto.scryptSync(kmsKeyId, 'salt', 32); // In prod: use KMS to decrypt data key
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv(algorithm, key, iv);

    const questionsJson = JSON.stringify(parsed.data.questions);
    const encrypted = Buffer.concat([cipher.update(questionsJson, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    const contentHash = crypto.createHash('sha256').update(questionsJson).digest('hex');

    const paper = await examSecurityDB.createQuestionPaper({
      examId: parsed.data.examId,
      version: parsed.data.version,
      encryptedQuestions: encrypted,
      encryptionAlg: algorithm,
      encryptionKeyId: kmsKeyId,
      iv,
      authTag,
      contentHash,
      decryptableAfter: parsed.data.decryptableAfter ? new Date(parsed.data.decryptableAfter) : undefined,
      decryptableUntil: parsed.data.decryptableUntil ? new Date(parsed.data.decryptableUntil) : undefined,
      createdBy: req.user?.email || 'admin'
    });

    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: 'QUESTION_PAPER_CREATED',
      entityType: 'exam_question_paper',
      entityId: paper.id,
      newValue: { examId: parsed.data.examId, version: parsed.data.version },
      ipAddress: req.ip
    });

    res.status(201).json({ success: true, data: paper });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admin/exam-security/question-papers/:examId - List question papers for exam
router.get('/exam-security/question-papers/:examId', inOrg('course', 'params.examId'), async (req: AuthRequest, res: Response) => {
  try {
    const examId = param(req.params.examId);
    const papers = await examSecurityDB.getQuestionPapers(examId);
    res.json({ success: true, data: papers });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admin/exam-security/question-papers/:id/activate - Activate question paper
router.post('/exam-security/question-papers/:id/activate', inOrg('questionPaper', 'params.id'), async (req: AuthRequest, res: Response) => {
  try {
    const id = param(req.params.id);
    await examSecurityDB.activateQuestionPaper(id, req.user?.email || 'admin');
    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: 'QUESTION_PAPER_ACTIVATED',
      entityType: 'exam_question_paper',
      entityId: id,
      ipAddress: req.ip
    });
    res.json({ success: true, message: 'Question paper activated' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// SEB CONFIGURATIONS
// A config without an exam applies to every organization, so only platform super-admins may manage those.
async function sebExamInOrg(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  if (req.body?.examId) return inOrg('course', 'body.examId')(req, res, next);
  requireSuperAdmin(req, res, next);
}

async function sebConfigInOrg(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = param(req.params.id);
    if (!(await ownerOf('sebConfig', id))) {
      const config = await examSecurityDB.getSebConfigById(id);
      if (config && !config.exam_id) {
        requireSuperAdmin(req, res, next);
        return;
      }
    }
    await inOrg('sebConfig', 'params.id')(req, res, next);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
}

// POST /api/admin/exam-security/seb-configs - Create SEB config
const createSebConfigSchema = z.object({
  name: z.string().min(2).max(100),
  examId: z.string().uuid().optional(),
  centerCode: z.string().max(20).optional(),
  config: z.any().optional(),
  allowReload: z.boolean().default(false),
  allowQuit: z.boolean().default(false),
  quitPasswordHash: z.string().optional(),
  browserExamKey: z.string().trim().regex(/^[a-f0-9]{64}$/i, 'Use the 64-character Browser Exam Key exported by SEB.').optional(),
  allowedDomains: z.array(z.string()).default(['localhost', '127.0.0.1']),
  blockedUrls: z.array(z.string()).default(['*']),
  requireCamera: z.boolean().default(true),
  requireMic: z.boolean().default(false),
  forceFullscreen: z.boolean().default(true),
  disableDevTools: z.boolean().default(true),
  disablePrintScreen: z.boolean().default(true),
  disableClipboard: z.boolean().default(true),
  disableTaskSwitcher: z.boolean().default(true),
  proxyConfig: z.any().optional(),
  validFrom: z.string().datetime().optional(),
  validUntil: z.string().datetime().optional(),
  isActive: z.boolean().default(true)
});

router.post('/exam-security/seb-configs', sebExamInOrg, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = createSebConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'Invalid SEB config', details: parsed.error.flatten() });
      return;
    }

    const sebConfig = await examSecurityDB.createSebConfig({
      ...parsed.data,
      validFrom: parsed.data.validFrom ? new Date(parsed.data.validFrom) : undefined,
      validUntil: parsed.data.validUntil ? new Date(parsed.data.validUntil) : undefined,
      createdBy: req.user?.email || 'admin'
    });

    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: 'SEB_CONFIG_CREATED',
      entityType: 'seb_config',
      entityId: sebConfig.id,
      newValue: { name: parsed.data.name, examId: parsed.data.examId, centerCode: parsed.data.centerCode },
      ipAddress: req.ip
    });

    res.status(201).json({ success: true, data: sebConfig });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admin/exam-security/seb-configs - List SEB configs
router.get('/exam-security/seb-configs', async (req: AuthRequest, res: Response) => {
  try {
    const examId = req.query.examId as string | undefined;
    const centerCode = req.query.centerCode as string | undefined;
    const configs = await examSecurityDB.getSebConfigs(examId, centerCode, orgOf(req));
    res.json({ success: true, data: configs.filter(config => config.exam_id || req.user?.isSuperAdmin) });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admin/exam-security/seb-configs/:id - Get SEB config
router.get('/exam-security/seb-configs/:id', sebConfigInOrg, async (req: AuthRequest, res: Response) => {
  try {
    const id = param(req.params.id);
    const config = await examSecurityDB.getSebConfigById(id);
    if (!config) {
      res.status(404).json({ success: false, error: 'SEB config not found' });
      return;
    }
    res.json({ success: true, data: config });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/admin/exam-security/seb-configs/:id - Update SEB config
router.put('/exam-security/seb-configs/:id', sebConfigInOrg, inOrg('course', 'body.examId', { optional: true }), async (req: AuthRequest, res: Response) => {
  try {
    const id = param(req.params.id);
    const parsed = createSebConfigSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: parsed.error.issues[0].message });
      return;
    }
    const updates = Object.fromEntries(Object.entries(parsed.data).filter(([key]) => Object.prototype.hasOwnProperty.call(req.body, key)));
    await examSecurityDB.updateSebConfig(id, updates);
    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: 'SEB_CONFIG_UPDATED',
      entityType: 'seb_config',
      entityId: id,
      newValue: { updatedFields: Object.keys(updates) },
      ipAddress: req.ip
    });
    res.json({ success: true, message: 'SEB config updated' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/admin/exam-security/seb-configs/:id - Delete SEB config
router.delete('/exam-security/seb-configs/:id', sebConfigInOrg, async (req: AuthRequest, res: Response) => {
  try {
    const id = param(req.params.id);
    await examSecurityDB.deleteSebConfig(id);
    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: 'SEB_CONFIG_DELETED',
      entityType: 'seb_config',
      entityId: id,
      ipAddress: req.ip
    });
    res.json({ success: true, message: 'SEB config deleted' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PROCTOR AUDIT LOGS
// GET /api/admin/exam-security/proctor-logs/:attemptId - Get proctor audit logs for attempt
router.get('/exam-security/proctor-logs/:attemptId', inOrg('attempt', 'params.attemptId'), async (req: AuthRequest, res: Response) => {
  try {
    const attemptId = param(req.params.attemptId);
    const logs = await examSecurityDB.getProctorAuditLogs(attemptId);
    res.json({ success: true, data: logs });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admin/exam-security/proctor-logs/exam/:examId - Get proctor audit logs for exam
router.get('/exam-security/proctor-logs/exam/:examId', inOrg('exam', 'params.examId'), async (req: AuthRequest, res: Response) => {
  try {
    const examId = param(req.params.examId);
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 500;
    const logs = await examSecurityDB.getProctorAuditLogsByExam(examId, limit);
    res.json({ success: true, data: logs });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admin/exam-security/proctor-logs/:attemptId/verify - Verify audit chain integrity
router.get('/exam-security/proctor-logs/:attemptId/verify', inOrg('attempt', 'params.attemptId'), async (req: AuthRequest, res: Response) => {
  try {
    const attemptId = param(req.params.attemptId);
    const verification = await examSecurityDB.verifyAuditChain(attemptId);
    const allValid = verification.every((v: any) => v.is_valid);
    res.json({ success: true, data: { allValid, details: verification } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// EXAM SESSIONS (Device binding)
// GET /api/admin/exam-security/sessions/:attemptId - Get exam session
router.get('/exam-security/sessions/:attemptId', inOrg('attempt', 'params.attemptId'), async (req: AuthRequest, res: Response) => {
  try {
    const attemptId = param(req.params.attemptId);
    const session = await examSecurityDB.getExamSessionByAttempt(attemptId);
    if (!session) {
      res.status(404).json({ success: false, error: 'Exam session not found' });
      return;
    }
    res.json({ success: true, data: session });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admin/exam-security/sessions/exam/:examId - Get all exam sessions for exam
router.get('/exam-security/sessions/exam/:examId', inOrg('exam', 'params.examId'), async (req: AuthRequest, res: Response) => {
  try {
    const examId = param(req.params.examId);
    const sessions = await examSecurityDB.getProctorAuditLogsByExam(examId); // Reusing for now
    res.json({ success: true, data: sessions });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// USER MANAGEMENT
// ============================================

// GET /api/admin/users - List all users with basic info
router.get('/users', async (req: AuthRequest, res: Response) => {
  try {
    const users = await authDB.getAllUsers(orgOf(req));
    const actorOrg = req.user?.organizationId || 'default-org';
    const filtered = users.filter((u: any) => !u.organizationId || u.organizationId === actorOrg);
    res.json({ success: true, data: filtered });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admin/users/:userId - Get user details
router.get('/users/:userId', async (req: AuthRequest, res: Response) => {
  try {
    const userId = param(req.params.userId);
    const user = await authDB.getUserById(userId);
    if (!user) {
      res.status(404).json({ success: false, error: 'User not found' });
      return;
    }
    const actorOrg = req.user?.organizationId || 'default-org';
    if (user.organizationId && user.organizationId !== actorOrg) {
      res.status(403).json({ success: false, error: 'Cross-organization access denied' });
      return;
    }
    res.json({ success: true, data: user });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admin/users/:userId/enrollments - Get user's enrollments with course info
router.get('/users/:userId/enrollments', async (req: AuthRequest, res: Response) => {
  try {
    const userId = param(req.params.userId);
    const { failure } = await loadUserInOrg(userId, orgOf(req));
    if (failure) {
      res.status(failure.status).json(failure.body);
      return;
    }
    const enrollments = await lmsDB.getUserEnrollments(userId, orgOf(req));
    // Enrich with course info
    const enrichedEnrollments = await Promise.all(
      enrollments.map(async (enrollment: any) => {
        const course = await lmsDB.getCourseById(enrollment.course_id);
        return {
          ...enrollment,
          courseTitle: course?.title || 'Unknown',
          courseType: course?.type || 'course',
          isPublished: course?.is_published !== false
        };
      })
    );
    res.json({ success: true, data: enrichedEnrollments });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admin/users - Create a new user (by admin)
const createUserSchema = z.object({
  fullName: z.string().min(2, 'Name is required'),
  email: z.string().email('Valid email required'),
  mobile: z.string().regex(/^[6-9]\d{9}$/, 'Valid Indian mobile number required'),
  role: z.enum(['student', 'faculty', 'admin']).default('student'),
  targetExam: z.string().optional(),
  password: z.string().min(6, 'Password must be at least 6 characters').optional(),
  passwordHash: z.string().min(6, 'Password required').optional()
}).refine((data) => data.password || data.passwordHash, {
  message: 'Password is required',
  path: ['password']
});

router.post('/users', async (req: AuthRequest, res: Response) => {
  try {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'Invalid request', details: parsed.error.flatten() });
      return;
    }

    const targetOrg = orgOf(req);
    const orgCheck = await checkOrgActive(targetOrg);
    if (orgCheck && !req.user?.isSuperAdmin) {
      res.status(orgCheck.status).json(orgCheck.body);
      return;
    }
    if (parsed.data.role === 'student') {
      const studentQuota = await checkOrgQuota(targetOrg, 'students');
      if (studentQuota) {
        res.status(studentQuota.status).json(studentQuota.body);
        return;
      }
    }

    const existing = await authDB.findUserByEmail(parsed.data.email);
    if (existing) {
      res.status(409).json({ success: false, error: 'User with this email already exists', code: 'USER_EXISTS' });
      return;
    }

    const rawPassword = parsed.data.password || parsed.data.passwordHash!;
    const hashedPassword = rawPassword.startsWith('$2')
      ? rawPassword
      : await bcrypt.hash(rawPassword, 12);

    const user = await authDB.createUser({
      fullName: parsed.data.fullName,
      email: parsed.data.email.toLowerCase(),
      mobile: parsed.data.mobile,
      passwordHash: hashedPassword,
      role: parsed.data.role as 'student' | 'faculty' | 'admin',
      targetExam: parsed.data.targetExam || '',
      isEmailVerified: false,
      isActive: true,
      organizationId: orgOf(req)
    });

    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: 'USER_CREATED',
      entityType: 'user',
      entityId: user.id,
      newValue: { email: user.email, role: user.role },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    res.status(201).json({
      success: true,
      data: { id: user.id, email: user.email, fullName: user.fullName, role: user.role }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/admin/users/:id - Update user
const updateUserSchema = z.object({
  fullName: z.string().min(1).optional(),
  mobile: z.string().regex(/^[6-9]\d{9}$/, 'Valid Indian mobile number').optional(),
  role: z.enum(['student', 'faculty', 'admin']).optional(),
  targetExam: z.string().optional(),
  isActive: z.boolean().optional()
});

router.put('/users/:id', async (req: AuthRequest, res: Response) => {
  try {
    const userId = param(req.params.id);
    const parsed = updateUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'Invalid request', details: parsed.error.flatten() });
      return;
    }

    const { user: existing, failure } = await loadManagedUser(req, userId);
    if (failure) {
      res.status(failure.status).json(failure.body);
      return;
    }

    await authDB.updateProfile(userId, {
      fullName: parsed.data.fullName,
      mobile: parsed.data.mobile,
      targetExam: parsed.data.targetExam,
      isActive: parsed.data.isActive
    });
    if (parsed.data.role) await authDB.updateUserRole(userId, parsed.data.role);

    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: 'USER_UPDATED',
      entityType: 'user',
      entityId: userId,
      newValue: parsed.data,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    res.json({ success: true, message: 'User updated successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/admin/users/:id - Delete user
router.delete('/users/:id', async (req: AuthRequest, res: Response) => {
  try {
    const userId = param(req.params.id);
    const { user: existing, failure } = await loadManagedUser(req, userId);
    if (failure) {
      res.status(failure.status).json(failure.body);
      return;
    }

    await authDB.deleteUser(userId);

    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: 'USER_DELETED',
      entityType: 'user',
      entityId: userId,
      oldValue: { email: existing.email },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    res.json({ success: true, message: 'User deleted successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ============================================
// ENROLLMENT MANAGEMENT
// ============================================

// GET /api/admin/enrollments - List all enrollments with user/course info
router.get('/enrollments', async (req: AuthRequest, res: Response) => {
  try {
    const { userId, courseId, limit, offset } = req.query;

    let enrollments: any[] = [];

    if (userId) {
      const { user, failure } = await loadUserInOrg(param(userId as string), orgOf(req));
      if (failure) {
        res.status(failure.status).json(failure.body);
        return;
      }
      enrollments = await lmsDB.getUserEnrollments(user.id, orgOf(req));
    } else if (courseId) {
      const { course, failure } = await loadCourseInOrg(param(courseId as string), orgOf(req));
      if (failure) {
        res.status(failure.status).json(failure.body);
        return;
      }
      enrollments = await lmsDB.getCourseEnrollments(course.id, orgOf(req));
    } else {
      const limitNum = limit ? parseInt(limit as string, 10) : 100;
      const offsetNum = offset ? parseInt(offset as string, 10) : 0;
      enrollments = await lmsDB.getEnrollments(orgOf(req), limitNum, offsetNum);
    }

    // Enrich with user and course info (consistent shape for frontend)
    const enrichedEnrollments = await Promise.all(
      enrollments.map(async (enrollment: any) => {
        const userIdVal = enrollment.user_id || enrollment.userId;
        const courseIdVal = enrollment.course_id || enrollment.courseId;
        const user = await authDB.getUserById(userIdVal);
        const course = await lmsDB.getCourseById(courseIdVal);
        const userName = user?.fullName || user?.full_name || 'Unknown';
        const userEmail = user?.email || '';
        const courseTitle = course?.title || 'Unknown';
        const courseType = course?.type || 'course';
        const statusLower = String(enrollment.status || 'active').toLowerCase();
        return {
          id: enrollment.id,
          userId: userIdVal,
          courseId: courseIdVal,
          enrollmentDate: enrollment.enrolled_at || enrollment.enrolledAt || new Date().toISOString(),
          amountPaid: Number(enrollment.amount_paid ?? enrollment.amountPaid ?? 0),
          status: statusLower === 'active' ? 'active' : statusLower,
          user: { id: userIdVal, fullName: userName, email: userEmail },
          course: { id: courseIdVal, title: courseTitle, category: courseType },
          userName,
          userEmail,
          userMobile: user?.mobile || '',
          userRole: user?.role || 'student',
          courseTitle,
          courseType,
          isPublished: course?.isPublished !== false
        };
      })
    );

    res.json({ success: true, data: enrichedEnrollments });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admin/courses/:courseId/enrollments - Get enrollments for a specific course
router.get('/courses/:courseId/enrollments', async (req: AuthRequest, res: Response) => {
  try {
    const courseId = param(req.params.courseId);
    const { course, failure } = await loadCourseInOrg(courseId, orgOf(req));
    if (failure) {
      res.status(failure.status).json(failure.body);
      return;
    }
    const enrollments = await lmsDB.getCourseEnrollments(course.id, orgOf(req));

    // Enrich with user info
    const enrichedEnrollments = await Promise.all(
      enrollments.map(async (enrollment: any) => {
        const user = await authDB.getUserById(enrollment.user_id);
        return {
          ...enrollment,
          userName: user?.full_name || 'Unknown',
          userEmail: user?.email || '',
          userMobile: user?.mobile || '',
          userRole: user?.role || 'student'
        };
      })
    );

    res.json({ success: true, data: enrichedEnrollments });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admin/enrollments - Enroll a user in a course
const enrollUserSchema = z.object({
  userId: z.string().uuid(),
  courseId: z.string().uuid(),
  amountPaid: z.number().optional()
});

router.post('/enrollments', async (req: AuthRequest, res: Response) => {
  try {
    const parsed = enrollUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'Invalid request', details: parsed.error.flatten() });
      return;
    }

    const target = await loadUserInOrg(parsed.data.userId, orgOf(req));
    const failure = target.failure || (await loadCourseInOrg(parsed.data.courseId, orgOf(req))).failure;
    if (failure) {
      res.status(failure.status).json(failure.body);
      return;
    }

    const alreadyEnrolled = await lmsDB.isEnrolled(parsed.data.userId, parsed.data.courseId);
    if (alreadyEnrolled) {
      res.status(409).json({ success: false, error: 'User is already enrolled in this course', code: 'ENROLLMENT_EXISTS' });
      return;
    }

    const enrollment = await lmsDB.createEnrollment(parsed.data.userId, parsed.data.courseId, 'ADMIN_MANUAL_ASSIGN', parsed.data.amountPaid || 0, orgOf(req));

    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: 'ENROLLMENT_CREATED',
      entityType: 'enrollment',
      entityId: enrollment.id,
      newValue: { userId: parsed.data.userId, courseId: parsed.data.courseId },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    res.status(201).json({
      success: true,
      data: { id: enrollment.id, userId: parsed.data.userId, courseId: parsed.data.courseId }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/admin/enrollments - Remove enrollment
const deleteEnrollmentSchema = z.object({
  userId: z.string().uuid(),
  courseId: z.string().min(1).max(100)
});

const updateEnrollmentSchema = deleteEnrollmentSchema.extend({ status: z.enum(['ACTIVE', 'CANCELLED']) });

router.patch('/enrollments', changeEnrollmentStatus);

router.delete('/enrollments', changeEnrollmentStatus);

async function changeEnrollmentStatus(req: AuthRequest, res: Response) {
  try {
    const parsed = updateEnrollmentSchema.safeParse(req.method === 'DELETE' ? { ...req.body, status: 'CANCELLED' } : req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'Invalid request', details: parsed.error.flatten() });
      return;
    }

    const target = await loadUserInOrg(parsed.data.userId, orgOf(req));
    const { course, failure } = target.failure ? { failure: target.failure, course: undefined } : await loadCourseInOrg(parsed.data.courseId, orgOf(req));
    if (failure) {
      res.status(failure.status).json(failure.body);
      return;
    }

    const updated = await lmsDB.updateEnrollmentStatus(parsed.data.userId, course.id, orgOf(req), parsed.data.status);
    if (!updated) {
      res.status(404).json({ success: false, error: 'Enrollment not found' });
      return;
    }

    await systemDB.logAudit({
      actorId: req.user?.userId || 'admin',
      actorEmail: req.user?.email,
      action: 'ENROLLMENT_STATUS_UPDATED',
      entityType: 'enrollment',
      entityId: `${parsed.data.userId}-${parsed.data.courseId}`,
      newValue: parsed.data,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    res.json({ success: true, data: parsed.data, message: 'Enrollment status updated' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
}

// ============================================
// COURSE STATS (for dashboard)
// ============================================

// GET /api/admin/courses/stats - Get course statistics
router.get('/courses/stats', async (req: AuthRequest, res: Response) => {
  try {
    const courses = await lmsDB.getCourses(true, orgOf(req));
    const stats = await lmsDB.getSystemStats(orgOf(req));

    res.json({
      success: true,
      data: {
        totalCourses: courses.length,
        activeCourses: courses.filter((c: any) => c.isPublished !== false).length,
        totalUsers: stats?.totalUsers || 0,
        activeUsers24h: stats?.activeUsers24h || 0,
        enrollments: stats?.totalEnrollments || 0
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admin/email-usage - Daily email delivery count & Brevo quota tracking (platform-wide)
router.get('/email-usage', requireSuperAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const stats = await getEmailUsageStats();
    res.json({ success: true, data: stats });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
