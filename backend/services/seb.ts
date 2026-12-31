import { createHash, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import { query } from '../config/database';

const hexKey = /^[a-f0-9]{64}$/i;

export function matchesSebRequestHash(url: string, header: string | undefined, keys: string[]) {
  if (!header || !hexKey.test(header)) return false;
  const actual = Buffer.from(header, 'hex');
  return keys.some(key => hexKey.test(key) &&
    timingSafeEqual(actual, createHash('sha256').update(url + key).digest()));
}

export async function verifySebRequest(req: Request, courseId: string, expectedPage?: string) {
  const origin = process.env.SEB_PUBLIC_ORIGIN;
  if (!origin || !req.originalUrl.startsWith('/api/')) return false;
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.origin !== origin) return false;
  const header = req.get('X-SafeExamBrowser-RequestHash');
  const pageHeader = process.env.SEB_ALLOW_PAGE_PROOF === 'true' && expectedPage
    ? req.get('X-NGLMS-SEB-Page-Hash') : undefined;
  if ((!header || !hexKey.test(header)) && (!pageHeader || !hexKey.test(pageHeader))) return false;
  const rows = await query<{ browser_exam_key: string; exam_id: string | null }>(`
    SELECT browser_exam_key, exam_id FROM seb_configs
    WHERE (exam_id = $1 OR exam_id IS NULL) AND center_code IS NULL
      AND is_active AND (valid_from IS NULL OR valid_from <= NOW())
      AND (valid_until IS NULL OR valid_until > NOW())`, [courseId]);
  const scoped = rows.filter(row => row.exam_id === courseId);
  const applicable = scoped.length ? scoped : rows;
  const keys = applicable.map(row => row.browser_exam_key ?? '');
  return matchesSebRequestHash(origin + req.originalUrl, header, keys) ||
    Boolean(expectedPage && matchesSebRequestHash(origin + expectedPage, pageHeader, keys));
}
