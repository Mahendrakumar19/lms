'use client';

import { useEffect, useState } from 'react';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import { adminApi } from '@/services/api';

type Control = { id: string; label: string; description: string; enabled: boolean };
type ControlState = { editable: boolean; controls: Control[] };

export default function SystemControls() {
  const [state, setState] = useState<ControlState>();
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    adminApi.getSystemControls().then(({ data }) => { if (active) setState(data); })
      .catch(error => { if (active) setError(error.message); });
    return () => { active = false; };
  }, [reload]);

  async function change(control: Control, enabled: boolean) {
    setBusy(control.id);
    setError('');
    setNotice('');
    try {
      const { data } = await adminApi.toggleFeature(control.id, enabled);
      setState(previous => previous && { ...previous, controls: previous.controls.map(item => item.id === control.id ? { ...item, enabled: data.enabled } : item) });
      setNotice(`${control.label} ${data.enabled ? 'enabled' : 'disabled'}.`);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not save the control.');
    } finally { setBusy(undefined); }
  }

  return <section aria-label="System controls" className="admin-panel admin-panel-padded border">
    <h2 className="text-lg font-semibold text-slate-900">System controls</h2>
    {state && !state.editable && <p className="text-sm text-slate-600">Platform administrator access is required to make changes.</p>}
    {error && <p role="alert" className="my-2 text-sm text-red-700">{error} <button type="button" className="underline" onClick={() => { setError(''); setReload(value => value + 1); }}>Reload controls</button></p>}
    {notice && <p role="status" className="my-2 text-sm text-emerald-700">{notice}</p>}
    {!state && !error && <p role="status" className="text-sm text-slate-600">Loading controls…</p>}
    <ul className="mt-2 divide-y divide-slate-100">{state?.controls.map(control => <li key={control.id} className="flex items-center justify-between gap-5 py-4">
      <div><p className="font-medium text-slate-900">{control.label}</p><p className="text-sm text-slate-600">{control.description}</p></div>
      <div className="flex shrink-0 items-center gap-2"><span className="text-xs text-slate-600">{busy === control.id ? 'Saving…' : control.enabled ? 'On' : 'Off'}</span>
        <ToggleSwitch checked={control.enabled} disabled={Boolean(busy) || !state.editable} onChange={enabled => void change(control, enabled)} aria-label={control.label} /></div>
    </li>)}</ul>
  </section>;
}
