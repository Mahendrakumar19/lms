import { Router, Response } from 'express';
import { query, queryOne, execute } from '../config/database';
import { authenticate, AuthRequest } from '../middleware/auth';
import { requireAdmin, requireSuperAdmin } from '../middleware/role';
import { orgOf, loadManagedUser } from '../services/tenant';
import { v4 as uuidv4 } from 'uuid';
import { createRecurringCheckout, ensureRecurringBilling, recurringPlan } from '../services/recurringBilling';
import { requireControl } from '../middleware/systemControls';
import { razorpay } from '../services/razorpay';

const router = Router();

export const FEATURE_CATALOG = [
  { key: 'mock_tests', label: 'AI-Proctored Mock Tests', category: 'Exams', description: 'Access to AI-proctored mock exams' },
  { key: 'score_analysis', label: 'Detailed Score & Rank Analysis', category: 'Exams', description: 'In-depth scorecards, percentile & rank insights' },
  { key: 'admit_card', label: 'PDF Admit Card', category: 'Exams', description: 'Downloadable official PDF admit cards' },
  { key: 'unlimited_retakes', label: 'Unlimited Retakes', category: 'Exams', description: 'Retake mock tests without attempt limits' },
  { key: 'mentorship', label: '1-on-1 Faculty Mentorship', category: 'Mentorship', description: 'Personal mentorship & exam strategy sessions' },
  { key: 'courses_access', label: 'Full Video & PDF Access', category: 'Courses', description: 'Stream all video lessons and download PDF notes' },
  { key: 'quizzes', label: 'Self-Paced Quizzes', category: 'Courses', description: 'Practice quizzes and topic assessments' },
  { key: 'certificates', label: 'Verified Certificates', category: 'Courses', description: 'Earn verifiable completion certificates' },
  { key: 'live_workshops', label: 'Weekend Live Workshops', category: 'Courses', description: 'Join live interactive weekend workshops' },
  { key: 'career_coaching', label: 'Career Coaching', category: 'Mentorship', description: 'Resume, portfolio & interview coaching' },
  { key: 'team_dashboard', label: 'Team / HR Dashboard', category: 'Enterprise', description: 'Track team progress & analytics' },
  { key: 'bulk_seats', label: 'Bulk Seat Management', category: 'Enterprise', description: 'Assign and manage multiple learner seats' },
  { key: 'custom_branding', label: 'Custom Branding & SSO', category: 'Enterprise', description: 'White-label portal & single sign-on' },
  { key: 'priority_support', label: 'Priority Support', category: 'Support', description: '24/7 priority support channel' },
  { key: 'exam_conduct', label: 'Exam Conduct Suite', category: 'Exam Conduct', description: 'Create, schedule & conduct isolated proctored exams' },
  { key: 'invigilator_console', label: 'Invigilator & Proctoring Console', category: 'Exam Conduct', description: 'Live invigilation, attendance & violation monitoring' },
  { key: 'test_center_mgmt', label: 'Test Center & Admit Cards', category: 'Exam Conduct', description: 'Manage exam centers, seating & admit cards' },
];

export const AVAILABLE_ROLES = ['STUDENT', 'PROFESSIONAL', 'INSTRUCTOR', 'INVIGILATOR', 'BUSINESS_ADMIN', 'ADMIN'];

const DEFAULT_PLANS = [
  {
    slug: 'single-mock-exam',
    name: 'Single Mock Exam',
    category: 'individuals',
    price: '₹999',
    period: 'per exam',
    badge: null,
    description: 'Ideal for trying one full AI-proctored mock test.',
    assigned_role: 'STUDENT',
    features: ['mock_tests', 'score_analysis', 'admit_card'],
    sort_order: 1,
  },
  {
    slug: 'comprehensive-pack',
    name: 'Comprehensive Pack',
    category: 'individuals',
    price: '₹2,499',
    period: 'for 5 exams',
    badge: 'Most Popular',
    description: 'Best for serious JEE, NEET, GATE & UPSC aspirants.',
    assigned_role: 'STUDENT',
    features: ['mock_tests', 'score_analysis', 'admit_card', 'unlimited_retakes'],
    sort_order: 2,
  },
  {
    slug: 'premium-pack',
    name: 'Premium Pack',
    category: 'individuals',
    price: '₹4,999',
    period: 'for 10 exams',
    badge: null,
    description: 'Complete exam prep with personal mentorship.',
    assigned_role: 'STUDENT',
    features: ['mock_tests', 'score_analysis', 'admit_card', 'unlimited_retakes', 'mentorship', 'priority_support'],
    sort_order: 3,
  },
  {
    slug: 'starter-track',
    name: 'Starter Track',
    category: 'professionals',
    price: '₹1,499',
    period: 'per course',
    badge: null,
    description: 'Self-paced skill building with a verified certificate.',
    assigned_role: 'PROFESSIONAL',
    features: ['courses_access', 'quizzes', 'certificates'],
    sort_order: 4,
  },
  {
    slug: 'pro-annual-pass',
    name: 'Pro Annual Pass',
    category: 'professionals',
    price: '₹9,999',
    period: 'per year',
    badge: 'Best Value',
    description: 'Unlimited access to all career courses & certificates.',
    assigned_role: 'PROFESSIONAL',
    features: ['courses_access', 'quizzes', 'certificates', 'live_workshops', 'career_coaching'],
    sort_order: 5,
  },
  {
    slug: 'executive-coaching',
    name: 'Executive Coaching',
    category: 'professionals',
    price: '₹24,999',
    period: 'per quarter',
    badge: null,
    description: '1-on-1 mentorship, portfolio review, and job prep.',
    assigned_role: 'PROFESSIONAL',
    features: ['courses_access', 'quizzes', 'certificates', 'live_workshops', 'career_coaching', 'mentorship', 'priority_support'],
    sort_order: 6,
  },
  {
    slug: 'team-starter',
    name: 'Team Starter',
    category: 'business',
    price: '₹49,999',
    period: 'up to 25 seats / yr',
    badge: null,
    description: 'Upskill small engineering or operations teams.',
    assigned_role: 'BUSINESS_ADMIN',
    features: ['courses_access', 'quizzes', 'certificates', 'team_dashboard', 'bulk_seats'],
    sort_order: 7,
  },
  {
    slug: 'enterprise-lms',
    name: 'Enterprise LMS',
    category: 'business',
    price: 'Custom',
    period: '100+ seats',
    badge: 'Enterprise',
    description: 'Dedicated LMS, SSO, custom branding, and APIs.',
    assigned_role: 'BUSINESS_ADMIN',
    features: ['courses_access', 'quizzes', 'certificates', 'team_dashboard', 'bulk_seats', 'custom_branding', 'priority_support'],
    sort_order: 8,
  },
  {
    slug: 'university-campus',
    name: 'University / Campus',
    category: 'business',
    price: 'Custom',
    period: 'institution-wide',
    badge: null,
    description: 'Full exam + LMS suite for colleges and universities.',
    assigned_role: 'BUSINESS_ADMIN',
    features: ['mock_tests', 'score_analysis', 'admit_card', 'courses_access', 'quizzes', 'certificates', 'team_dashboard', 'bulk_seats', 'custom_branding'],
    sort_order: 9,
  },
  {
    slug: 'exam-conduct-starter',
    name: 'Exam Conduct Starter',
    category: 'business',
    price: '₹14,999',
    period: 'up to 500 candidates',
    badge: 'Exam Conduct',
    description: 'Isolated exam conduct system with AI proctoring & admit cards.',
    assigned_role: 'INVIGILATOR',
    features: ['exam_conduct', 'admit_card', 'score_analysis', 'invigilator_console'],
    sort_order: 10,
  },
  {
    slug: 'exam-conduct-pro',
    name: 'Exam Conduct Pro',
    category: 'business',
    price: '₹39,999',
    period: 'up to 5,000 candidates',
    badge: 'Exam Suite',
    description: 'Full isolated exam conduct, test centers, invigilators & live monitoring.',
    assigned_role: 'INVIGILATOR',
    features: ['exam_conduct', 'mock_tests', 'score_analysis', 'admit_card', 'invigilator_console', 'test_center_mgmt', 'priority_support'],
    sort_order: 11,
  },
  {
    slug: 'exam-conduct-enterprise',
    name: 'National Exam Conduct',
    category: 'business',
    price: 'Custom',
    period: 'unlimited candidates',
    badge: 'Isolated',
    description: 'Dedicated high-scale isolated exam conduct infrastructure with SSO.',
    assigned_role: 'ADMIN',
    features: ['exam_conduct', 'mock_tests', 'score_analysis', 'admit_card', 'invigilator_console', 'test_center_mgmt', 'custom_branding', 'priority_support'],
    sort_order: 12,
  },
];

let tablesEnsured = false;

async function ensurePlanTables(): Promise<void> {
  if (tablesEnsured) return;

  await execute(`
    CREATE TABLE IF NOT EXISTS access_plans (
      id VARCHAR(64) PRIMARY KEY,
      slug VARCHAR(120) UNIQUE NOT NULL,
      name VARCHAR(160) NOT NULL,
      category VARCHAR(60) NOT NULL DEFAULT 'individuals',
      price VARCHAR(60) NOT NULL DEFAULT '₹0',
      period VARCHAR(80) NOT NULL DEFAULT 'per month',
      badge VARCHAR(80),
      description TEXT,
      assigned_role VARCHAR(60) NOT NULL DEFAULT 'STUDENT',
      features JSONB NOT NULL DEFAULT '[]'::jsonb,
      is_active BOOLEAN NOT NULL DEFAULT true,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await execute(`
    CREATE TABLE IF NOT EXISTS user_plan_access (
      user_id VARCHAR(64) PRIMARY KEY,
      plan_id VARCHAR(64) REFERENCES access_plans(id) ON DELETE SET NULL,
      custom_features JSONB NOT NULL DEFAULT '[]'::jsonb,
      updated_by VARCHAR(64),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  for (const p of DEFAULT_PLANS) {
    await execute(
      `INSERT INTO access_plans (id, slug, name, category, price, period, badge, description, assigned_role, features, is_active, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, true, $11)
       ON CONFLICT (slug) DO NOTHING`,
      [
        uuidv4(),
        p.slug,
        p.name,
        p.category,
        p.price,
        p.period,
        p.badge,
        p.description,
        p.assigned_role,
        JSON.stringify(p.features),
        p.sort_order,
      ]
    );
  }

  tablesEnsured = true;
}

// Roles an admin can assign in the plans screen, as stored in users.role (what requireRole compares with).
const STORED_ROLES: Record<string, string> = {
  STUDENT: 'student', PROFESSIONAL: 'PROFESSIONAL', BUSINESS_ADMIN: 'BUSINESS_ADMIN',
  INSTRUCTOR: 'faculty', FACULTY: 'faculty', INVIGILATOR: 'invigilator', ADMIN: 'admin',
};

// Choosing a plan is self-service, so it may only move a learner between the learner roles. Plans whose
// role carries authority (ADMIN, INVIGILATOR, ...) need an admin to assign that role.
async function applySelfServiceRole(req: AuthRequest, planRole: string): Promise<string> {
  if (req.user!.role !== 'student' || !['STUDENT', 'PROFESSIONAL'].includes(planRole)) return req.user!.role;
  await execute(`UPDATE users SET role = $1, updated_at = NOW() WHERE id = $2`, [STORED_ROLES[planRole], req.user!.userId]);
  return planRole;
}

// Public: Get all active plans and feature catalog
router.get('/', async (_req, res: Response) => {
  try {
    await ensurePlanTables();
    const plans = await query(
      `SELECT id, slug, name, category, price, period, badge, description, assigned_role as "assignedRole",
              features, is_active as "isActive", sort_order as "sortOrder"
       FROM access_plans
       WHERE is_active = true
       ORDER BY sort_order ASC, created_at ASC`
    );
    res.json({ success: true, data: { plans: plans.map(plan => ({ ...plan, recurring: Boolean(recurringPlan(plan.slug)) })), featureCatalog: FEATURE_CATALOG } });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to fetch plans' });
  }
});

// Authenticated: Get current user's role, plan, and resolved permissions
router.get('/my-access', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    await ensurePlanTables();
    const userId = req.user!.userId;
    const userRow = await queryOne<any>(
      `SELECT id, email, full_name as "fullName", role FROM users WHERE id = $1`,
      [userId]
    );
    await ensureRecurringBilling();
    const subscription = await queryOne(`SELECT plan_id, status, paid_until AS "paidUntil", provider_id IS NOT NULL AS "hasProvider", cancel_requested AS "cancelRequested"
      FROM recurring_subscriptions WHERE user_id = $1 AND organization_id = $2 AND status <> 'rejected'
      ORDER BY (paid_until > NOW()) DESC NULLS LAST, created_at DESC LIMIT 1`, [userId, orgOf(req)]);
    const accessRow = await queryOne<any>(
      `SELECT ap.id as "planId", upa.custom_features as "customFeatures",
              ap.name as "planName", ap.slug as "planSlug", ap.category as "planCategory",
              ap.assigned_role as "planRole", ap.features as "planFeatures"
       FROM (SELECT $1::text AS user_id) AS member
       LEFT JOIN user_plan_access upa ON upa.user_id = member.user_id
       LEFT JOIN access_plans ap ON ap.id = COALESCE($2::text, upa.plan_id)`,
      [userId, subscription?.paidUntil && new Date(subscription.paidUntil).getTime() > Date.now() ? subscription.plan_id : null]
    );

    const planFeatures: string[] = Array.isArray(accessRow?.planFeatures) ? accessRow.planFeatures : [];
    const customFeatures: string[] = Array.isArray(accessRow?.customFeatures) ? accessRow.customFeatures : [];
    const effectiveFeatures = Array.from(new Set([...planFeatures, ...customFeatures]));

    res.json({
      success: true,
      data: {
        user: userRow,
        subscription,
        plan: accessRow?.planId
          ? {
              id: accessRow.planId,
              name: accessRow.planName,
              slug: accessRow.planSlug,
              category: accessRow.planCategory,
              assignedRole: accessRow.planRole,
              features: planFeatures,
            }
          : null,
        customFeatures,
        effectiveFeatures,
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to fetch user access' });
  }
});

// Authenticated: User selects a plan and custom options ("kya kya chahiye")
router.post('/select', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    await ensurePlanTables();
    const userId = req.user!.userId;
    const { planId, planSlug, customFeatures } = req.body;

    const plan = await queryOne<any>(
      `SELECT id, name, price, assigned_role as "assignedRole", features
       FROM access_plans
       WHERE (id = $1 OR slug = $2) AND is_active = true
       LIMIT 1`,
      [planId || '', planSlug || '']
    );

    if (!plan) {
      res.status(404).json({ success: false, message: 'Selected plan not found' });
      return;
    }
    if (!/^(?:₹\s*)?0(?:\.0+)?$/.test(String(plan.price).trim())) {
      res.status(409).json({ success: false, error: 'This plan requires verified billing or administrator activation.', code: 'PLAN_BILLING_REQUIRED' });
      return;
    }

    const availableFeatures = new Set(Array.isArray(plan.features) ? plan.features : []);
    const sanitizedCustom = Array.isArray(customFeatures) ? customFeatures.filter(feature => availableFeatures.has(feature)) : [];

    await execute(
      `INSERT INTO user_plan_access (user_id, plan_id, custom_features, updated_by, updated_at)
       VALUES ($1, $2, $3::jsonb, $1, NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         plan_id = EXCLUDED.plan_id,
         custom_features = EXCLUDED.custom_features,
         updated_by = EXCLUDED.updated_by,
         updated_at = NOW()`,
      [userId, plan.id, JSON.stringify(sanitizedCustom)]
    );

    const assignedRole = await applySelfServiceRole(req, plan.assignedRole);

    const planFeatures: string[] = Array.isArray(plan.features) ? plan.features : [];
    const effectiveFeatures = Array.from(new Set([...planFeatures, ...sanitizedCustom]));

    res.json({
      success: true,
      message: `Plan "${plan.name}" activated`,
      data: {
        planId: plan.id,
        planName: plan.name,
        assignedRole,
        effectiveFeatures,
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to select plan' });
  }
});

// Admin: Get all plans (including inactive), feature catalog & roles
router.get('/admin/all', authenticate, requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    await ensurePlanTables();
    const plans = await query(
      `SELECT id, slug, name, category, price, period, badge, description, assigned_role as "assignedRole",
              features, is_active as "isActive", sort_order as "sortOrder", created_at as "createdAt"
       FROM access_plans
       ORDER BY sort_order ASC, created_at ASC`
    );
    res.json({
      success: true,
      data: {
        plans,
        featureCatalog: FEATURE_CATALOG,
        availableRoles: AVAILABLE_ROLES,
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to load admin plans' });
  }
});

// Admin: Create a new plan
router.post('/admin', authenticate, requireSuperAdmin, async (req: AuthRequest, res: Response) => {
  try {
    await ensurePlanTables();
    const { name, slug, category, price, period, badge, description, assignedRole, features, isActive, sortOrder } = req.body;
    if (!name) {
      res.status(400).json({ success: false, message: 'Plan name is required' });
      return;
    }

    const id = uuidv4();
    const finalSlug = (slug || name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    const created = await queryOne(
      `INSERT INTO access_plans (id, slug, name, category, price, period, badge, description, assigned_role, features, is_active, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12)
       RETURNING id, slug, name, category, price, period, badge, description, assigned_role as "assignedRole",
                 features, is_active as "isActive", sort_order as "sortOrder"`,
      [
        id,
        finalSlug,
        name,
        category || 'individuals',
        price || '₹0',
        period || 'per month',
        badge || null,
        description || '',
        assignedRole || 'STUDENT',
        JSON.stringify(Array.isArray(features) ? features : []),
        isActive !== undefined ? Boolean(isActive) : true,
        typeof sortOrder === 'number' ? sortOrder : 99,
      ]
    );
    res.status(201).json({ success: true, data: created });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to create plan' });
  }
});

// Admin: Update a plan
router.put('/admin/:id', authenticate, requireSuperAdmin, async (req: AuthRequest, res: Response) => {
  try {
    await ensurePlanTables();
    const { id } = req.params;
    const { name, category, price, period, badge, description, assignedRole, features, isActive, sortOrder } = req.body;

    const updated = await queryOne(
      `UPDATE access_plans
       SET name = COALESCE($1, name),
           category = COALESCE($2, category),
           price = COALESCE($3, price),
           period = COALESCE($4, period),
           badge = $5,
           description = COALESCE($6, description),
           assigned_role = COALESCE($7, assigned_role),
           features = COALESCE($8::jsonb, features),
           is_active = COALESCE($9, is_active),
           sort_order = COALESCE($10, sort_order),
           updated_at = NOW()
       WHERE id = $11
       RETURNING id, slug, name, category, price, period, badge, description, assigned_role as "assignedRole",
                 features, is_active as "isActive", sort_order as "sortOrder"`,
      [
        name ?? null,
        category ?? null,
        price ?? null,
        period ?? null,
        badge !== undefined ? badge : null,
        description ?? null,
        assignedRole ?? null,
        Array.isArray(features) ? JSON.stringify(features) : null,
        isActive !== undefined ? Boolean(isActive) : null,
        typeof sortOrder === 'number' ? sortOrder : null,
        id,
      ]
    );

    if (!updated) {
      res.status(404).json({ success: false, message: 'Plan not found' });
      return;
    }
    res.json({ success: true, data: updated });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to update plan' });
  }
});

// Admin: Delete a plan
router.delete('/admin/:id', authenticate, requireSuperAdmin, async (req: AuthRequest, res: Response) => {
  try {
    await ensurePlanTables();
    await execute(`DELETE FROM access_plans WHERE id = $1`, [req.params.id]);
    res.json({ success: true, message: 'Plan deleted' });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to delete plan' });
  }
});

// Admin: List users with their role, assigned plan, and custom feature permissions
router.get('/admin/users', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    await ensurePlanTables();
    const users = await query(
      `SELECT u.id, u.full_name as "fullName", u.email, u.role, u.is_active as "isActive",
              upa.plan_id as "planId", ap.name as "planName",
              COALESCE(upa.custom_features, '[]'::jsonb) as "customFeatures"
       FROM users u
       LEFT JOIN user_plan_access upa ON u.id = upa.user_id
       LEFT JOIN access_plans ap ON upa.plan_id = ap.id
       WHERE COALESCE(u.organization_id, 'default-org') = $1
       ORDER BY u.created_at DESC
       LIMIT 200`,
      [orgOf(req)]
    );
    res.json({ success: true, data: users });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to fetch user access list' });
  }
});

// Admin: Update a user's role, plan, and custom feature permissions
router.put('/admin/users/:userId', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    await ensurePlanTables();
    const { userId } = req.params;
    const { role, planId, customFeatures } = req.body;

    const { failure } = await loadManagedUser(req, String(userId));
    if (failure) {
      res.status(failure.status).json({ ...failure.body, message: failure.body.error });
      return;
    }
    const storedRole = role ? STORED_ROLES[String(role).toUpperCase()] : undefined;
    if (role && !storedRole) {
      res.status(400).json({ success: false, message: 'Invalid role' });
      return;
    }
    if (storedRole) {
      await execute(`UPDATE users SET role = $1, updated_at = NOW() WHERE id = $2`, [storedRole, userId]);
    }

    const sanitizedCustom = Array.isArray(customFeatures)
      ? customFeatures.filter((f: any) => typeof f === 'string')
      : [];

    await execute(
      `INSERT INTO user_plan_access (user_id, plan_id, custom_features, updated_by, updated_at)
       VALUES ($1, $2, $3::jsonb, $4, NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         plan_id = $2,
         custom_features = $3::jsonb,
         updated_by = $4,
         updated_at = NOW()`,
      [userId, planId || null, JSON.stringify(sanitizedCustom), req.user!.userId]
    );

    res.json({ success: true, message: 'User role & plan access updated' });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Failed to update user access' });
  }
});

// Free plans can activate immediately. Paid plans require confirmed billing.
router.post('/checkout', authenticate, requireControl('payments'), async (req: AuthRequest, res: Response) => {
  try {
    await ensurePlanTables();
    const userId = req.user!.userId;
    const { planId, planSlug, paymentMethod } = req.body || {};

    const plan = await queryOne<any>(
      `SELECT id, slug, name, price, assigned_role as "assignedRole", features
       FROM access_plans
       WHERE (id = $1 OR slug = $2) AND is_active = true
       LIMIT 1`,
      [planId || '', planSlug || '']
    );

    if (!plan) {
      res.status(404).json({ success: false, message: 'Plan not found' });
      return;
    }
    if (!/^(?:₹\s*)?0(?:\.0+)?$/.test(String(plan.price).trim())) {
      const providerPlan = recurringPlan(plan.slug);
      if (!providerPlan) {
        res.status(409).json({ success: false, error: 'Online billing is unavailable for this plan.', code: 'PLAN_BILLING_REQUIRED' });
        return;
      }
      const checkoutUrl = await createRecurringCheckout(orgOf(req), userId, plan.id, plan.price, providerPlan);
      if (!checkoutUrl) {
        res.status(409).json({ success: false, error: 'A subscription is already active or awaiting confirmation.' });
        return;
      }
      res.json({ success: true, data: { checkoutUrl } });
      return;
    }

    await execute(
      `INSERT INTO user_plan_access (user_id, plan_id, custom_features, updated_by, updated_at)
       VALUES ($1, $2, '[]'::jsonb, $1, NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         plan_id = EXCLUDED.plan_id,
         updated_by = EXCLUDED.updated_by,
         updated_at = NOW()`,
      [userId, plan.id]
    );

    const assignedRole = await applySelfServiceRole(req, plan.assignedRole);

    res.json({
      success: true,
      message: `Checkout complete! "${plan.name}" is now active.`,
      data: {
        transactionId: `TXN-${Date.now().toString(36).toUpperCase()}`,
        paymentMethod: paymentMethod || 'online',
        planId: plan.id,
        planName: plan.name,
        assignedRole,
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Checkout failed' });
  }
});

router.post('/subscription/cancel', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    await ensureRecurringBilling();
    const subscription = await queryOne(`SELECT id, provider_id, cancel_requested FROM recurring_subscriptions
      WHERE user_id = $1 AND organization_id = $2 AND provider_id IS NOT NULL
        AND status IN ('created', 'authenticated', 'active', 'pending', 'halted', 'paused')`,
    [req.user!.userId, orgOf(req)]);
    if (!subscription) {
      res.status(404).json({ success: false, error: 'No subscription is available to cancel.' });
      return;
    }
    if (!subscription.cancel_requested) {
      await razorpay.subscriptions.cancel(subscription.provider_id, true);
      await execute('UPDATE recurring_subscriptions SET cancel_requested = true WHERE id = $1', [subscription.id]);
    }
    res.json({ success: true });
  } catch {
    res.status(502).json({ success: false, error: 'Could not confirm the cancellation with Razorpay.' });
  }
});

export default router;
