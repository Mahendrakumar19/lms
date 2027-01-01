'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Activity, Copy, HardDrive, Key, Mail, Plus, RefreshCw, Send, Trash2, Webhook } from 'lucide-react';
import { integrationsApi } from '@/services/api';
import { Alert, Badge, Button, Input, Modal } from '@/components/ui/design-system';

type Tab = 'status' | 'keys' | 'webhooks' | 'secrets';

const PROVIDER_SCHEMAS: {
  id: 'razorpay' | 'brevo' | 'storage' | 'gemini';
  label: string;
  desc: string;
  fields: { key: string; label: string; secret?: boolean; placeholder: string }[];
}[] = [
  {
    id: 'razorpay',
    label: 'Razorpay Payments',
    desc: 'Receive course/exam fees directly into your organization bank account.',
    fields: [
      { key: 'keyId', label: 'Key ID', placeholder: 'rzp_live_...' },
      { key: 'keySecret', label: 'Key Secret', secret: true, placeholder: '••••••••' },
      { key: 'webhookSecret', label: 'Webhook Secret', secret: true, placeholder: 'whsec_...' },
    ],
  },
  {
    id: 'brevo',
    label: 'Brevo Email (OTP & Alerts)',
    desc: 'Send OTPs and notifications from your own verified sender email.',
    fields: [
      { key: 'apiKey', label: 'Brevo API Key', secret: true, placeholder: 'xkeysib-...' },
      { key: 'senderEmail', label: 'Sender Email', placeholder: 'noreply@yourorg.com' },
      { key: 'senderName', label: 'Sender Name', placeholder: 'Your Organization' },
    ],
  },
  {
    id: 'storage',
    label: 'Cloud Storage (Backblaze B2 / S3)',
    desc: 'Store your organization media, PDFs, and question images in your own bucket.',
    fields: [
      { key: 'bucket', label: 'Bucket Name', placeholder: 'my-org-media' },
      { key: 'endpoint', label: 'S3 Endpoint', placeholder: 'https://s3.us-east-005.backblazeb2.com' },
      { key: 'region', label: 'Region', placeholder: 'us-east-005' },
      { key: 'accessKeyId', label: 'Access Key ID', placeholder: 'keyID' },
      { key: 'secretAccessKey', label: 'Secret Access Key', secret: true, placeholder: '••••••••' },
    ],
  },
  {
    id: 'gemini',
    label: 'Gemini AI (Auto-Quiz)',
    desc: 'Use your own Gemini API key for AI-generated MCQs from study notes.',
    fields: [
      { key: 'apiKey', label: 'Gemini API Key', secret: true, placeholder: 'AIza...' },
    ],
  },
];

export default function AdminIntegrationsPage() {
  const [tab, setTab] = useState<Tab>('status');
  const [statusData, setStatusData] = useState<any>(null);
  const [emailUsage, setEmailUsage] = useState<any>(null);
  const [apiKeys, setApiKeys] = useState<any[]>([]);
  const [webhooks, setWebhooks] = useState<any[]>([]);
  const [secretDrafts, setSecretDrafts] = useState<Record<string, Record<string, string>>>({});
  const [savedSecrets, setSavedSecrets] = useState<Record<string, Record<string, string>>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Live tests
  const [testEmailAddr, setTestEmailAddr] = useState('');

  // Create API Key
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [keyName, setKeyName] = useState('');
  const [selectedScopes, setSelectedScopes] = useState<string[]>(['courses:read', 'exams:read']);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);

  // Create Webhook & Deliveries
  const [showHookModal, setShowHookModal] = useState(false);
  const [hookForm, setHookForm] = useState({ name: '', url: '' });
  const [selectedEvents, setSelectedEvents] = useState<string[]>(['exam.submitted', 'student.enrolled', 'webhook.test']);
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [deliveries, setDeliveries] = useState<any[] | null>(null);

  async function loadAll() {
    setLoading(true);
    setError('');
    try {
      const [s, k, w] = await Promise.all([
        integrationsApi.getStatus(),
        integrationsApi.listApiKeys(),
        integrationsApi.listWebhooks(),
      ]);
      setStatusData(s.data);
      setApiKeys(k.data || []);
      setWebhooks(w.data || []);
      void integrationsApi.getEmailUsage().then(res => setEmailUsage(res.data)).catch(() => setEmailUsage(null));
      void integrationsApi.listSecrets().then(res => {
        const map: Record<string, Record<string, string>> = {};
        for (const item of res.data || []) map[item.provider] = item.fields || {};
        setSavedSecrets(map);
      }).catch(() => {});
    } catch (err: any) {
      setError(err?.message || 'Could not load integrations hub.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fn();
    } catch (err: any) {
      setError(err?.message || 'Operation failed.');
    } finally {
      setBusy(false);
    }
  }

  function toggleItem(list: string[], value: string, setter: (v: string[]) => void) {
    setter(list.includes(value) ? list.filter(x => x !== value) : [...list, value]);
  }

  const scopes: string[] = statusData?.availableScopes || [];
  const events: string[] = statusData?.availableEvents || [];
  const services = statusData?.services || {};

  return (
    <div className="admin-page space-y-6">
      <header data-ui-page-header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1>Integrations, API Keys &amp; Webhooks</h1>
          <p className="mt-1 text-sm text-slate-500">Connect external systems, verify live infrastructure, and manage tenant API access.</p>
        </div>
        <Button type="button" variant="outline" size="sm" disabled={loading} onClick={() => void loadAll()}>
          <RefreshCw className="mr-1.5 size-4" /> Refresh
        </Button>
      </header>

      {error && <Alert variant="danger">{error}</Alert>}
      {notice && <Alert variant="success">{notice}</Alert>}

      {revealedKey && (
        <Alert variant="success">
          <div className="space-y-1">
            <p className="font-semibold">Copy your new API key now — it won&apos;t be shown again:</p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="rounded bg-white px-2 py-1 text-xs text-slate-900">{revealedKey}</code>
              <Button type="button" size="sm" variant="outline" onClick={() => { void navigator.clipboard.writeText(revealedKey); setNotice('API key copied.'); }}>
                <Copy className="mr-1 size-3.5" /> Copy
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setRevealedKey(null)}>Dismiss</Button>
            </div>
          </div>
        </Alert>
      )}

      {revealedSecret && (
        <Alert variant="success">
          <div className="space-y-1">
            <p className="font-semibold">Webhook HMAC signing secret (save this securely):</p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="rounded bg-white px-2 py-1 text-xs text-slate-900">{revealedSecret}</code>
              <Button type="button" size="sm" variant="outline" onClick={() => { void navigator.clipboard.writeText(revealedSecret); setNotice('Webhook secret copied.'); }}>
                <Copy className="mr-1 size-3.5" /> Copy
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setRevealedSecret(null)}>Dismiss</Button>
            </div>
          </div>
        </Alert>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        <Button type="button" size="sm" variant={tab === 'status' ? 'primary' : 'outline'} onClick={() => setTab('status')}>
          <Activity className="mr-1.5 size-4" /> System Status &amp; Tests
        </Button>
        <Button type="button" size="sm" variant={tab === 'keys' ? 'primary' : 'outline'} onClick={() => setTab('keys')}>
          <Key className="mr-1.5 size-4" /> API Keys ({apiKeys.length})
        </Button>
        <Button type="button" size="sm" variant={tab === 'webhooks' ? 'primary' : 'outline'} onClick={() => setTab('webhooks')}>
          <Webhook className="mr-1.5 size-4" /> Webhooks ({webhooks.length})
        </Button>
        <Button type="button" size="sm" variant={tab === 'secrets' ? 'primary' : 'outline'} onClick={() => setTab('secrets')}>
          <Key className="mr-1.5 size-4" /> Tenant Secrets (BYOK)
        </Button>
      </div>

      {/* Tab 1: Status & Live Health Tests */}
      {tab === 'status' && (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Object.entries(services).map(([name, info]: [string, any]) => (
              <div key={name} className="admin-panel space-y-2 border p-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold capitalize text-slate-900">{name}</span>
                  <Badge variant={info.configured ? 'success' : 'default'}>{info.status}</Badge>
                </div>
                <p className="text-xs text-slate-600">{info.provider}</p>
                {info.sender && <p className="text-xs text-slate-500">Sender: {info.sender}</p>}
              </div>
            ))}
          </div>

          {emailUsage?.today && (
            <div className="admin-panel flex flex-wrap items-center justify-between gap-4 border bg-blue-50/50 p-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Daily Email Quota (Brevo)</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
                  {emailUsage.today.sent} <span className="text-sm font-normal text-slate-500">/ {emailUsage.today.limit} sent today</span>
                </p>
              </div>
              <div className="flex gap-4 text-xs text-slate-600">
                <span>Remaining: <strong className="text-emerald-700">{emailUsage.today.remaining}</strong></span>
                <span>Failed: <strong className="text-red-600">{emailUsage.today.failed}</strong></span>
              </div>
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <div className="admin-panel space-y-3 border p-4">
              <div className="flex items-center gap-2">
                <Mail className="size-4 text-blue-700" />
                <h2 className="text-sm font-semibold text-slate-900">Test Live Email Delivery</h2>
              </div>
              <form className="flex flex-wrap items-end gap-2" onSubmit={(e: FormEvent) => {
                e.preventDefault();
                void run(async () => {
                  const res = await integrationsApi.testEmail(testEmailAddr.trim());
                  setNotice(res.message);
                });
              }}>
                <div className="min-w-[200px] flex-1">
                  <Input label="Recipient email" type="email" required placeholder="you@example.com" value={testEmailAddr} onChange={e => setTestEmailAddr(e.target.value)} />
                </div>
                <Button type="submit" variant="primary" size="sm" disabled={busy}>
                  <Send className="mr-1.5 size-3.5" /> Send test
                </Button>
              </form>
            </div>

            <div className="admin-panel space-y-3 border p-4">
              <div className="flex items-center gap-2">
                <HardDrive className="size-4 text-blue-700" />
                <h2 className="text-sm font-semibold text-slate-900">Test Cloud Storage (B2 / S3)</h2>
              </div>
              <p className="text-xs text-slate-600">Performs a live upload, presigned URL fetch, and cleanup inside your org prefix.</p>
              <Button type="button" variant="primary" size="sm" disabled={busy} onClick={() => void run(async () => {
                const res = await integrationsApi.testStorage();
                setNotice(res.message);
              })}>
                Run storage round-trip test
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: API Keys */}
      {tab === 'keys' && (
        <section className="admin-panel overflow-hidden border">
          <div className="flex items-center justify-between border-b border-slate-100 p-4">
            <h2 className="text-base font-semibold text-slate-900">Tenant API Keys</h2>
            <Button type="button" variant="primary" size="sm" onClick={() => setShowKeyModal(true)}>
              <Plus className="mr-1.5 size-4" /> Create API key
            </Button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Prefix</th>
                  <th className="px-4 py-3">Scopes</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {apiKeys.map(k => (
                  <tr key={k.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">{k.name}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{k.keyPrefix}…</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{(k.scopes || []).join(', ')}</td>
                    <td className="px-4 py-3"><Badge variant={k.isActive ? 'success' : 'default'}>{k.isActive ? 'Active' : 'Revoked'}</Badge></td>
                    <td className="px-4 py-3 text-right space-x-2">
                      {k.isActive && (
                        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void run(async () => {
                          await integrationsApi.revokeApiKey(k.id);
                          setNotice('API key revoked.');
                          await loadAll();
                        })}>Revoke</Button>
                      )}
                      <Button type="button" size="sm" variant="ghost" className="text-red-600" disabled={busy} onClick={() => void run(async () => {
                        await integrationsApi.deleteApiKey(k.id);
                        setNotice('API key deleted.');
                        await loadAll();
                      })}><Trash2 className="size-4" /></Button>
                    </td>
                  </tr>
                ))}
                {!loading && apiKeys.length === 0 && (
                  <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-500">No API keys created yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Tab 3: Webhooks */}
      {tab === 'webhooks' && (
        <section className="admin-panel overflow-hidden border">
          <div className="flex items-center justify-between border-b border-slate-100 p-4">
            <h2 className="text-base font-semibold text-slate-900">Outbound Webhooks</h2>
            <Button type="button" variant="primary" size="sm" onClick={() => setShowHookModal(true)}>
              <Plus className="mr-1.5 size-4" /> Add webhook
            </Button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Endpoint</th>
                  <th className="px-4 py-3">Events</th>
                  <th className="px-4 py-3">Last Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {webhooks.map(w => (
                  <tr key={w.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">{w.name}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{w.url}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{(w.events || []).join(', ')}</td>
                    <td className="px-4 py-3">
                      <Badge variant={w.lastStatus && w.lastStatus < 300 ? 'success' : 'default'}>
                        {w.lastStatus ?? 'Never'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1">
                      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void run(async () => {
                        const res = await integrationsApi.testWebhook(w.id);
                        setNotice(res.data.nextAttemptAt ? 'Webhook delivery failed. A retry is scheduled.' : `Webhook ping HTTP ${res.data.statusCode ?? 'ERR'} (${res.data.success ? 'OK' : 'FAILED'})`);
                        await loadAll();
                      })}>Ping</Button>
                      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void run(async () => {
                        const res = await integrationsApi.getDeliveries(w.id);
                        setDeliveries(res.data || []);
                      })}>Logs</Button>
                      <Button type="button" size="sm" variant="ghost" className="text-red-600" disabled={busy} onClick={() => void run(async () => {
                        await integrationsApi.deleteWebhook(w.id);
                        setNotice('Webhook deleted.');
                        await loadAll();
                      })}><Trash2 className="size-4" /></Button>
                    </td>
                  </tr>
                ))}
                {!loading && webhooks.length === 0 && (
                  <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-500">No webhooks configured yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Tab 4: Tenant Secrets (BYOK) */}
      {tab === 'secrets' && (
        <div className="grid gap-4 lg:grid-cols-2">
          {PROVIDER_SCHEMAS.map((p) => {
            const existing = savedSecrets[p.id] || {};
            const draft = secretDrafts[p.id] || {};
            const hasSaved = Object.keys(existing).length > 0;
            return (
              <form
                key={p.id}
                className="admin-panel space-y-3 border p-4"
                onSubmit={(e: FormEvent) => {
                  e.preventDefault();
                  void run(async () => {
                    const res = await integrationsApi.saveSecret(p.id, draft);
                    setNotice(res.message);
                    setSecretDrafts(prev => ({ ...prev, [p.id]: {} }));
                    await loadAll();
                  });
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">{p.label}</h2>
                    <p className="text-xs text-slate-500">{p.desc}</p>
                  </div>
                  <Badge variant={hasSaved ? 'success' : 'default'}>{hasSaved ? 'Configured' : 'Default'}</Badge>
                </div>
                <div className="space-y-2">
                  {p.fields.map(f => (
                    <Input
                      key={f.key}
                      label={f.label}
                      type={f.secret ? 'password' : 'text'}
                      placeholder={existing[f.key] ? `Saved: ${existing[f.key]}` : f.placeholder}
                      value={draft[f.key] || ''}
                      onChange={e => setSecretDrafts(prev => ({ ...prev, [p.id]: { ...(prev[p.id] || {}), [f.key]: e.target.value } }))}
                    />
                  ))}
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <Button type="submit" variant="primary" size="sm" disabled={busy}>Save encrypted</Button>
                  {hasSaved && (
                    <Button type="button" variant="ghost" size="sm" className="text-red-600" disabled={busy} onClick={() => void run(async () => {
                      const res = await integrationsApi.deleteSecret(p.id);
                      setNotice(res.message);
                      await loadAll();
                    })}>Reset to platform default</Button>
                  )}
                </div>
              </form>
            );
          })}
        </div>
      )}

      {/* Create API Key Modal */}
      <Modal open={showKeyModal} onClose={() => { if (!busy) setShowKeyModal(false); }} title="Create tenant API key">
        <form className="space-y-3" onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void run(async () => {
            const res = await integrationsApi.createApiKey({ name: keyName.trim(), scopes: selectedScopes });
            setRevealedKey(res.data.apiKey);
            setKeyName('');
            setShowKeyModal(false);
            await loadAll();
          });
        }}>
          <Input label="Key name" required placeholder="ERP Sync / Mobile App" value={keyName} onChange={e => setKeyName(e.target.value)} />
          <div className="space-y-1">
            <p className="text-xs font-semibold text-slate-700">Scopes</p>
            <div className="grid grid-cols-2 gap-1.5 text-xs">
              {scopes.map(scope => (
                <label key={scope} className="flex items-center gap-1.5">
                  <input type="checkbox" checked={selectedScopes.includes(scope)} onChange={() => toggleItem(selectedScopes, scope, setSelectedScopes)} />
                  <span className="font-mono">{scope}</span>
                </label>
              ))}
            </div>
          </div>
          <Button type="submit" variant="primary" disabled={busy || !selectedScopes.length}>{busy ? 'Creating…' : 'Generate key'}</Button>
        </form>
      </Modal>

      {/* Create Webhook Modal */}
      <Modal open={showHookModal} onClose={() => { if (!busy) setShowHookModal(false); }} title="Add outbound webhook">
        <form className="space-y-3" onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void run(async () => {
            const res = await integrationsApi.createWebhook({ name: hookForm.name.trim(), url: hookForm.url.trim(), events: selectedEvents });
            setRevealedSecret(res.data.secret);
            setHookForm({ name: '', url: '' });
            setShowHookModal(false);
            await loadAll();
          });
        }}>
          <Input label="Webhook name" required placeholder="Slack / CRM / Zapier" value={hookForm.name} onChange={e => setHookForm({ ...hookForm, name: e.target.value })} />
          <Input label="Target URL (HTTPS)" type="url" required placeholder="https://example.com/webhook" value={hookForm.url} onChange={e => setHookForm({ ...hookForm, url: e.target.value })} />
          <div className="space-y-1">
            <p className="text-xs font-semibold text-slate-700">Events</p>
            <div className="grid grid-cols-2 gap-1.5 text-xs">
              {events.map(ev => (
                <label key={ev} className="flex items-center gap-1.5">
                  <input type="checkbox" checked={selectedEvents.includes(ev)} onChange={() => toggleItem(selectedEvents, ev, setSelectedEvents)} />
                  <span className="font-mono">{ev}</span>
                </label>
              ))}
            </div>
          </div>
          <Button type="submit" variant="primary" disabled={busy || !selectedEvents.length}>{busy ? 'Saving…' : 'Create webhook'}</Button>
        </form>
      </Modal>

      {/* Delivery Logs Modal */}
      <Modal open={deliveries !== null} onClose={() => setDeliveries(null)} title="Webhook delivery logs">
        <ul className="max-h-72 divide-y divide-slate-100 overflow-auto text-xs">
          {(deliveries || []).map(d => (
            <li key={d.id} className="py-2">
              <div className="flex items-center justify-between">
                <span className="font-mono font-semibold">{d.event}</span>
                <Badge variant={d.success ? 'success' : d.nextAttemptAt ? 'warning' : 'default'}>
                  {d.nextAttemptAt ? 'Retry pending' : `HTTP ${d.statusCode ?? 'ERR'}`}
                </Badge>
              </div>
              {d.responseBody && <p className="mt-1 truncate text-slate-500">{d.responseBody}</p>}
            </li>
          ))}
          {(deliveries || []).length === 0 && <li className="py-4 text-center text-slate-500">No deliveries yet.</li>}
        </ul>
      </Modal>
    </div>
  );
}
