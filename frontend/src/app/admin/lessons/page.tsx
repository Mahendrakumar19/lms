'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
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
  orderIndex: number;
  courseId?: string;
  lessons?: Lesson[];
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
  createdAt?: string;
  updatedAt?: string;
}

interface LessonForm {
  title: string;
  type: string;
  videoUrl: string;
  duration: string;
  isFree: boolean;
}

interface SectionForm {
  title: string;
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

export default function AdminLessonsOverviewPage() {
  const router = useRouter();
  const [courses, setCourses] = useState<Course[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [deleteSectionModalOpen, setDeleteSectionModalOpen] = useState(false);
  const [deleteSectionId, setDeleteSectionId] = useState<string | null>(null);
  const [editSectionModalOpen, setEditSectionModalOpen] = useState(false);
  const [editingSection, setEditingSection] = useState<Section | null>(null);
  const [sectionForm, setSectionForm] = useState<SectionForm>({ title: '' });
  const [sectionFormLoading, setSectionFormLoading] = useState(false);
  const [sectionFormError, setSectionFormError] = useState<string | null>(null);

  useEffect(() => {
    loadCourses();
  }, []);

  const loadCourses = async () => {
    setLoading(true);
    try {
      const data = await adminApi.getCourses(true);
      if (data.success) {
        setCourses(data.data || []);
      }
    } catch (e: any) {
      console.error('Failed to load courses:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!selectedCourseId) {
      setSections([]);
      setLessons([]);
      return;
    }

    loadCourseSectionsAndLessons(selectedCourseId);
  }, [selectedCourseId]);

  const loadCourseSectionsAndLessons = async (courseId: string) => {
    setLoading(true);
    setError(null);
    try {
      const sectionsData = await adminApi.getSections(courseId);
      if (sectionsData.success) {
        setSections(sectionsData.data || []);

        // Load course details to get lessons
        const courseData = await adminApi.getCourseDetail(courseId);
        if (courseData.success && courseData.data) {
          const courseWithLessons = courseData.data as any;
          // Flatten all lessons from all sections
          const allLessons = (courseWithLessons.sections || [])
            .flatMap((s: any) => s.lessons || [])
            .map((l: any) => ({
              id: l.id,
              title: l.title,
              type: l.type,
              duration: l.duration,
              durationSeconds: l.durationSeconds,
              isFree: l.isFree,
              isPublished: l.isPublished,
              sectionId: l.sectionId,
              courseId: courseId,
              videoUrl: l.videoUrl,
              liveStatus: l.liveStatus,
              createdAt: l.createdAt,
              updatedAt: l.updatedAt,
            }));
          setLessons(allLessons);
        }
      } else {
        setError(sectionsData.error || 'Failed to load sections');
      }
    } catch (e: any) {
      setError(e.message || 'Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  const handleCourseChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newCourseId = e.target.value;
    setSelectedCourseId(newCourseId);
  };

  const handleSectionEdit = (section: Section) => {
    setEditingSection(section);
    setSectionForm({ title: section.title || '' });
    setEditSectionModalOpen(true);
  };

  const handleSectionDelete = (section: Section) => {
    setDeleteSectionId(section.id);
    setDeleteSectionModalOpen(true);
  };

  const confirmSectionDelete = async () => {
    if (!deleteSectionId) return;
    try {
      const data = await adminApi.deleteSection(deleteSectionId);
      if (data.success) {
        setSections(sections.filter(s => s.id !== deleteSectionId));
        setDeleteSectionModalOpen(false);
        setDeleteSectionId(null);
      } else {
        setError(data.error || 'Failed to delete section');
      }
    } catch (e: any) {
      setError(e.message || 'Failed to delete section');
    }
  };

  const handleSectionFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSectionFormLoading(true);
    setSectionFormError(null);

    if (!selectedCourseId) return;

    try {
      if (editingSection) {
        const data = await adminApi.updateSection(editingSection.id, sectionForm);
        if (!data.success) {
          setSectionFormError(data.error || 'Failed to update section');
          return;
        }
      } else {
        const data = await adminApi.createSection(selectedCourseId, sectionForm);
        if (!data.success) {
          setSectionFormError(data.error || 'Failed to create section');
          return;
        }
      }
      setEditSectionModalOpen(false);
      setEditingSection(null);
      setSectionForm({ title: '' });
      // Reload sections
      loadCourseSectionsAndLessons(selectedCourseId);
    } catch (e: any) {
      setSectionFormError(e.message || 'An error occurred');
    } finally {
      setSectionFormLoading(false);
    }
  };

  const handleLessonClick = (lesson: Lesson) => {
    router.push(`/admin/sections/${lesson.sectionId}?courseId=${selectedCourseId}`);
  };

  const handleSectionClick = (section: Section) => {
    router.push(`/admin/sections/${section.id}`);
  };

  const filteredLessons = lessons.filter(lesson => {
    const matchesSearch = lesson.title.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesSearch;
  });

  if (loading && !selectedCourseId) {
    return (
      <Container>
        <LoadingState message="Loading courses..." size="lg" />
      </Container>
    );
  }

  const selectedCourse = courses.find(c => c.id === selectedCourseId);

  return (
    <Container size="xl">
      <PageHeader
        title="Lesson Management"
        description="Manage all lessons across courses"
      />

      {/* Course Selection Filter */}
      <Section>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Select
            label="Select Course"
            placeholder="Choose a course..."
            value={selectedCourseId}
            onChange={handleCourseChange}
            options={[
              { value: '', label: 'Select a course...' },
              ...courses.map(course => ({
                value: course.id,
                label: `${course.title}`
              })),
            ]}
          />
          {selectedCourseId && (
            <Input
              label="Search Lessons"
              placeholder="Filter lessons by title..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          )}
        </div>
      </Section>

      {!selectedCourseId ? (
        <Section>
          <Card>
            <div className="text-center py-8">
              <p className="text-slate-600">Select a course to manage its lessons</p>
            </div>
          </Card>
        </Section>
      ) : (
        <>
          {/* Stats Summary */}
          <Section>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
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
              <Card>
                <div className="text-center py-4">
                  <p className="text-2xl font-bold text-blue-600">{sections.length}</p>
                  <p className="text-sm text-black/60">Sections</p>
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
                          <p className="text-xs text-black/60">Section: {sections.find(s => s.id === row.sectionId)?.title || '-'}</p>
                        </div>
                      ),
                    },
                    {
                      key: 'type',
                      header: 'Type',
                      render: (row: Lesson) => (
                        <Badge variant="default" size="sm">{row.type}</Badge>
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
                      header: 'Live',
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
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => handleLessonClick(row)}
                        >
                          Details
                        </Button>
                      ),
                    },
                  ]}
                  data={filteredLessons}
                  keyExtractor={(row) => row.id}
                  emptyMessage={
                    searchTerm
                      ? 'No lessons match your search'
                      : 'No lessons in this course. Create a section first.'
                  }
                />
              </div>
            </Card>
          </Section>
        </>
      )}

      {error && (
        <Section>
          <Alert variant="danger">{error}</Alert>
        </Section>
      )}
    </Container>
  );
}