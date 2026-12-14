'use client';

import { useState, useEffect } from 'react';
import { useRouter, useParams, useSearchParams } from 'next/navigation';
import { adminApi } from '@/services/api';
import {
  Container,
  Card,
  Badge,
  Table,
  Modal,
  Button,
  Input,
  Select,
  Alert,
  LoadingState,
  ErrorState,
  PageHeader,
  Section,
  Textarea,
} from '@/components/ui/design-system';

interface Course {
  id: string;
  title: string;
  type: string;
}

interface Section {
  id: string;
  title: string;
  description?: string;
  courseId?: string;
  course?: Course;
}

interface Lesson {
  id: string;
  title: string;
  type: string;
  duration: string;
  durationSeconds?: number;
  isFree: boolean;
  isPublished: boolean;
  sectionId?: string;
  courseId?: string;
  videoUrl?: string;
  liveStatus?: string;
  liveClassType?: string;
  liveScheduledAt?: string;
  liveMeetingUrl?: string;
  liveStreamKey?: string;
  playbackHlsUrl?: string;
  customRtmpUrl?: string;
  notesPdfUrl?: string;
  dppPdfUrl?: string;
  recordingUrl?: string;
  createdAt?: string;
  updatedAt?: string;
}

interface LessonForm {
  title: string;
  type: string;
  videoUrl: string;
  duration: string;
  isFree: boolean;
  liveClassType?: string;
  liveScheduledAt?: string;
  liveMeetingUrl?: string;
}

const lessonTypeOptions = [
  { value: 'video', label: 'Video Lesson' },
  { value: 'pdf', label: 'PDF Document' },
  { value: 'quiz', label: 'Quiz' },
  { value: 'assignment', label: 'Assignment' },
];

const liveStatusOptions = [
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'live', label: 'Live' },
  { value: 'ended', label: 'Ended' },
];

export default function AdminLessonsPage() {
  const router = useRouter();
  const params = useParams();
  const searchParams = useSearchParams();
  const sectionId = params.sectionId as string;

  const [section, setSection] = useState<Section | null>(null);
  const [course, setCourse] = useState<Course | null>(null);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteLessonId, setDeleteLessonId] = useState<string | null>(null);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingLesson, setEditingLesson] = useState<Lesson | null>(null);
  const [form, setForm] = useState<LessonForm>({
    title: '',
    type: 'video',
    videoUrl: '',
    duration: '10 mins',
    isFree: false,
  });
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [streamCreds, setStreamCreds] = useState<any | null>(null);

  useEffect(() => {
    if (!sectionId) return;
    loadSectionAndLessons();
  }, [sectionId]);

  const loadSectionAndLessons = async () => {
    setLoading(true);
    setError(null);
    try {
      const detail = await adminApi.getSectionDetail(sectionId);
      if (detail.success && detail.data) {
        setSection(detail.data);
        setCourse(detail.data.course || null);
        setLessons(detail.data.lessons || []);
      } else {
        setError(detail.error || 'Section not found');
      }
    } catch (e: any) {
      setError(e.message || 'Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  const handleRefresh = () => {
    loadSectionAndLessons();
  };

  const handleEdit = (lesson: Lesson) => {
    setEditingLesson(lesson);
    setForm({
      title: lesson.title,
      type: lesson.type || 'video',
      videoUrl: lesson.videoUrl || '',
      duration: lesson.duration || '10 mins',
      isFree: lesson.isFree || false,
      liveClassType: lesson.liveClassType,
      liveScheduledAt: lesson.liveScheduledAt,
      liveMeetingUrl: lesson.liveMeetingUrl || '',
    });
    setEditModalOpen(true);
  };

  const handleDelete = (lesson: Lesson) => {
    setDeleteLessonId(lesson.id);
    setDeleteModalOpen(true);
  };

  const confirmDelete = async () => {
    if (!deleteLessonId) return;

    try {
      const data = await adminApi.deleteLesson(deleteLessonId);
      if (data.success) {
        setLessons(lessons.filter(l => l.id !== deleteLessonId));
        setDeleteModalOpen(false);
        setDeleteLessonId(null);
      } else {
        setError(data.error || 'Failed to delete lesson');
      }
    } catch (e: any) {
      setError(e.message || 'Failed to delete lesson');
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormLoading(true);
    setFormError(null);

    if (!sectionId) {
      setFormError('Section ID required');
      setFormLoading(false);
      return;
    }

    try {
      const lessonData = {
        ...form,
        sectionId,
        courseId: section?.courseId,
      };

      if (editingLesson) {
        const data = await adminApi.updateLesson(editingLesson.id, lessonData);
        if (!data.success) {
          setFormError(data.error || 'Failed to update lesson');
          return;
        }
        setLessons(lessons.map(l =>
          l.id === editingLesson.id ? { ...l, ...form } : l
        ));
      } else {
        const data = await adminApi.createLesson(sectionId, lessonData);
        if (!data.success) {
          setFormError(data.error || 'Failed to create lesson');
          return;
        }
        setLessons([...lessons, data.data]);
      }
      setEditModalOpen(false);
      setEditingLesson(null);
      setForm({
        title: '',
        type: 'video',
        videoUrl: '',
        duration: '10 mins',
        isFree: false,
      });
    } catch (e: any) {
      setFormError(e.message || 'An error occurred');
    } finally {
      setFormLoading(false);
    }
  };

  const handleCreateNew = () => {
    setEditingLesson(null);
    setForm({
      title: '',
      type: 'video',
      videoUrl: '',
      duration: '10 mins',
      isFree: false,
    });
    setEditModalOpen(true);
  };

  const handleGenerateStreamCredentials = async (lessonId: string) => {
    try {
      const data = await adminApi.generateLiveStreamCredentials(lessonId);
      if (data.success && data.data) {
        setStreamCreds(data.data);
      }
    } catch (e: any) {
      setError(e.message || 'Failed to generate stream credentials');
    }
  };

  const handleUpdateLiveStatus = async (lesson: Lesson) => {
    const newStatus = prompt('Enter new status (scheduled, live, ended):', lesson.liveStatus || 'scheduled');
    if (newStatus && ['scheduled', 'live', 'ended'].includes(newStatus)) {
      try {
        const data = await adminApi.updateLiveStatus(lesson.id, newStatus as 'scheduled' | 'live' | 'ended');
        if (data.success) {
          setLessons(lessons.map(l =>
            l.id === lesson.id ? { ...l, liveStatus: newStatus } : l
          ));
        }
      } catch (e: any) {
        setError(e.message || 'Failed to update live status');
      }
    }
  };

  const goBack = () => {
    const courseId = section?.courseId || searchParams.get('courseId');
    if (courseId) {
      router.push(`/admin/sections?courseId=${courseId}`);
    } else {
      router.push('/admin/sections');
    }
  };

  if (loading) {
    return (
      <Container>
        <LoadingState message="Loading lessons..." size="lg" />
      </Container>
    );
  }

  const filteredLessons = lessons.filter(lesson => {
    const matchesSearch = lesson.title.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesSearch;
  });

  return (
    <Container size="xl">
      <PageHeader
        title={section?.title || 'Lessons'}
        description={section ? `Lessons in section` : 'Manage lessons'}
        action={
          <Button
            onClick={handleCreateNew}
            variant="primary"
            icon={
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M10 3a1 1 0 011 1v5h5a1 1 0 110 2h-5v5a1 1 0 11-2 0v-5H4a1 1 0 110-2h5V4a1 1 0 011-1z" clipRule="evenodd" />
              </svg>
            }
          >
            New Lesson
          </Button>
        }
      />

      <Section>
        <Button variant="outline" onClick={goBack}>
          ← Back to Sections
        </Button>
      </Section>

      {section && (
        <Section>
          <Card>
            <div className="text-sm text-slate-600 flex items-center gap-2">
              <span className="font-medium">Section:</span>
              <span>{section.title}</span>
              {section.description && (
                <>
                  <span className="mx-2">|</span>
                  <span>{section.description}</span>
                </>
              )}
            </div>
          </Card>
        </Section>
      )}

      {/* Stats Summary */}
      <Section>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card>
            <div className="text-center py-4">
              <p className="text-2xl font-bold text-black">{lessons.length}</p>
              <p className="text-sm text-black/60">Total Lessons</p>
            </div>
          </Card>
          <Card>
            <div className="text-center py-4">
              <p className="text-2xl font-bold text-green-600">
                {lessons.filter(l => l.isPublished).length}
              </p>
              <p className="text-sm text-black/60">Published</p>
            </div>
          </Card>
          <Card>
            <div className="text-center py-4">
              <p className="text-2xl font-bold text-amber-600">
                {lessons.filter(l => l.liveStatus === 'live' || l.liveStatus === 'scheduled').length}
              </p>
              <p className="text-sm text-black/60">Live/Stream</p>
            </div>
          </Card>
        </div>
      </Section>

      {/* Lessons Table */}
      <Section>
        <Card>
          <div className="overflow-x-auto">
            <Table
              columns={[
                {
                  key: 'title',
                  header: 'Title',
                  render: (row: Lesson) => (
                    <div>
                      <p className="font-semibold text-black">{row.title}</p>
                      <p className="text-xs text-black/60">Type: {row.type}</p>
                    </div>
                  ),
                },
                {
                  key: 'status',
                  header: 'Status',
                  render: (row: Lesson) => {
                    const isPublished = Boolean(row.isPublished);
                    return (
                      <Badge variant={isPublished ? 'success' : 'default'} size="sm">
                        {isPublished ? 'Published' : 'Draft'}
                      </Badge>
                    );
                  },
                },
                {
                  key: 'live',
                  header: 'Live Status',
                  render: (row: Lesson) => row.liveStatus ? (
                    <Badge variant={row.liveStatus === 'live' ? 'info' : 'warning'} size="sm">
                      {row.liveStatus}
                    </Badge>
                  ) : '-',
                },
                {
                  key: 'duration',
                  header: 'Duration',
                  render: (row: Lesson) => row.duration || (row.durationSeconds ? `${Math.floor(row.durationSeconds / 60)} mins` : '-'),
                },
                {
                  key: 'actions',
                  header: 'Actions',
                  render: (row: Lesson) => (
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => handleEdit(row)}
                      >
                        Edit
                      </Button>
                      {row.liveStreamKey && (
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => handleUpdateLiveStatus(row)}
                        >
                          Live Status
                        </Button>
                      )}
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => handleGenerateStreamCredentials(row.id)}
                      >
                        Stream Creds
                      </Button>
                      <Button
                        variant="danger"
                        size="xs"
                        onClick={() => handleDelete(row)}
                      >
                        Delete
                      </Button>
                    </div>
                  ),
                },
              ]}
              data={filteredLessons}
              keyExtractor={(row) => row.id}
              emptyMessage={
                searchTerm
                  ? 'No lessons match your search'
                  : 'No lessons in this section. Click "New Lesson" to get started!'
              }
            />
          </div>
        </Card>
      </Section>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        title="Delete Lesson?"
        description="This action cannot be undone. You may want to delete associated live stream recordings first."
        size="sm"
      >
        <div className="flex gap-3 justify-end">
          <Button variant="secondary" onClick={() => setDeleteModalOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={formLoading}
            onClick={confirmDelete}
          >
            Delete Lesson
          </Button>
        </div>
      </Modal>

      {/* Edit/Create Modal */}
      <Modal
        isOpen={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        title={editingLesson ? 'Edit Lesson' : 'New Lesson'}
        description={editingLesson ? 'Update lesson details' : 'Create a new lesson'}
        size="lg"
      >
        {formError && (
          <div className="mb-4">
            <Alert variant="danger">Error: {formError}</Alert>
          </div>
        )}
        <form onSubmit={handleFormSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Input
                label="Lesson Title *"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                required
                placeholder="Enter lesson title"
              />
            </div>
            <div>
              <Select
                label="Lesson Type"
                options={lessonTypeOptions}
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value as any })}
              />
            </div>
          </div>

          <div>
            <Input
              label="Video URL"
              value={form.videoUrl}
              onChange={(e) => setForm({ ...form, videoUrl: e.target.value })}
              placeholder="https://example.com/video.mp4"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Input
                label="Duration"
                value={form.duration}
                onChange={(e) => setForm({ ...form, duration: e.target.value })}
                placeholder="e.g., 15 mins"
              />
            </div>
            <div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isFree}
                  onChange={(e) => setForm({ ...form, isFree: e.target.checked })}
                  className="w-4 h-4 rounded border border-neutral-300"
                />
                <span className="text-sm text-black">Make this lesson free</span>
              </label>
            </div>
          </div>

          <div className="flex gap-3 justify-end pt-4 border-t border-neutral-200">
            <Button type="button" variant="secondary" onClick={() => setEditModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={formLoading}>
              {editingLesson ? 'Update Lesson' : 'Create Lesson'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Stream Credentials Modal */}
      <Modal
        isOpen={!!streamCreds}
        onClose={() => setStreamCreds(null)}
        title="OBS Live Stream Credentials"
        description="Use these credentials in OBS Studio to stream directly to this lesson."
        size="md"
      >
        {streamCreds && (
          <div className="space-y-3 text-sm">
            <div className="p-3 rounded-xl bg-neutral-100 border border-neutral-200">
              <p className="text-xs font-semibold text-black/60 mb-1">RTMP Server URL</p>
              <code className="text-xs break-all text-black">{streamCreds.rtmpServerUrl}</code>
            </div>
            <div className="p-3 rounded-xl bg-neutral-100 border border-neutral-200">
              <p className="text-xs font-semibold text-black/60 mb-1">Stream Key</p>
              <code className="text-xs break-all text-black">{streamCreds.streamKey}</code>
            </div>
            <div className="p-3 rounded-xl bg-neutral-100 border border-neutral-200">
              <p className="text-xs font-semibold text-black/60 mb-1">HLS Playback URL</p>
              <code className="text-xs break-all text-black">{streamCreds.playbackHlsUrl}</code>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="primary" size="sm" onClick={() => setStreamCreds(null)}>Done</Button>
            </div>
          </div>
        )}
      </Modal>

      {error && (
        <Section>
          <Alert variant="danger">{error}</Alert>
        </Section>
      )}
    </Container>
  );
}