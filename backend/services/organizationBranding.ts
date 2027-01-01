import { execute } from '../config/database';

let ready = false;

export async function ensureOrgBrandingColumns() {
  if (ready) return;
  await execute(`ALTER TABLE organizations
    ADD COLUMN IF NOT EXISTS logo_url TEXT,
    ADD COLUMN IF NOT EXISTS primary_color VARCHAR(20) DEFAULT '#2563EB',
    ADD COLUMN IF NOT EXISTS theme_preset VARCHAR(32) DEFAULT 'midnight',
    ADD COLUMN IF NOT EXISTS support_email VARCHAR(150),
    ADD COLUMN IF NOT EXISTS portal_cms JSONB DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS join_code VARCHAR(32),
    ADD COLUMN IF NOT EXISTS subscription_plan VARCHAR(40) DEFAULT 'free',
    ADD COLUMN IF NOT EXISTS subscription_status VARCHAR(32) DEFAULT 'active',
    ADD COLUMN IF NOT EXISTS subscription_started_at TIMESTAMP DEFAULT NOW(),
    ADD COLUMN IF NOT EXISTS subscription_ends_at TIMESTAMP,
    ADD COLUMN IF NOT EXISTS max_students INT DEFAULT 100,
    ADD COLUMN IF NOT EXISTS max_courses INT DEFAULT 10,
    ADD COLUMN IF NOT EXISTS allowed_features JSONB DEFAULT '["courses","exams","certificates","portal","uploads"]'::jsonb,
    ADD COLUMN IF NOT EXISTS onboarding_pending BOOLEAN NOT NULL DEFAULT false`);
  ready = true;
}
