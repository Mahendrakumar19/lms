import type { RequestHandler } from 'express';
import { systemDB } from '../dbPostgres';

export const systemControls = {
  registration: { key: 'registration.enabled', label: 'Public registration', description: 'Allow new student accounts and organization signup requests.', initial: true },
  exams: { key: 'exam.enabled', label: 'New exam starts', description: 'Allow new scheduled exam attempts. Existing live attempts can resume and submit.', initial: true },
  payments: { key: 'payments.enabled', label: 'Course checkout', description: 'Allow new Razorpay orders through Payments. Existing orders can settle or be refunded.', initial: true },
  admissions: { key: 'admission.forms_open', label: 'Admission applications', description: 'Allow applicants to start and submit forms.', initial: true },
  maintenance: { key: 'maintenance.mode', label: 'Portal maintenance banner', description: 'Show the maintenance screen on the public portal. Admin access and active live exam pages remain available.', initial: false },
};

export function controlEnabled(value: unknown, fallback: boolean) {
  return value === true || value === 'true' ? true : value === false || value === 'false' ? false : fallback;
}

export function requireControl(feature: 'registration' | 'exams' | 'payments' | 'admissions'): RequestHandler {
  return async (_req, res, next) => {
    try {
      const control = systemControls[feature];
      if (!controlEnabled(await systemDB.getSettingValue(control.key), control.initial)) {
        res.status(503).json({ success: false, code: 'FEATURE_PAUSED', error: `${control.label} is temporarily paused.` });
        return;
      }
      next();
    } catch (error) { next(error); }
  };
}
