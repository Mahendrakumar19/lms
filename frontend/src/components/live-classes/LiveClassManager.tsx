'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { adminApi, lmsApi } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import {
  Alert, Badge, Button, Card, ConfirmDialog, Container, Input, LoadingState, Modal, PageHeader, Select, Textarea,
} from '@/components/ui/design-system';

type LiveClass = {
  id: string; courseId: string; courseTitle: string; title: string; description: string | null;
  startTime: string; endTime: string; instructorId: string | null; instructorName: string | null;
  meetingType: string; meetingUrl: string | null; meetingId: string | null; meetingPassword: string | null;
  maxParticipants: number; isPublished: boolean; registeredCount: number;
};
type Form = {
  id?: string; courseId: string; title: string; description: string; date: string; time: string; minutes: string;
  instructorId: string; meetingType: string; meetingUrl: string; meetingId: string; meetingPassword: string;
  maxParticipants: string; isPublished: boolean;
};
type Student = { id: string; full_name: string; email: string };

const MEETING_TYPES = [
  { value: 'meet', label: 'Google Meet' }, { value: 'zoom', label: 'Zoom' },
  { value: 'teams', label: 'Microsoft Teams' }, { value: 'custom', label: 'Other' },
];
const pad = (n: number) => String(n).padStart(2, '0');
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const day = (value: string) => new Date(value).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const clock = (value: string) => new Date(value).toLocaleTimeString('en-IN', { timeStyle: 'short' });
const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Please try again.');

function emptyForm(courseId: string, instructorId: string): Form {
  const next = new Date();
  next.setHours(next.getHours() + 1, 0, 0, 0);
  return {
    courseId, instructorId, title: '', description: '', date: localDate(next), time: localTime(next), minutes: '60',
    meetingType: 'meet', meetingUrl: '', meetingId: '', meetingPassword: '', maxParticipants: '500', isPublished: true,
  };
}

function formOf(item: LiveClass): Form {
  const start = new Date(item.startTime);
  return {
    id: item.id, courseId: item.courseId, title: item.title, description: item.description ?? '',
    date: localDate(start), time: localTime(start), minutes: String(Math.round((Date.parse(item.endTime) - start.getTime()) / 60000)),
    instructorId: item.instructorId ?? '', meetingType: item.meetingType, meetingUrl: item.meetingUrl ?? '',
    meetingId: item.meetingId ?? '', meetingPassword: item.meetingPassword ?? '',
    maxParticipants: String(item.maxParticipants), isPublished: item.isPublished,
  };
}

function statusOf(item: LiveClass, now: number) {
  if (Date.parse(item.endTime) <= now) return { label: 'Finished', variant: 'default' as const };
  if (!item.isPublished) return { label: 'Draft', variant: 'warning' as const };
  if (Date.parse(item.startTime) <= now) return { label: 'Live now', variant: 'danger' as const };
  return { label: 'Scheduled', variant: 'success' as const };
}

export default function LiveClassManager() {
  const { user } = useAuthStore();
  const isAdmin = user?.role === 'admin';
  const userId = user?.id;
  const [classes, setClasses] = useState<LiveClass[]>();
  const [courses, setCourses] = useState<{ id: string; title: string }[]>([]);
  const [teachers, setTeachers] = useState<{ id: string; fullName: string }[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [courseFilter, setCourseFilter] = useState('');
  const [finished, setFinished] = useState(false);
  const [form, setForm] = useState<Form>();
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState<LiveClass>();
  const [viewing, setViewing] = useState<LiveClass>();
  const [students, setStudents] = useState<Student[]>();
  const [studentsError, setStudentsError] = useState('');
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    try {
      setClasses((await lmsApi.getManagedLiveClasses()).data);
      setError('');
    } catch (e) {
      setError(message(e));
    }
  }, []);

  useEffect(() => {
    void load();
    lmsApi.getCourses(true)
      .then(res => setCourses(res.data.filter((course: { type?: string; instructorId?: string }) =>
        course.type !== 'exam' && (isAdmin || course.instructorId === userId))))
      .catch(e => setError(message(e)));
    const tick = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(tick);
  }, [load, isAdmin, userId]);

  useEffect(() => {
    if (!isAdmin) return;
    adminApi.getUsers()
      .then(res => setTeachers(res.data.filter((person: { role: string }) => person.role === 'faculty' || person.role === 'admin')))
      .catch(e => setError(message(e)));
  }, [isAdmin]);

  const set = (changes: Partial<Form>) => setForm(prev => prev && { ...prev, ...changes });
  const open = (next: Form) => { setFormError(''); setNotice(''); setForm(next); };

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    const start = new Date(`${form.date}T${form.time}`);
    const end = new Date(start.getTime() + Number(form.minutes) * 60000);
    if (!form.id && end.getTime() <= Date.now()) {
      setFormError('This time has already passed. Choose a later date or time.');
      return;
    }
    const text = (value: string) => value.trim() || null;
    const data = {
      title: form.title.trim(), description: form.description.trim(),
      startTime: start.toISOString(), endTime: end.toISOString(),
      meetingType: form.meetingType, meetingUrl: text(form.meetingUrl), meetingId: text(form.meetingId), meetingPassword: text(form.meetingPassword),
      maxParticipants: Number(form.maxParticipants), isPublished: form.isPublished,
      ...(isAdmin || !form.id ? { instructorId: form.instructorId || null } : {}),
    };
    setSaving(true);
    setFormError('');
    try {
      if (form.id) await lmsApi.updateLiveClass(form.id, data);
      else await lmsApi.createLiveClass({ ...data, courseId: form.courseId });
      setNotice(form.id ? 'Changes saved.' : form.isPublished ? 'Class scheduled. Enrolled students can register now.' : 'Draft saved. Students cannot see it yet.');
      setForm(undefined);
      await load();
    } catch (e) {
      setFormError(message(e));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!toDelete) return;
    setSaving(true);
    try {
      await lmsApi.deleteLiveClass(toDelete.id);
      setNotice(`"${toDelete.title}" was deleted.`);
      await load();
    } catch (e) {
      setError(message(e));
    } finally {
      setToDelete(undefined);
      setSaving(false);
    }
  }

  async function showStudents(item: LiveClass) {
    setViewing(item);
    setStudents(undefined);
    setStudentsError('');
    try {
      setStudents((await lmsApi.getLiveClassStudents(item.id)).data);
    } catch (e) {
      setStudentsError(message(e));
    }
  }

  const inCourse = classes?.filter(item => !courseFilter || item.courseId === courseFilter);
  const past = inCourse?.filter(item => Date.parse(item.endTime) <= now).reverse();
  const upcoming = inCourse?.filter(item => Date.parse(item.endTime) > now);
  const shown = finished ? past : upcoming;

  return (
    <Container>
      <PageHeader
        title="Live Classes"
        description="Schedule online classes for your courses. Students register and join from their own Live Classes page."
        action={<Button size="sm" icon={<Plus className="h-4 w-4" />} disabled={!courses.length} onClick={() => open(emptyForm(courseFilter, isAdmin ? '' : user?.id ?? ''))}>Schedule class</Button>}
      />

      {error && <Alert variant="danger" className="mb-4">{error}</Alert>}
      {notice && <Alert variant="success" className="mb-4">{notice}</Alert>}

      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex gap-2">
          <Button size="sm" variant={finished ? 'secondary' : 'primary'} aria-pressed={!finished} onClick={() => setFinished(false)}>Upcoming ({upcoming?.length ?? 0})</Button>
          <Button size="sm" variant={finished ? 'primary' : 'secondary'} aria-pressed={finished} onClick={() => setFinished(true)}>Finished ({past?.length ?? 0})</Button>
        </div>
        <div className="w-full sm:w-64">
          <Select id="course-filter" aria-label="Filter by course" value={courseFilter} onChange={e => setCourseFilter(e.target.value)}
            options={[{ value: '', label: 'All courses' }, ...courses.map(course => ({ value: course.id, label: course.title }))]} />
        </div>
      </div>

      {!shown && !error && <LoadingState message="Loading live classes..." />}
      {shown?.length === 0 && (
        <p className="text-sm text-slate-600">
          {finished ? 'No classes have finished yet.' : courses.length ? 'No classes are scheduled yet.'
            : isAdmin ? 'Create a course first, then schedule its live classes here.' : 'You have no courses of your own yet. Classes that an administrator schedules for you appear here.'}
        </p>
      )}

      <ul className="space-y-3">
        {shown?.map(item => {
          const status = statusOf(item, now);
          return (
            <li key={item.id}>
              <Card>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-500">{item.courseTitle}</p>
                    <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold text-slate-900">
                      {item.title} <Badge variant={status.variant} size="sm">{status.label}</Badge>
                    </h2>
                    <p className="mt-1 text-sm text-slate-700">{day(item.startTime)}, {clock(item.startTime)} – {clock(item.endTime)}</p>
                    <p className="mt-1 text-sm text-slate-600">
                      {item.instructorName ? `Teacher: ${item.instructorName} · ` : ''}{item.registeredCount} of {item.maxParticipants} registered
                    </p>
                    {!finished && !item.meetingUrl && !item.meetingId && <p className="mt-1 text-sm font-medium text-amber-700">No meeting link yet</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {!finished && item.meetingUrl && /^https?:\/\//i.test(item.meetingUrl) && (
                      <a href={item.meetingUrl} target="_blank" rel="noopener noreferrer" className="px-2 text-sm font-semibold text-blue-700 underline">Open meeting</a>
                    )}
                    <Button size="sm" variant="secondary" onClick={() => void showStudents(item)}>Students</Button>
                    <Button size="sm" variant="secondary" onClick={() => open(formOf(item))}>Edit</Button>
                    <Button size="sm" variant="danger" onClick={() => { setNotice(''); setToDelete(item); }}>Delete</Button>
                  </div>
                </div>
              </Card>
            </li>
          );
        })}
      </ul>

      <Modal open={Boolean(form)} onClose={() => !saving && setForm(undefined)} title={form?.id ? 'Edit class' : 'Schedule class'} size="xl" closeOnOverlayClick={false}>
        {form && (
          <form onSubmit={save} className="space-y-4">
            <Input id="lc-title" label="Title" required maxLength={255} data-dialog-initial-focus value={form.title} onChange={e => set({ title: e.target.value })} />
            <Select id="lc-course" label="Course" required disabled={Boolean(form.id)} value={form.courseId} onChange={e => set({ courseId: e.target.value })}
              options={[{ value: '', label: 'Choose a course' }, ...(form.id && !courses.some(course => course.id === form.courseId) ? [{ value: form.courseId, label: classes?.find(item => item.id === form.id)?.courseTitle ?? '' }] : []),
                ...courses.map(course => ({ value: course.id, label: course.title }))]} />
            <div className="grid gap-4 sm:grid-cols-3">
              <Input id="lc-date" label="Date" type="date" required value={form.date} onChange={e => set({ date: e.target.value })} />
              <Input id="lc-time" label="Starts at" type="time" required value={form.time} onChange={e => set({ time: e.target.value })} />
              <Input id="lc-minutes" label="Length (minutes)" type="number" required min={5} max={1440} value={form.minutes} onChange={e => set({ minutes: e.target.value })} />
            </div>
            {isAdmin && <Select id="lc-teacher" label="Teacher" value={form.instructorId} onChange={e => set({ instructorId: e.target.value })}
              options={[{ value: '', label: 'Not decided yet' }, ...teachers.map(person => ({ value: person.id, label: person.fullName }))]} />}
            <div className="grid gap-4 sm:grid-cols-2">
              <Select id="lc-type" label="Meeting app" value={form.meetingType} onChange={e => set({ meetingType: e.target.value })} options={MEETING_TYPES} />
              <Input id="lc-max" label="Student limit" type="number" required min={1} max={10000} value={form.maxParticipants} onChange={e => set({ maxParticipants: e.target.value })} />
            </div>
            <Input id="lc-url" label="Meeting link" type="url" placeholder="https://" helperText="Create the meeting in your app and paste its link. Students see it only after they join." value={form.meetingUrl} onChange={e => set({ meetingUrl: e.target.value })} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input id="lc-mid" label="Meeting ID (optional)" autoComplete="off" value={form.meetingId} onChange={e => set({ meetingId: e.target.value })} />
              <Input id="lc-pass" label="Meeting password (optional)" autoComplete="off" value={form.meetingPassword} onChange={e => set({ meetingPassword: e.target.value })} />
            </div>
            <Textarea id="lc-desc" label="Description (optional)" rows={3} value={form.description} onChange={e => set({ description: e.target.value })} />
            <label className="flex items-center gap-2 text-sm font-medium text-slate-900">
              <input type="checkbox" className="h-4 w-4" checked={form.isPublished} onChange={e => set({ isPublished: e.target.checked })} />
              Show this class to students
            </label>
            {formError && <Alert variant="danger">{formError}</Alert>}
            <div className="flex justify-end gap-3">
              <Button type="button" size="sm" variant="secondary" disabled={saving} onClick={() => setForm(undefined)}>Cancel</Button>
              <Button type="submit" size="sm" loading={saving}>{form.id ? 'Save changes' : form.isPublished ? 'Schedule class' : 'Save draft'}</Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={Boolean(viewing)} onClose={() => setViewing(undefined)} title="Registered students" description={viewing?.title} size="lg">
        {studentsError ? <Alert variant="danger">{studentsError}</Alert>
          : !students ? <p role="status" className="text-sm text-slate-600">Loading students…</p>
            : students.length === 0 ? <p className="text-sm text-slate-600">No student has registered yet.</p>
              : <ul className="divide-y divide-slate-100">{students.map(student => (
                <li key={student.id} className="py-2 text-sm"><span className="font-medium text-slate-900">{student.full_name}</span> <span className="break-all text-slate-600">{student.email}</span></li>
              ))}</ul>}
      </Modal>

      <ConfirmDialog open={Boolean(toDelete)} onClose={() => !saving && setToDelete(undefined)} onConfirm={() => void remove()} danger confirmText="Delete class"
        confirmButtonProps={{ disabled: saving }} title="Delete this class?"
        message={toDelete ? `"${toDelete.title}" will be removed for everyone, including its ${toDelete.registeredCount} registered students. This cannot be undone.` : ''} />
    </Container>
  );
}
