'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Building2, Copy, ExternalLink, Globe, Palette, Plus, RefreshCw, ShieldCheck, Upload, Users } from 'lucide-react';
import { organizationsApi, uploadsApi } from '@/services/api';
import { Alert, Badge, Button, Input, Modal, Textarea } from '@/components/ui/design-system';

const ACCENT_PRESETS = [
  { name: 'Royal Blue', hex: '#2563EB' },
  { name: 'Indigo', hex: '#4F46E5' },
  { name: 'Emerald', hex: '#059669' },
  { name: 'Orange', hex: '#EA580C' },
  { name: 'Rose', hex: '#E11D48' },
  { name: 'Violet', hex: '#7C3AED' },
  { name: 'Cyan', hex: '#0891B2' },
  { name: 'Amber', hex: '#D97706' },
];

const THEME_OPTIONS = [
  { value: 'midnight', label: 'Midnight Slate (Navy + Royal Blue)', defaultColor: '#2563EB', sidebar: '#131835', bg: '#f8fafc' },
  { value: 'aurora', label: 'Aurora Emerald (Deep Teal + Emerald)', defaultColor: '#059669', sidebar: '#062c28', bg: '#f0fdf9' },
  { value: 'sunset', label: 'Sunset Executive (Espresso + Orange)', defaultColor: '#EA580C', sidebar: '#271713', bg: '#fff7ed' },
] as const;

function broadcastBranding(patch: { name?: string; slug?: string; logoUrl?: string | null; primaryColor?: string; themePreset?: 'midnight' | 'aurora' | 'sunset' }) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('org-branding-updated', { detail: patch }));
  }
}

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
  studentCount?: number;
  courseCount?: number;
  enrollmentCount?: number;
  joinCode?: string | null;
  subscriptionPlan?: string;
  subscriptionStatus?: string;
  subscriptionStartedAt?: string | null;
  subscriptionEndsAt?: string | null;
  maxStudents?: number;
  maxCourses?: number;
  allowedFeatures?: string[];
};

export default function AdminOrganizationsPage() {
  const [myOrg, setMyOrg] = useState<Org | null>(null);
  const [branding, setBranding] = useState({ name: '', slug: '', logoUrl: '', primaryColor: '#2563EB', themePreset: 'midnight' as 'midnight' | 'aurora' | 'sunset', supportEmail: '' });
  const [cms, setCms] = useState({
    announcement: '',
    heroBadge: 'Official Learning & Exam Portal',
    heroTitle: '',
    heroSubtitle: '',
    ctaText: 'Join now',
    aboutTitle: '',
    aboutText: '',
    footerTagline: '',
    contactPhone: '',
    instagram: '',
    youtube: '',
    linkedin: '',
    website: '',
  });
  const [headerLinks, setHeaderLinks] = useState<{ label: string; href: string }[]>([
    { label: 'Courses', href: '#courses' },
    { label: 'Exams', href: '/exams' },
    { label: 'About', href: '#about' },
  ]);
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [isSuperAdminView, setIsSuperAdminView] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [subModalOrg, setSubModalOrg] = useState<Org | null>(null);
  const [subForm, setSubForm] = useState({
    subscriptionPlan: 'free' as 'free' | 'starter' | 'pro' | 'enterprise',
    subscriptionStatus: 'active' as 'active' | 'trial' | 'expired' | 'suspended',
    subscriptionStartedAt: '',
    subscriptionEndsAt: '',
    maxStudents: 100,
    maxCourses: 10,
    allowedFeatures: ['courses', 'exams', 'certificates', 'portal', 'uploads'],
  });
  const FEATURE_OPTIONS = ['courses', 'exams', 'certificates', 'portal', 'uploads', 'live_classes', 'integrations', 'byok'];

  function openSubModal(org: Org) {
    setSubModalOrg(org);
    setSubForm({
      subscriptionPlan: (org.subscriptionPlan as any) || 'free',
      subscriptionStatus: (org.subscriptionStatus as any) || 'active',
      subscriptionStartedAt: org.subscriptionStartedAt ? org.subscriptionStartedAt.slice(0, 10) : '',
      subscriptionEndsAt: org.subscriptionEndsAt ? org.subscriptionEndsAt.slice(0, 10) : '',
      maxStudents: Number(org.maxStudents ?? 100),
      maxCourses: Number(org.maxCourses ?? 10),
      allowedFeatures: Array.isArray(org.allowedFeatures) ? org.allowedFeatures : ['courses', 'exams', 'certificates', 'portal', 'uploads'],
    });
  }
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
          slug: own.data.slug || '',
          logoUrl: own.data.logoUrl || '',
          primaryColor: own.data.primaryColor || '#2563EB',
          themePreset: own.data.themePreset || 'midnight',
          supportEmail: own.data.supportEmail || '',
        });
        const pc = own.data.portalCms || {};
        setCms({
          announcement: pc.announcement || '',
          heroBadge: pc.heroBadge || 'Official Learning & Exam Portal',
          heroTitle: pc.heroTitle || '',
          heroSubtitle: pc.heroSubtitle || '',
          ctaText: pc.ctaText || 'Join now',
          aboutTitle: pc.aboutTitle || '',
          aboutText: pc.aboutText || '',
          footerTagline: pc.footerTagline || '',
          contactPhone: pc.contactPhone || '',
          instagram: pc.socialLinks?.instagram || '',
          youtube: pc.socialLinks?.youtube || '',
          linkedin: pc.socialLinks?.linkedin || '',
          website: pc.socialLinks?.website || '',
        });
        if (Array.isArray(pc.headerLinks) && pc.headerLinks.length > 0) {
          setHeaderLinks(pc.headerLinks);
        }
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
        slug: myOrg?.id === 'default-org' ? undefined : (branding.slug.trim().toLowerCase() || undefined),
        logoUrl: branding.logoUrl.trim() || null,
        primaryColor: branding.primaryColor || '#2563EB',
        themePreset: branding.themePreset,
        supportEmail: branding.supportEmail.trim() || null,
        portalCms: {
          announcement: cms.announcement.trim(),
          heroBadge: cms.heroBadge.trim(),
          heroTitle: cms.heroTitle.trim(),
          heroSubtitle: cms.heroSubtitle.trim(),
          ctaText: cms.ctaText.trim(),
          aboutTitle: cms.aboutTitle.trim(),
          aboutText: cms.aboutText.trim(),
          headerLinks: headerLinks.filter(l => l.label.trim() && l.href.trim()).slice(0, 6),
          footerTagline: cms.footerTagline.trim(),
          contactPhone: cms.contactPhone.trim(),
          socialLinks: {
            instagram: cms.instagram.trim(),
            youtube: cms.youtube.trim(),
            linkedin: cms.linkedin.trim(),
            website: cms.website.trim(),
          },
        },
      });
      setMyOrg(res.data);
      broadcastBranding({
        name: res.data.name,
        slug: res.data.slug,
        logoUrl: res.data.logoUrl,
        primaryColor: res.data.primaryColor,
        themePreset: res.data.themePreset,
      });
      setNotice('Organization branding saved & applied live.');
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

      {/* Shareable Private Tenant Portal URL + Org Join Code */}
      {myOrg && (
        <section className="admin-panel grid gap-4 border p-4 md:grid-cols-2" style={{ borderLeft: `4px solid ${branding.primaryColor || '#2563EB'}` }}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Private Tenant Portal URL</p>
              <p className="mt-0.5 truncate font-mono text-sm font-semibold text-slate-900">
                {typeof window !== 'undefined' ? window.location.origin : ''}/org/{myOrg.slug}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => {
                const url = `${window.location.origin}/org/${myOrg.slug}`;
                void navigator.clipboard.writeText(url);
                setNotice('Tenant portal URL copied.');
              }}>
                <Copy className="mr-1.5 size-3.5" /> Copy URL
              </Button>
              <a
                href={`/org/${encodeURIComponent(myOrg.slug)}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center rounded-lg px-3 py-1.5 text-xs font-semibold text-white"
                style={{ backgroundColor: branding.primaryColor || '#2563EB' }}
              >
                Open portal <ExternalLink className="ml-1.5 size-3.5" />
              </a>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3 md:border-l md:border-t-0 md:pl-4 md:pt-0">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Organization Join Code (for Students)</p>
              <p className="mt-0.5 font-mono text-lg font-extrabold tracking-wider text-slate-900">
                {myOrg.joinCode || '—'}
              </p>
            </div>
            <div className="flex gap-2">
              {myOrg.joinCode && (
                <Button type="button" variant="outline" size="sm" onClick={() => {
                  const invite = `${window.location.origin}/auth/register/individual?org=${encodeURIComponent(myOrg.slug)}&code=${encodeURIComponent(myOrg.joinCode!)}`;
                  void navigator.clipboard.writeText(invite);
                  setNotice('Invite signup link with join code copied!');
                }}>
                  <Copy className="mr-1.5 size-3.5" /> Copy invite
                </Button>
              )}
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={async () => {
                setBusy(true);
                setError('');
                try {
                  const res = await organizationsApi.rotateJoinCode();
                  setMyOrg({ ...myOrg, joinCode: res.data.joinCode });
                  setNotice(`New join code generated: ${res.data.joinCode}`);
                } catch (err: any) {
                  setError(err?.message || 'Failed to rotate join code.');
                } finally {
                  setBusy(false);
                }
              }}>
                <RefreshCw className="mr-1.5 size-3.5" /> Rotate
              </Button>
            </div>
          </div>
        </section>
      )}

      {/* Current Org Subscription & Usage Card */}
      {myOrg && (
        <section className="admin-panel admin-panel-padded space-y-4 border">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Subscription &amp; Feature Access</p>
              <h2 className="mt-0.5 text-lg font-bold capitalize text-slate-900">
                {myOrg.subscriptionPlan || 'free'} Plan
              </h2>
            </div>
            <Badge variant={myOrg.subscriptionStatus === 'active' || myOrg.subscriptionStatus === 'trial' ? 'success' : 'default'}>
              {(myOrg.subscriptionStatus || 'active').toUpperCase()}
            </Badge>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Started On</p>
              <p className="mt-1 text-sm font-bold text-slate-900">
                {myOrg.subscriptionStartedAt ? new Date(myOrg.subscriptionStartedAt).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : '—'}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Valid Until</p>
              <p className="mt-1 text-sm font-bold text-slate-900">
                {myOrg.subscriptionEndsAt ? new Date(myOrg.subscriptionEndsAt).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : 'No expiry (Active)'}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Students Usage</p>
              <p className="mt-1 text-sm font-bold tabular-nums text-slate-900">
                {myOrg.studentCount ?? myOrg.userCount ?? 0} / {myOrg.maxStudents ?? 100}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Courses Usage</p>
              <p className="mt-1 text-sm font-bold tabular-nums text-slate-900">
                {myOrg.courseCount ?? 0} / {myOrg.maxCourses ?? 10}
              </p>
            </div>
          </div>
          {Array.isArray(myOrg.allowedFeatures) && myOrg.allowedFeatures.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs font-medium text-slate-500">Enabled modules:</span>
              {myOrg.allowedFeatures.map(f => (
                <Badge key={f} variant="default">{f}</Badge>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Current Org Branding */}
      <section className="admin-panel admin-panel-padded space-y-5 border">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Palette className="size-4" style={{ color: branding.primaryColor || '#2563EB' }} />
            <h2 className="text-base font-semibold text-slate-900">
              Current Organization Branding {myOrg ? `(${myOrg.slug})` : ''}
            </h2>
          </div>
          <span className="text-xs text-slate-500">Changes preview live in the sidebar</span>
        </div>

        <form onSubmit={saveBranding} className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Organization name"
            required
            value={branding.name}
            onChange={e => {
              const name = e.target.value;
              setBranding({ ...branding, name });
              broadcastBranding({ name });
            }}
          />
          <Input
            label="Support email"
            type="email"
            placeholder="support@yourorg.com"
            value={branding.supportEmail}
            onChange={e => setBranding({ ...branding, supportEmail: e.target.value })}
          />

          <div className="space-y-2">
            <label className="block text-sm font-medium text-slate-700">Dashboard design &amp; color scheme</label>
            <select
              value={branding.themePreset}
              onChange={e => {
                const themePreset = e.target.value as 'midnight' | 'aurora' | 'sunset';
                const preset = THEME_OPTIONS.find(t => t.value === themePreset);
                const primaryColor = preset?.defaultColor || branding.primaryColor;
                setBranding({ ...branding, themePreset, primaryColor });
                broadcastBranding({ themePreset, primaryColor });
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900"
            >
              {THEME_OPTIONS.map(t => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
            <div className="flex gap-2 pt-1">
              {THEME_OPTIONS.map(t => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => {
                    setBranding({ ...branding, themePreset: t.value, primaryColor: t.defaultColor });
                    broadcastBranding({ themePreset: t.value, primaryColor: t.defaultColor });
                  }}
                  className={`flex flex-1 items-center gap-1.5 rounded-lg border p-1.5 text-[11px] font-medium transition ${
                    branding.themePreset === t.value ? 'border-slate-900 ring-1 ring-slate-900' : 'border-slate-200'
                  }`}
                >
                  <span className="h-4 w-4 rounded" style={{ backgroundColor: t.sidebar }} />
                  <span className="h-4 w-4 rounded" style={{ backgroundColor: t.defaultColor }} />
                  <span className="truncate">{t.value}</span>
                </button>
              ))}
            </div>
          </div>

          <Input
            label="Portal URL slug"
            placeholder="orange-edu"
            disabled={myOrg?.id === 'default-org'}
            value={branding.slug}
            onChange={e => {
              const slug = e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '');
              setBranding({ ...branding, slug });
              if (slug) broadcastBranding({ slug });
            }}
          />

          <div className="space-y-2">
            <Input
              label="Logo URL"
              placeholder="https://..."
              value={branding.logoUrl}
              onChange={e => {
                const logoUrl = e.target.value;
                setBranding({ ...branding, logoUrl });
                broadcastBranding({ logoUrl: logoUrl || null });
              }}
            />
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
              <Upload className="size-3.5" /> Upload logo (B2/S3)
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async e => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setBusy(true);
                  setError('');
                  try {
                    const res = await uploadsApi.uploadFile(file);
                    const logoUrl = res.data.publicUrl || res.data.url;
                    setBranding(prev => ({ ...prev, logoUrl }));
                    broadcastBranding({ logoUrl });
                    setNotice('Logo uploaded! Click "Save branding" to persist.');
                  } catch (err: any) {
                    setError(err?.message || 'Logo upload failed.');
                  } finally {
                    setBusy(false);
                  }
                }}
              />
            </label>
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-slate-700">Primary brand color</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label="Pick brand accent color"
                value={/^#[0-9a-fA-F]{6}$/.test(branding.primaryColor) ? branding.primaryColor : '#2563EB'}
                onChange={e => {
                  const primaryColor = e.target.value.toUpperCase();
                  setBranding({ ...branding, primaryColor });
                  broadcastBranding({ primaryColor });
                }}
                className="h-10 w-12 cursor-pointer rounded-lg border border-slate-300 bg-white p-1"
              />
              <input
                type="text"
                value={branding.primaryColor}
                onChange={e => {
                  const primaryColor = e.target.value;
                  setBranding({ ...branding, primaryColor });
                  if (/^#[0-9a-fA-F]{6}$/.test(primaryColor)) broadcastBranding({ primaryColor });
                }}
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm"
                placeholder="#2563EB"
              />
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {ACCENT_PRESETS.map(p => (
                <button
                  key={p.hex}
                  type="button"
                  title={p.name}
                  onClick={() => {
                    setBranding({ ...branding, primaryColor: p.hex });
                    broadcastBranding({ primaryColor: p.hex });
                  }}
                  className={`size-6 rounded-full border-2 transition-transform hover:scale-110 ${
                    branding.primaryColor.toUpperCase() === p.hex ? 'border-slate-900 scale-110' : 'border-white shadow'
                  }`}
                  style={{ backgroundColor: p.hex }}
                />
              ))}
            </div>
          </div>

          <div className="sm:col-span-2 flex items-center gap-3">
            <button
              type="submit"
              disabled={busy || loading}
              className="rounded-xl px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-90 disabled:opacity-50"
              style={{ backgroundColor: branding.primaryColor || '#2563EB' }}
            >
              {busy ? 'Saving…' : 'Save branding'}
            </button>
          </div>
        </form>
      </section>

      {/* Tenant Portal CMS */}
      <section className="admin-panel admin-panel-padded space-y-4 border">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Globe className="size-4" style={{ color: branding.primaryColor || '#2563EB' }} />
            <h2 className="text-base font-semibold text-slate-900">Tenant Portal CMS (/org/{myOrg?.slug || 'slug'})</h2>
          </div>
          <span className="text-xs text-slate-500">Customize your organization&apos;s public landing page</span>
        </div>
        <form onSubmit={saveBranding} className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Input
              label="Top announcement banner (optional)"
              placeholder="Admissions open for 2027 batch — Apply before 31st Jan!"
              value={cms.announcement}
              onChange={e => setCms({ ...cms, announcement: e.target.value })}
            />
          </div>
          <Input
            label="Hero badge text"
            placeholder="Official Learning & Exam Portal"
            value={cms.heroBadge}
            onChange={e => setCms({ ...cms, heroBadge: e.target.value })}
          />
          <Input
            label="Header CTA button text"
            placeholder="Join now"
            value={cms.ctaText}
            onChange={e => setCms({ ...cms, ctaText: e.target.value })}
          />
          <div className="sm:col-span-2">
            <Input
              label="Hero headline (leave blank to use org name)"
              placeholder={`Learn & Excel with ${branding.name || 'Your Organization'}`}
              value={cms.heroTitle}
              onChange={e => setCms({ ...cms, heroTitle: e.target.value })}
            />
          </div>
          <div className="sm:col-span-2">
            <Textarea
              label="Hero subtitle"
              rows={2}
              placeholder="Access courses, mock tests, live classes, and verified certificates."
              value={cms.heroSubtitle}
              onChange={e => setCms({ ...cms, heroSubtitle: e.target.value })}
            />
          </div>
          <div className="sm:col-span-2">
            <Input
              label="About section title"
              placeholder={`About ${branding.name || 'Our Academy'}`}
              value={cms.aboutTitle}
              onChange={e => setCms({ ...cms, aboutTitle: e.target.value })}
            />
          </div>
          <div className="sm:col-span-2">
            <Textarea
              label="About section description"
              rows={3}
              placeholder="Tell students what makes your institute unique..."
              value={cms.aboutText}
              onChange={e => setCms({ ...cms, aboutText: e.target.value })}
            />
          </div>

          <div className="sm:col-span-2 space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Header Navigation Links (max 6)</p>
              {headerLinks.length < 6 && (
                <button
                  type="button"
                  onClick={() => setHeaderLinks([...headerLinks, { label: '', href: '' }])}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  + Add link
                </button>
              )}
            </div>
            {headerLinks.map((link, idx) => (
              <div key={idx} className="grid grid-cols-[1fr_1.4fr_auto] gap-2">
                <input
                  placeholder="Label (e.g. Courses)"
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  value={link.label}
                  onChange={e => setHeaderLinks(headerLinks.map((l, i) => i === idx ? { ...l, label: e.target.value } : l))}
                />
                <input
                  placeholder="URL or #courses"
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                  value={link.href}
                  onChange={e => setHeaderLinks(headerLinks.map((l, i) => i === idx ? { ...l, href: e.target.value } : l))}
                />
                <button
                  type="button"
                  onClick={() => setHeaderLinks(headerLinks.filter((_, i) => i !== idx))}
                  className="rounded-lg border border-slate-200 bg-white px-2 text-xs text-red-600 hover:bg-red-50"
                >
                  ×
                </button>
              </div>
            ))}
          </div>

          <Input
            label="Footer tagline"
            placeholder="Empowering learners every day."
            value={cms.footerTagline}
            onChange={e => setCms({ ...cms, footerTagline: e.target.value })}
          />
          <Input
            label="Contact phone / WhatsApp"
            placeholder="+91 98765 43210"
            value={cms.contactPhone}
            onChange={e => setCms({ ...cms, contactPhone: e.target.value })}
          />
          <Input label="Instagram URL" placeholder="https://instagram.com/..." value={cms.instagram} onChange={e => setCms({ ...cms, instagram: e.target.value })} />
          <Input label="YouTube URL" placeholder="https://youtube.com/..." value={cms.youtube} onChange={e => setCms({ ...cms, youtube: e.target.value })} />
          <Input label="LinkedIn URL" placeholder="https://linkedin.com/..." value={cms.linkedin} onChange={e => setCms({ ...cms, linkedin: e.target.value })} />
          <Input label="Website URL" placeholder="https://yourorg.com" value={cms.website} onChange={e => setCms({ ...cms, website: e.target.value })} />

          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={busy || loading}
              className="rounded-xl px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-90 disabled:opacity-50"
              style={{ backgroundColor: branding.primaryColor || '#2563EB' }}
            >
              {busy ? 'Publishing…' : 'Save & Publish Portal CMS'}
            </button>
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
                  <th className="px-4 py-3">Plan</th>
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
                      <Badge variant="default">{(org.subscriptionPlan || 'free').toUpperCase()}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={org.pendingApproval ? 'warning' : org.isActive ? 'success' : 'default'}>
                        {org.pendingApproval ? 'Awaiting approval' : org.isActive ? 'Active' : 'Suspended'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
                      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => openSubModal(org)}>
                        Manage Plan
                      </Button>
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
                    <td colSpan={8} className="px-4 py-6 text-center text-slate-500">No organizations found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <Modal open={Boolean(subModalOrg)} onClose={() => { if (!busy) setSubModalOrg(null); }} title={`Manage Subscription — ${subModalOrg?.name || ''}`}>
        <form className="space-y-3" onSubmit={async (e: FormEvent) => {
          e.preventDefault();
          if (!subModalOrg) return;
          setBusy(true);
          setError('');
          setNotice('');
          try {
            await organizationsApi.updateSubscription(subModalOrg.id, {
              subscriptionPlan: subForm.subscriptionPlan,
              subscriptionStatus: subForm.subscriptionStatus,
              subscriptionStartedAt: subForm.subscriptionStartedAt || null,
              subscriptionEndsAt: subForm.subscriptionEndsAt || null,
              maxStudents: subForm.maxStudents,
              maxCourses: subForm.maxCourses,
              allowedFeatures: subForm.allowedFeatures,
            });
            setSubModalOrg(null);
            setNotice(`Updated subscription for ${subModalOrg.name}.`);
            await loadAll();
          } catch (err: any) {
            setError(err?.message || 'Failed to update subscription.');
          } finally {
            setBusy(false);
          }
        }}>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Plan</label>
              <select
                value={subForm.subscriptionPlan}
                onChange={e => setSubForm({ ...subForm, subscriptionPlan: e.target.value as any })}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="free">Free</option>
                <option value="starter">Starter</option>
                <option value="pro">Pro</option>
                <option value="enterprise">Enterprise</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
              <select
                value={subForm.subscriptionStatus}
                onChange={e => setSubForm({ ...subForm, subscriptionStatus: e.target.value as any })}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="active">Active</option>
                <option value="trial">Trial</option>
                <option value="expired">Expired</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Start Date" type="date" value={subForm.subscriptionStartedAt} onChange={e => setSubForm({ ...subForm, subscriptionStartedAt: e.target.value })} />
            <Input label="Expiry Date (optional)" type="date" value={subForm.subscriptionEndsAt} onChange={e => setSubForm({ ...subForm, subscriptionEndsAt: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Max Students" type="number" min={1} value={subForm.maxStudents} onChange={e => setSubForm({ ...subForm, maxStudents: Number(e.target.value) })} />
            <Input label="Max Courses" type="number" min={1} value={subForm.maxCourses} onChange={e => setSubForm({ ...subForm, maxCourses: Number(e.target.value) })} />
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-slate-700">Allowed Modules / Features</p>
            <div className="grid grid-cols-2 gap-1.5 text-xs">
              {FEATURE_OPTIONS.map(f => (
                <label key={f} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={subForm.allowedFeatures.includes(f)}
                    onChange={() => setSubForm({
                      ...subForm,
                      allowedFeatures: subForm.allowedFeatures.includes(f)
                        ? subForm.allowedFeatures.filter(x => x !== f)
                        : [...subForm.allowedFeatures, f],
                    })}
                  />
                  <span className="font-mono">{f}</span>
                </label>
              ))}
            </div>
          </div>
          <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Saving…' : 'Save Subscription'}</Button>
        </form>
      </Modal>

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
