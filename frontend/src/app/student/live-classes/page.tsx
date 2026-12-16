'use client';

import { useCallback, useEffect, useState } from 'react';
import { Calendar, Clock } from 'lucide-react';
import { lmsApi } from '@/services/api';

type LiveClass = {
  id: string; title: string; description: string | null; courseTitle: string;
  startTime: string; endTime: string; isRegistered: boolean;
};
type Meeting = { joinUrl: string; meetingId: string | null; meetingPassword: string | null };

const PRIMARY = 'rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50';
const SECONDARY = 'rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50';

const day = (value: string) => new Date(value).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const clock = (value: string) => new Date(value).toLocaleTimeString('en-IN', { timeStyle: 'short' });

export default function LiveClassesPage() {
  const [classes, setClasses] = useState<LiveClass[]>();
  const [loadError, setLoadError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [meetings, setMeetings] = useState<Record<string, Meeting>>({});
  const [busy, setBusy] = useState('');
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    try {
      const { data } = await lmsApi.getUpcomingClasses();
      setClasses(data);
      setLoadError('');
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Could not load your classes.');
    }
  }, []);

  useEffect(() => {
    void load();
    // The Join button appears and finished classes leave the list without a reload.
    const tick = setInterval(() => setNow(Date.now()), 5000);
    const refresh = setInterval(() => void load(), 60000);
    return () => { clearInterval(tick); clearInterval(refresh); };
  }, [load]);

  async function run(id: string, action: () => Promise<void>) {
    setBusy(id);
    setErrors(prev => ({ ...prev, [id]: '' }));
    try {
      await action();
    } catch (e) {
      setErrors(prev => ({ ...prev, [id]: e instanceof Error ? e.message : 'Something went wrong. Please try again.' }));
    } finally {
      await load();
      setBusy('');
    }
  }

  const register = (id: string) => run(id, () => lmsApi.registerForLiveClass(id));
  const unregister = (id: string) => run(id, async () => {
    await lmsApi.unregisterFromLiveClass(id);
    setMeetings(({ [id]: _, ...rest }) => rest);
  });
  const join = (id: string) => run(id, async () => {
    const { data } = await lmsApi.joinLiveClass(id);
    setMeetings(prev => ({ ...prev, [id]: data }));
  });

  const current = classes?.filter(item => Date.parse(item.endTime) > now);

  return (
    <div className="mx-auto max-w-4xl py-6">
      <h1 className="text-2xl font-bold text-slate-900">Live Classes</h1>
      <p className="mb-6 mt-1 text-sm text-slate-600">Classes running now or coming up in your courses. Register first, then join when the class starts.</p>

      {loadError && <p role="alert" className="mb-4 text-sm text-rose-700">{loadError} <button onClick={() => void load()} className="font-semibold underline">Try again</button></p>}
      {!current && !loadError && <p role="status" className="text-slate-600">Loading your classes…</p>}
      {current?.length === 0 && <p className="text-slate-600">No live classes are scheduled in your courses yet.</p>}

      <ul className="space-y-4">
        {current?.map(item => {
          const live = Date.parse(item.startTime) <= now;
          const meeting = item.isRegistered ? meetings[item.id] : undefined;
          const hasLink = meeting && /^https?:\/\//i.test(meeting.joinUrl);
          return (
            <li key={item.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-500">{item.courseTitle}</p>
                  <h2 className="text-lg font-semibold text-slate-900">
                    {item.title}
                    {live && <>{' '}<span className="ml-1 rounded-full bg-rose-100 px-2 py-0.5 align-middle text-xs font-semibold text-rose-700">Live now</span></>}
                  </h2>
                  {item.description && <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{item.description}</p>}
                  <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-700">
                    <span className="flex items-center gap-1.5"><Calendar className="h-4 w-4" aria-hidden />{day(item.startTime)}</span>
                    <span className="flex items-center gap-1.5"><Clock className="h-4 w-4" aria-hidden />{clock(item.startTime)} – {clock(item.endTime)}</span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {!item.isRegistered && <button onClick={() => register(item.id)} disabled={busy === item.id} className={PRIMARY}>Register</button>}
                  {item.isRegistered && live && !meeting && <button onClick={() => join(item.id)} disabled={busy === item.id} className={PRIMARY}>Join class</button>}
                  {item.isRegistered && !live && <span className="text-sm font-semibold text-emerald-700">Registered</span>}
                  {item.isRegistered && !meeting && <button onClick={() => unregister(item.id)} disabled={busy === item.id} className={SECONDARY}>Unregister</button>}
                </div>
              </div>

              {meeting && (
                <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl bg-blue-50 p-4 text-sm text-slate-800">
                  {hasLink && <a href={meeting.joinUrl} target="_blank" rel="noopener noreferrer" className={PRIMARY}>Open meeting</a>}
                  {meeting.meetingId && <span>Meeting ID: <strong className="select-all">{meeting.meetingId}</strong></span>}
                  {meeting.meetingPassword && <span>Password: <strong className="select-all">{meeting.meetingPassword}</strong></span>}
                  {!hasLink && !meeting.meetingId && <span>The meeting link has not been added yet. Please ask your teacher.</span>}
                </div>
              )}
              {errors[item.id] && <p role="alert" className="mt-3 text-sm text-rose-700">{errors[item.id]}</p>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
