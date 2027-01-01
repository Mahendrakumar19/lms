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
    ADD COLUMN IF NOT EXISTS onboarding_pending BOOLEAN NOT NULL DEFAULT false`);
  ready = true;
}
