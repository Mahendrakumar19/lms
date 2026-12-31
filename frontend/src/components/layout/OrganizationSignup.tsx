'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import SiteHeader from '@/components/layout/SiteHeader';
import SiteFooter from '@/components/layout/SiteFooter';
import { Alert, Button, Card, Input } from '@/components/ui/design-system';
import { lmsApi } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';

export default function OrganizationSignup({ kind }: { kind: 'business' | 'institution' }) {
  const router = useRouter();
  const setAuth = useAuthStore(state => state.setAuth);
  const [submitting, setSubmitting] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const institution = kind === 'institution';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const form = new FormData(event.currentTarget);
    setSubmitting(true);
    setError('');
    try {
      const { data } = await lmsApi.registerOrganization({
        kind,
        organizationName: String(form.get('organizationName')),
        slug: String(form.get('slug')),
        adminName: String(form.get('adminName')),
        adminEmail: String(form.get('adminEmail')),
        adminPassword: String(form.get('adminPassword')),
      });
      if (data.pendingApproval) {
        setPending(true);
        return;
      }
      setAuth(data.user, data.accessToken);
      router.replace('/admin/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit organization registration.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <SiteHeader activeAudience={institution ? 'universities' : 'businesses'} />
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 py-10 sm:py-14">
        <Card className="space-y-5">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">{institution ? 'Register an institution' : 'Create a business workspace'}</h1>
            <p className="mt-2 text-sm text-slate-600">
              {institution ? 'A platform administrator must approve your institution before you can sign in.' : 'Set up your organization and its first administrator account.'}
            </p>
          </div>
          {pending ? (
            <Alert variant="success" title="Registration submitted">Your institution is awaiting platform approval.</Alert>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              {error && <Alert variant="danger">{error}</Alert>}
              <Input id="organization-name" name="organizationName" label={institution ? 'Institution name' : 'Business name'} autoComplete="organization" required minLength={2} maxLength={160} />
              <Input id="organization-slug" name="slug" label="Workspace slug" placeholder="acme-learning" pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={120} required helperText="Use lowercase letters, numbers, and hyphens." />
              <Input id="organization-admin-name" name="adminName" label="Administrator name" autoComplete="name" required minLength={2} maxLength={100} />
              <Input id="organization-admin-email" name="adminEmail" label="Administrator email" type="email" autoComplete="email" maxLength={150} required />
              <Input id="organization-admin-password" name="adminPassword" label="Password" type="password" autoComplete="new-password" minLength={8} maxLength={72} required />
              <Button type="submit" loading={submitting} fullWidth>{institution ? 'Request approval' : 'Create workspace'}</Button>
            </form>
          )}
          <Link href="/admin" className="inline-block text-sm font-semibold text-indigo-700 hover:underline">Admin sign in</Link>
        </Card>
      </main>
      <SiteFooter />
    </div>
  );
}
