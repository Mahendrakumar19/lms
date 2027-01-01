'use client';

import { useState, useEffect, type DragEvent } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Plus,
  Trash2,
  Edit3,
  Video,
  FileText,
  HelpCircle,
  ClipboardCheck,
  ExternalLink,
  ChevronLeft,
  Radio,
  GripVertical,
  ChevronUp,
  ChevronDown,
} from 'lucide-react';
import { adminApi, lmsApi } from '@/services/api';
import {
  Container,
  Card,
  Badge,
  Button,
  Input,
  Select,
  Textarea,
  Modal,
  Alert,
  LoadingState,
  ErrorState,
  PageHeader,
  Tabs,
} from '@/components/ui/design-system';

interface Lesson {
  id: string;
  title: string;
  type: string;
  videoUrl?: string;
  duration?: string;
  isFree?: boolean;
  isPublished?: boolean;
  liveStatus?: string;
  liveStreamKey?: string;
}

interface Section {
  id: string;
  title: string;
  description?: string;
  orderIndex: number;
  lessons: Lesson[];
}

type ReorderItem = { id: string; sectionId?: string };

function ReorderControls({ label, index, count, busy, onDrag, onMove }: {
  label: string; index: number; count: number; busy: boolean;
  onDrag: (event: DragEvent<HTMLElement>) => void;
  onMove: (offset: number) => void;
}) {
  if (count < 2) return null;
  return (
    <div className="flex items-center gap-1 text-slate-500">
      <span draggable={!busy} onDragStart={onDrag} className="cursor-grab p-1" title={`Drag ${label} to reorder`}>
        <GripVertical className="h-4 w-4" aria-hidden="true" />
      </span>
      <button type="button" disabled={busy || index === 0} aria-label={`Move ${label} up`} onClick={() => onMove(-1)} className="p-1 disabled:opacity-30">
        <ChevronUp className="h-4 w-4" />
      </button>
      <button type="button" disabled={busy || index === count - 1} aria-label={`Move ${label} down`} onClick={() => onMove(1)} className="p-1 disabled:opacity-30">
        <ChevronDown className="h-4 w-4" />
      </button>
    </div>
  );
}

interface CourseDetail {
  id: string;
  title: string;
  description: string;
  type: string;
  slug: string;
  duration: string;
  fee: string;
  price: number;
  discountedPrice: number | null;
  thumbnailUrl: string | null;
  badge: string | null;
  isPublished: boolean;
  sections: Section[];
}

const LESSON_TYPES = [
  { value: 'video', label: 'Video Lesson' },
  { value: 'pdf', label: 'PDF Document' },
  { value: 'quiz', label: 'Quiz' },
  { value: 'assignment', label: 'Assignment' },
];

export default function AdminCourseBuilderPage() {
  const params = useParams();
  const router = useRouter();
  const courseId = params.id as string;

  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'curriculum' | 'settings'>('curriculum');
  const [savingSettings, setSavingSettings] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [dragged, setDragged] = useState<ReorderItem | null>(null);
  const [reordering, setReordering] = useState(false);
  const [reorderError, setReorderError] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [savingCode, setSavingCode] = useState(false);

  // Course settings form
  const [courseForm, setCourseForm] = useState({
    title: '',
    description: '',
    type: 'course',
    duration: '',
    price: 0,
    discountedPrice: '' as string | number,
    fee: '',
    badge: '',
    thumbnailUrl: '',
    isPublished: true,
  });

  // Section modal
  const [sectionModalOpen, setSectionModalOpen] = useState(false);
  const [editingSection, setEditingSection] = useState<Section | null>(null);
  const [sectionForm, setSectionForm] = useState({ title: '', description: '', orderIndex: 1 });
  const [sectionSaving, setSectionSaving] = useState(false);

  // Lesson modal
  const [lessonModalOpen, setLessonModalOpen] = useState(false);
  const [lessonSectionId, setLessonSectionId] = useState<string | null>(null);
  const [editingLesson, setEditingLesson] = useState<Lesson | null>(null);
  const [lessonForm, setLessonForm] = useState({
    title: '',
    type: 'video',
    videoUrl: '',
    duration: '15 mins',
    isFree: false,
  });
  const [lessonSaving, setLessonSaving] = useState(false);

  // Stream credentials modal
  const [streamCreds, setStreamCreds] = useState<any | null>(null);

  async function moveItem(item: ReorderItem, targetIndex: number) {
    if (!course || reordering) return;
    const items = item.sectionId ? course.sections.find(section => section.id === item.sectionId)?.lessons ?? [] : course.sections;
    const ids = items.map(entry => entry.id);
    const originalIndex = ids.indexOf(item.id);
    if (originalIndex < 0 || targetIndex < 0 || targetIndex >= ids.length || originalIndex === targetIndex) return;
    ids.splice(originalIndex, 1);
    ids.splice(targetIndex, 0, item.id);
    setReordering(true);
    setReorderError('');
    try {
      const order = item.sectionId ? { kind: 'lessons' as const, sectionId: item.sectionId, ids } : { kind: 'sections' as const, ids };
      await adminApi.reorderCourse(course.id, order);
      const positions = new Map(ids.map((id, index) => [id, index]));
      setCourse(current => current && ({
        ...current,
        sections: item.sectionId
          ? current.sections.map(section => section.id === item.sectionId ? {
            ...section, lessons: [...section.lessons].sort((a, b) => (positions.get(a.id) ?? 0) - (positions.get(b.id) ?? 0))
          } : section)
          : [...current.sections].sort((a, b) => (positions.get(a.id) ?? 0) - (positions.get(b.id) ?? 0))
            .map((section, index) => ({ ...section, orderIndex: index + 1 }))
      }));
    } catch (error) {
      setReorderError(error instanceof Error ? error.message : 'Could not save curriculum order.');
    } finally {
      setReordering(false);
    }
  }

  function startDrag(event: DragEvent<HTMLElement>, item: ReorderItem) {
    event.dataTransfer.setData('text/plain', item.id);
    event.dataTransfer.effectAllowed = 'move';
    setDragged(item);
  }

  function dropItem(event: DragEvent<HTMLElement>, index: number, sectionId?: string) {
    if (!dragged || dragged.sectionId !== sectionId) return;
    event.preventDefault();
    void moveItem(dragged, index);
    setDragged(null);
  }

  const loadCourse = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.getCourseDetail(courseId);
      if (res.success && res.data) {
        const c = res.data;
        setCourse(c);
        setCourseForm({
          title: c.title || '',
          description: c.description || '',
          type: c.type || 'course',
          duration: c.duration || '',
          price: Number(c.price || 0),
          discountedPrice: c.discountedPrice ?? '',
          fee: c.fee || '',
          badge: c.badge || '',
          thumbnailUrl: c.thumbnailUrl || '',
          isPublished: Boolean(c.isPublished),
        });
      } else {
        setError(res.error || 'Course not found');
      }
    } catch (e: any) {
      setError(e.message || 'Failed to load course');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (courseId) loadCourse();
  }, [courseId]);

  const notify = (msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => setStatusMessage(null), 3000);
  };

  // Save course settings
  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setError(null);
    try {
      const payload = {
        ...courseForm,
        discountedPrice: courseForm.discountedPrice === '' ? null : Number(courseForm.discountedPrice),
        badge: courseForm.badge || null,
        thumbnailUrl: courseForm.thumbnailUrl || null,
      };
      const res = await adminApi.updateCourse(courseId, payload);
      if (res.success) {
        notify('Course settings saved');
        await loadCourse();
      } else {
        setError(res.error || 'Failed to update course');
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSavingSettings(false);
    }
  };

  // Section CRUD
  const openNewSection = () => {
    setEditingSection(null);
    const nextOrder = (course?.sections?.length || 0) + 1;
    setSectionForm({ title: '', description: '', orderIndex: nextOrder });
    setSectionModalOpen(true);
  };

  const openEditSection = (sec: Section) => {
    setEditingSection(sec);
    setSectionForm({
      title: sec.title,
      description: sec.description || '',
      orderIndex: sec.orderIndex || 1,
    });
    setSectionModalOpen(true);
  };

  const handleSaveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    setSectionSaving(true);
    try {
      if (editingSection) {
        await adminApi.updateSection(editingSection.id, sectionForm);
        notify('Section updated');
      } else {
        await adminApi.createSection(courseId, sectionForm);
        notify('Section created');
      }
      setSectionModalOpen(false);
      await loadCourse();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSectionSaving(false);
    }
  };

  const handleDeleteSection = async (sectionId: string) => {
    if (!confirm('Delete this section and all its lessons?')) return;
    try {
      await adminApi.deleteSection(sectionId);
      notify('Section deleted');
      await loadCourse();
    } catch (e: any) {
      setError(e.message);
    }
  };

  // Lesson CRUD
  const openNewLesson = (sectionId: string, defaultType = 'video') => {
    setLessonSectionId(sectionId);
    setEditingLesson(null);
    setLessonForm({ title: '', type: defaultType, videoUrl: '', duration: '15 mins', isFree: false });
    setLessonModalOpen(true);
  };

  const openEditLesson = (sectionId: string, lesson: Lesson) => {
    setLessonSectionId(sectionId);
    setEditingLesson(lesson);
    setLessonForm({
      title: lesson.title,
      type: lesson.type || 'video',
      videoUrl: lesson.videoUrl || '',
      duration: lesson.duration || '15 mins',
      isFree: Boolean(lesson.isFree),
    });
    setLessonModalOpen(true);
  };

  const handleSaveLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lessonSectionId) return;
    setLessonSaving(true);
    try {
      const payload = { ...lessonForm, courseId, sectionId: lessonSectionId };
      if (editingLesson) {
        await adminApi.updateLesson(editingLesson.id, payload);
        notify('Lesson updated');
      } else {
        await adminApi.createLesson(lessonSectionId, payload);
        notify('Lesson added');
      }
      setLessonModalOpen(false);
      await loadCourse();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLessonSaving(false);
    }
  };

  const handleDeleteLesson = async (lessonId: string) => {
    if (!confirm('Delete this lesson?')) return;
    try {
      await adminApi.deleteLesson(lessonId);
      notify('Lesson deleted');
      await loadCourse();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleStreamCreds = async (lessonId: string) => {
    try {
      const res = await adminApi.generateLiveStreamCredentials(lessonId);
      if (res.success && res.data) setStreamCreds(res.data);
    } catch (e: any) {
      setError(e.message);
    }
  };

  const getLessonIcon = (type: string) => {
    switch (type) {
      case 'pdf': return <FileText className="w-4 h-4 text-amber-600" />;
      case 'quiz': return <HelpCircle className="w-4 h-4 text-indigo-600" />;
      case 'assignment': return <ClipboardCheck className="w-4 h-4 text-emerald-600" />;
      default: return <Video className="w-4 h-4 text-blue-600" />;
    }
  };

  if (loading) {
    return (
      <Container>
        <LoadingState message="Loading course builder..." size="lg" />
      </Container>
    );
  }

  if (!course) {
    return (
      <Container>
        <ErrorState
          message={error || 'Course not found'}
          action={<Button onClick={() => router.push('/admin/courses')}>Back to Courses</Button>}
        />
      </Container>
    );
  }

  const totalLessons = (course.sections || []).reduce((sum, s) => sum + (s.lessons?.length || 0), 0);

  return (
    <Container size="xl" className="space-y-6">
      <div className="flex items-center justify-between">
        <Link
          href="/admin/courses"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
        >
          <ChevronLeft className="w-4 h-4" />
          Back to All Courses
        </Link>
        <div className="flex items-center gap-2">
          <Badge variant={course.isPublished ? 'success' : 'warning'} size="sm" dot>
            {course.isPublished ? 'Published' : 'Draft'}
          </Badge>
          <Link
            href={`/courses/${course.id}`}
            target="_blank"
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50"
          >
            Preview Live <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      <PageHeader
        title={course.title}
        description={`${course.sections?.length || 0} Sections • ${totalLessons} Lessons • Type: ${course.type}`}
        action={
          <Button variant="primary" size="sm" onClick={openNewSection}>
            <Plus className="w-4 h-4 mr-1.5" />
            Add Section
          </Button>
        }
      />

      {statusMessage && <Alert variant="success">{statusMessage}</Alert>}
      {error && (
        <Alert variant="danger" dismissible onDismiss={() => setError(null)}>
          {error}
        </Alert>
      )}

      <Tabs
        activeKey={activeTab}
        onChange={(k) => setActiveTab(k as 'curriculum' | 'settings')}
        variant="line"
        items={[
          {
            key: 'curriculum',
            label: `Curriculum (${course.sections?.length || 0} Sections)`,
            children: (
              <div className="space-y-4 mt-4" onDragEnd={() => setDragged(null)}>
                {reorderError && <p role="alert" className="text-sm text-red-700">{reorderError}</p>}
                {!course.sections || course.sections.length === 0 ? (
                  <Card className="p-12 text-center">
                    <p className="text-sm font-semibold text-slate-800 mb-1">No sections yet</p>
                    <p className="text-xs text-slate-500 mb-4">
                      Start building your course by adding your first section.
                    </p>
                    <Button variant="primary" size="sm" onClick={openNewSection}>
                      <Plus className="w-4 h-4 mr-1.5" />
                      Create First Section
                    </Button>
                  </Card>
                ) : (
                  course.sections.map((sec, idx) => (
                    <Card key={sec.id} className="overflow-hidden" padding="none">
                      {/* Section Header */}
                      <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3"
                        onDragOver={event => { if (dragged && !dragged.sectionId) event.preventDefault(); }}
                        onDrop={event => dropItem(event, idx)}>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-400">SECTION {idx + 1}</span>
                            <h3 className="admin-subheading text-slate-900">{sec.title}</h3>
                            <Badge variant="info" size="xs">{sec.lessons?.length || 0} lessons</Badge>
                          </div>
                          {sec.description && (
                            <p className="text-xs text-slate-500 mt-0.5">{sec.description}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <ReorderControls label={sec.title} index={idx} count={course.sections.length} busy={reordering}
                            onDrag={event => startDrag(event, { id: sec.id })} onMove={offset => void moveItem({ id: sec.id }, idx + offset)} />
                          <Button variant="primary" size="xs" onClick={() => openNewLesson(sec.id)}>
                            <Plus className="w-3.5 h-3.5 mr-1" />
                            Add Lesson
                          </Button>
                          <Button variant="outline" size="xs" onClick={() => openEditSection(sec)}>
                            <Edit3 className="w-3.5 h-3.5" />
                          </Button>
                          <Button variant="danger" size="xs" onClick={() => handleDeleteSection(sec.id)}>
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>

                      {/* Lessons List */}
                      {!sec.lessons || sec.lessons.length === 0 ? (
                        <div className="px-5 py-6 text-center text-xs text-slate-500">
                          No lessons in this section yet. Click <strong>Add Lesson</strong> to add video, PDF, quiz, or assignment.
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100">
                          {sec.lessons.map((les, lessonIndex) => (
                            <div
                              key={les.id}
                              className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70"
                              onDragOver={event => { if (dragged?.sectionId === sec.id) event.preventDefault(); }}
                              onDrop={event => dropItem(event, lessonIndex, sec.id)}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                {getLessonIcon(les.type)}
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <p className="text-sm font-medium text-slate-900 truncate">{les.title}</p>
                                    {les.isFree && <Badge variant="success" size="xs">Free Preview</Badge>}
                                    {les.liveStatus && <Badge variant="warning" size="xs">{les.liveStatus}</Badge>}
                                  </div>
                                  <p className="text-xs text-slate-500">
                                    {les.type} • {les.duration || '10 mins'}
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <ReorderControls label={les.title} index={lessonIndex} count={sec.lessons.length} busy={reordering}
                                  onDrag={event => startDrag(event, { id: les.id, sectionId: sec.id })}
                                  onMove={offset => void moveItem({ id: les.id, sectionId: sec.id }, lessonIndex + offset)} />
                                <Button variant="secondary" size="xs" onClick={() => handleStreamCreds(les.id)} title="OBS Live Stream Credentials">
                                  <Radio className="w-3.5 h-3.5 mr-1" />
                                  OBS
                                </Button>
                                <Button variant="outline" size="xs" onClick={() => openEditLesson(sec.id, les)}>
                                  Edit
                                </Button>
                                <Button variant="danger" size="xs" onClick={() => handleDeleteLesson(les.id)}>
                                  Delete
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="px-5 py-3 bg-slate-50/70 border-t border-slate-100 flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-500 mr-1">+ Add activity:</span>
                        {[
                          { type: 'video', label: 'Video', icon: <Video className="w-3.5 h-3.5 text-blue-600" /> },
                          { type: 'live', label: 'Live Class (RTMP)', icon: <Radio className="w-3.5 h-3.5 text-rose-600" /> },
                          { type: 'pdf', label: 'PDF / Notes', icon: <FileText className="w-3.5 h-3.5 text-amber-600" /> },
                          { type: 'quiz', label: 'Quiz', icon: <HelpCircle className="w-3.5 h-3.5 text-purple-600" /> },
                          { type: 'assignment', label: 'Assignment', icon: <ClipboardCheck className="w-3.5 h-3.5 text-emerald-600" /> },
                        ].map((act) => (
                          <button
                            key={act.type}
                            type="button"
                            onClick={() => openNewLesson(sec.id, act.type)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700 transition-colors"
                          >
                            {act.icon}
                            {act.label}
                          </button>
                        ))}
                      </div>
                    </Card>
                  ))
                )}
              </div>
            ),
          },
          {
            key: 'settings',
            label: 'Course Settings & Pricing',
            children: (
              <Card className="mt-4">
                <form onSubmit={handleSaveCourse} className="space-y-4">
                  <div className="grid sm:grid-cols-2 gap-4">
                    <Input
                      label="Course Title *"
                      value={courseForm.title}
                      onChange={(e) => setCourseForm({ ...courseForm, title: e.target.value })}
                      required
                    />
                    <Select
                      label="Type"
                      value={courseForm.type}
                      onChange={(e) => setCourseForm({ ...courseForm, type: e.target.value })}
                      options={[
                        { value: 'course', label: 'Course' },
                        { value: 'exam', label: 'Exam' },
                        { value: 'entrance_exam', label: 'Entrance Exam' },
                        { value: 'test_series', label: 'Test Series' },
                      ]}
                    />
                  </div>
                  <Textarea
                    label="Description"
                    value={courseForm.description}
                    onChange={(e) => setCourseForm({ ...courseForm, description: e.target.value })}
                  />
                  <div className="grid sm:grid-cols-3 gap-4">
                    <Input
                      label="Duration"
                      value={courseForm.duration}
                      onChange={(e) => setCourseForm({ ...courseForm, duration: e.target.value })}
                      placeholder="e.g. 12 weeks"
                    />
                    <Input
                      label="Price (₹)"
                      type="number"
                      value={courseForm.price}
                      onChange={(e) => setCourseForm({ ...courseForm, price: parseFloat(e.target.value) || 0 })}
                    />
                    <Input
                      label="Discounted Price (₹)"
                      type="number"
                      value={courseForm.discountedPrice}
                      onChange={(e) => setCourseForm({ ...courseForm, discountedPrice: e.target.value })}
                    />
                  </div>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <Input
                      label="Badge"
                      value={courseForm.badge}
                      onChange={(e) => setCourseForm({ ...courseForm, badge: e.target.value })}
                      placeholder="e.g. Popular, New"
                    />
                    <Input
                      label="Thumbnail URL"
                      value={courseForm.thumbnailUrl}
                      onChange={(e) => setCourseForm({ ...courseForm, thumbnailUrl: e.target.value })}
                      placeholder="https://..."
                    />
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={courseForm.isPublished}
                      onChange={(e) => setCourseForm({ ...courseForm, isPublished: e.target.checked })}
                      className="w-4 h-4 rounded border-slate-300"
                    />
                    <span className="text-sm text-slate-800 font-medium">Published (visible on public website)</span>
                  </label>
                  <div className="pt-3 border-t border-slate-200 flex justify-end">
                    <Button type="submit" variant="primary" loading={savingSettings}>
                      Save Course Settings
                    </Button>
                  </div>
                </form>

                {/* Batch / Course Access Code */}
                <div className="mt-6 pt-5 border-t border-slate-200 space-y-2">
                  <h3 className="text-sm font-bold text-slate-900">Batch Access Code (Optional)</h3>
                  <p className="text-xs text-slate-500">
                    Share this code with private batch students so they can enroll free from the course page or their Student Dashboard. Leave blank &amp; save to disable.
                  </p>
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="flex-1 min-w-[200px]">
                      <Input
                        label="Access Code"
                        placeholder="e.g. BATCH2027"
                        value={accessCode}
                        onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      loading={savingCode}
                      onClick={async () => {
                        setSavingCode(true);
                        setError(null);
                        setStatusMessage(null);
                        try {
                          const res = await lmsApi.setCourseAccessCode(courseId, accessCode.trim());
                          setStatusMessage(res.data?.accessCode ? `Access code saved: ${res.data.accessCode}` : 'Access code cleared.');
                        } catch (err: any) {
                          setError(err?.message || 'Failed to save access code.');
                        } finally {
                          setSavingCode(false);
                        }
                      }}
                    >
                      Save Code
                    </Button>
                  </div>
                </div>
              </Card>
            ),
          },
        ]}
      />

      {/* Section Modal */}
      <Modal
        isOpen={sectionModalOpen}
        onClose={() => setSectionModalOpen(false)}
        title={editingSection ? 'Edit Section' : 'New Section'}
        size="md"
      >
        <form onSubmit={handleSaveSection} className="space-y-4">
          <Input
            label="Section Title *"
            value={sectionForm.title}
            onChange={(e) => setSectionForm({ ...sectionForm, title: e.target.value })}
            required
            placeholder="e.g. Module 1: Fundamentals"
          />
          <Textarea
            label="Description"
            value={sectionForm.description}
            onChange={(e) => setSectionForm({ ...sectionForm, description: e.target.value })}
            placeholder="Optional summary"
          />
          <Input
            label="Order Index"
            type="number"
            min={1}
            value={sectionForm.orderIndex}
            onChange={(e) => setSectionForm({ ...sectionForm, orderIndex: parseInt(e.target.value) || 1 })}
          />
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <Button type="button" variant="secondary" onClick={() => setSectionModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={sectionSaving}>
              {editingSection ? 'Update Section' : 'Create Section'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Lesson Modal */}
      <Modal
        isOpen={lessonModalOpen}
        onClose={() => setLessonModalOpen(false)}
        title={editingLesson ? 'Edit Lesson' : 'Add Lesson'}
        size="md"
      >
        <form onSubmit={handleSaveLesson} className="space-y-4">
          <Input
            label="Lesson Title *"
            value={lessonForm.title}
            onChange={(e) => setLessonForm({ ...lessonForm, title: e.target.value })}
            required
            placeholder="e.g. 1.1 Introduction"
          />
          <Select
            label="Lesson Type"
            value={lessonForm.type}
            onChange={(e) => setLessonForm({ ...lessonForm, type: e.target.value })}
            options={LESSON_TYPES}
          />
          <Input
            label="Video / Content URL"
            value={lessonForm.videoUrl}
            onChange={(e) => setLessonForm({ ...lessonForm, videoUrl: e.target.value })}
            placeholder="https://..."
          />
          <Input
            label="Duration"
            value={lessonForm.duration}
            onChange={(e) => setLessonForm({ ...lessonForm, duration: e.target.value })}
            placeholder="15 mins"
          />
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={lessonForm.isFree}
              onChange={(e) => setLessonForm({ ...lessonForm, isFree: e.target.checked })}
              className="w-4 h-4 rounded border-slate-300"
            />
            <span className="text-sm text-slate-800">Free preview (visible without enrollment)</span>
          </label>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <Button type="button" variant="secondary" onClick={() => setLessonModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={lessonSaving}>
              {editingLesson ? 'Update Lesson' : 'Add Lesson'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Stream Credentials Modal */}
      <Modal
        isOpen={!!streamCreds}
        onClose={() => setStreamCreds(null)}
        title="OBS Live Stream Credentials"
        size="md"
      >
        {streamCreds && (
          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-100">
              <p className="font-semibold text-slate-600 mb-1">RTMP Server URL</p>
              <code className="break-all text-slate-900">{streamCreds.rtmpServerUrl}</code>
            </div>
            <div className="p-3 rounded-xl bg-slate-100">
              <p className="font-semibold text-slate-600 mb-1">Stream Key</p>
              <code className="break-all text-slate-900">{streamCreds.streamKey}</code>
            </div>
            <div className="p-3 rounded-xl bg-slate-100">
              <p className="font-semibold text-slate-600 mb-1">HLS Playback URL</p>
              <code className="break-all text-slate-900">{streamCreds.playbackHlsUrl}</code>
            </div>
            <div className="flex justify-end pt-2">
              <Button variant="primary" size="sm" onClick={() => setStreamCreds(null)}>Done</Button>
            </div>
          </div>
        )}
      </Modal>
    </Container>
  );
}
