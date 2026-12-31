'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Building2, Palette, Plus, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import { organizationsApi } from '@/services/api';
import { Alert, Badge, Button, Input, Modal } from '@/components/ui/design-system';

type Org = {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  pendingApproval?: boolean;
  logoUrl?: string | null;
  primaryColor?: string | null;
  supportEmail?: string | null;
  userCount?: number;
  courseCount?: number;
  enrollmentCount?: number;
};

export default function AdminOrganizationsPage() {
  const [myOrg, setMyOrg] = useState<Org | null>(null);
  const [branding, setBranding] = useState({ name: '', logoUrl: '', primaryColor: '#2563EB', supportEmail: '' });
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [isSuperAdminView, setIsSuperAdminView] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '',
    slug: '',
    adminName: '',
    adminEmail: '',
    adminPassword: '',
  });

  async function loadAll() {
    setLoading(true);
    setError('');
    try {
      const own = await organizationsApi.getMyOrg();
      if (own?.data) {
        setMyOrg(own.data);
        setBranding({
          name: own.data.name || '',
          logoUrl: own.data.logoUrl || '',
          primaryColor: own.data.primaryColor || '#2563EB',
          supportEmail: own.data.supportEmail || '',
        });
      }
      try {
        const all = await organizationsApi.listAll();
        setOrgs(all?.data || []);
        setIsSuperAdminView(true);
      } catch {
        setIsSuperAdminView(false);
        setOrgs([]);
      }
    } catch (err: any) {
      setError(err?.message || 'Could not load organization settings.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  async function saveBranding(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await organizationsApi.updateMyOrg({
        name: branding.name.trim(),
        logoUrl: branding.logoUrl.trim() || null,
        primaryColor: branding.primaryColor || '#2563EB',
        supportEmail: branding.supportEmail.trim() || null,
      });
      setMyOrg(res.data);
      setNotice('Organization branding updated.');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Failed to update branding.');
    } finally {
      setBusy(false);
    }
  }

  async function createOrg(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await organizationsApi.create({
        name: createForm.name.trim(),
        slug: createForm.slug.trim().toLowerCase(),
        adminName: createForm.adminName.trim(),
        adminEmail: createForm.adminEmail.trim().toLowerCase(),
        adminPassword: createForm.adminPassword,
      });
      setShowCreate(false);
      setCreateForm({ name: '', slug: '', adminName: '', adminEmail: '', adminPassword: '' });
      setNotice('New tenant organization provisioned with its initial admin.');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Failed to create organization.');
    } finally {
      setBusy(false);
    }
  }

  async function toggleStatus(org: Org) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await organizationsApi.setStatus(org.id, !org.isActive);
      setNotice(`${org.name} is now ${!org.isActive ? 'active' : 'suspended'}.`);
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Failed to change organization status.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-page space-y-6">
      <header data-ui-page-header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1>Organizations &amp; Multi-Tenancy</h1>
          <p className="mt-1 text-sm text-slate-500">Manage tenant branding, provisioning, and isolation across organizations.</p>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" disabled={loading} onClick={() => void loadAll()}>
            <RefreshCw className="mr-1.5 size-4" /> Refresh
          </Button>
          {isSuperAdminView && (
            <Button type="button" variant="primary" size="sm" onClick={() => setShowCreate(true)}>
              <Plus className="mr-1.5 size-4" /> New organization
            </Button>
          )}
        </div>
      </header>

      {error && <Alert variant="danger">{error}</Alert>}
      {notice && <Alert variant="success">{notice}</Alert>}

      {/* Current Org Branding */}
      <section className="admin-panel admin-panel-padded space-y-4 border">
        <div className="flex items-center gap-2">
          <Palette className="size-4 text-blue-700" />
          <h2 className="text-base font-semibold text-slate-900">
            Current Organization Branding {myOrg ? `(${myOrg.slug})` : ''}
          </h2>
        </div>
        <form onSubmit={saveBranding} className="grid gap-4 sm:grid-cols-2">
          <Input label="Organization name" required value={branding.name} onChange={e => setBranding({ ...branding, name: e.target.value })} />
          <Input label="Support email" type="email" placeholder="support@yourorg.com" value={branding.supportEmail} onChange={e => setBranding({ ...branding, supportEmail: e.target.value })} />
          <Input label="Logo URL" placeholder="https://..." value={branding.logoUrl} onChange={e => setBranding({ ...branding, logoUrl: e.target.value })} />
          <Input label="Primary brand color" placeholder="#2563EB" value={branding.primaryColor} onChange={e => setBranding({ ...branding, primaryColor: e.target.value })} />
          <div className="sm:col-span-2">
            <Button type="submit" variant="primary" disabled={busy || loading}>
              {busy ? 'Saving…' : 'Save branding'}
            </Button>
          </div>
        </form>
      </section>

      {/* Super Admin Tenant Directory */}
      {isSuperAdminView && (
        <section className="admin-panel overflow-hidden border">
          <div className="flex items-center justify-between border-b border-slate-100 p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <Building2 className="size-4 text-blue-700" />
              <h2 className="text-base font-semibold text-slate-900">All Tenant Organizations ({orgs.length})</h2>
            </div>
            <Badge variant="default"><ShieldCheck className="mr-1 inline size-3" /> Super Admin</Badge>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Organization</th>
                  <th className="px-4 py-3">Slug</th>
                  <th className="px-4 py-3"><Users className="mr-1 inline size-3.5" />Users</th>
                  <th className="px-4 py-3">Courses</th>
                  <th className="px-4 py-3">Enrollments</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orgs.map(org => (
                  <tr key={org.id}>
                    <td className="px-4 py-3 font-semibold text-slate-900">{org.name}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{org.slug}</td>
                    <td className="px-4 py-3 tabular-nums">{org.userCount ?? 0}</td>
                    <td className="px-4 py-3 tabular-nums">{org.courseCount ?? 0}</td>
                    <td className="px-4 py-3 tabular-nums">{org.enrollmentCount ?? 0}</td>
                    <td className="px-4 py-3">
                      <Badge variant={org.pendingApproval ? 'warning' : org.isActive ? 'success' : 'default'}>
                        {org.pendingApproval ? 'Awaiting approval' : org.isActive ? 'Active' : 'Suspended'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {org.id !== 'default-org' && (
                        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void toggleStatus(org)}>
                          {org.pendingApproval ? 'Approve' : org.isActive ? 'Suspend' : 'Activate'}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
                {!loading && orgs.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-slate-500">No organizations found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <Modal open={showCreate} onClose={() => { if (!busy) setShowCreate(false); }} title="Provision new tenant organization">
        <form onSubmit={createOrg} className="space-y-3">
          <Input label="Organization name" required value={createForm.name} onChange={e => {
            const name = e.target.value;
            const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
            setCreateForm({ ...createForm, name, slug: createForm.slug || slug });
          }} />
          <Input label="Slug (lowercase, hyphens)" required value={createForm.slug} onChange={e => setCreateForm({ ...createForm, slug: e.target.value })} />
          <Input label="Initial admin name" required value={createForm.adminName} onChange={e => setCreateForm({ ...createForm, adminName: e.target.value })} />
          <Input label="Initial admin email" type="email" required value={createForm.adminEmail} onChange={e => setCreateForm({ ...createForm, adminEmail: e.target.value })} />
          <Input label="Initial admin password (min 12 chars)" type="password" required minLength={12} value={createForm.adminPassword} onChange={e => setCreateForm({ ...createForm, adminPassword: e.target.value })} />
          <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Creating…' : 'Create organization'}</Button>
        </form>
      </Modal>
    </div>
  );
}
