'use client';

import { useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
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
  course?: Course;
  lessons?: Lesson[];
  createdAt?: string;
  updatedAt?: string;
}

interface Lesson {
  id: string;
  title: string;
  type: string;
  duration: string;
  isFree: boolean;
  isPublished: boolean;
  sectionId?: string;
}

interface SectionForm {
  title: string;
  description: string;
  orderIndex: number;
}

const courseTypeLabels: Record<string, string> = {
  course: 'Course',
  exam: 'Exam',
  entrance_exam: 'Entrance Exam',
  test_series: 'Test Series',
};

export default function AdminSectionsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [courses, setCourses] = useState<Course[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteSectionId, setDeleteSectionId] = useState<string | null>(null);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingSection, setEditingSection] = useState<Section | null>(null);
  const [form, setForm] = useState<SectionForm>({
    title: '',
    description: '',
    orderIndex: 1,
  });
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Get courseId from URL params
  useEffect(() => {
    const cid = searchParams.get('courseId');
    if (cid) {
      setSelectedCourseId(cid);
    }
  }, [searchParams]);

  // Load courses
  useEffect(() => {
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
    loadCourses();
  }, []);

  // Load sections when course is selected
  useEffect(() => {
    if (!selectedCourseId) return;

    const loadSections = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await adminApi.getSections(selectedCourseId);
        if (data.success) {
          setSections(data.data || []);
        } else {
          setError(data.error || 'Failed to load sections');
        }
      } catch (e: any) {
        setError(e.message || 'Failed to load sections');
      } finally {
        setLoading(false);
      }
    };
    loadSections();
  }, [selectedCourseId]);

  const handleRefresh = () => {
    if (selectedCourseId) {
      const loadSections = async () => {
        setLoading(true);
        setError(null);
        try {
          const data = await adminApi.getSections(selectedCourseId);
          if (data.success) {
            setSections(data.data || []);
          } else {
            setError(data.error || 'Failed to load sections');
          }
        } catch (e: any) {
          setError(e.message || 'Failed to load sections');
        } finally {
          setLoading(false);
        }
      };
      loadSections();
    }
  };

  const handleEdit = (section: Section) => {
    setEditingSection(section);
    setForm({
      title: section.title,
      description: section.description || '',
      orderIndex: section.orderIndex || 1,
    });
    setEditModalOpen(true);
  };

  const handleDelete = (section: Section) => {
    setDeleteSectionId(section.id);
    setDeleteModalOpen(true);
  };

  const handleCourseChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newCourseId = e.target.value;
    setSelectedCourseId(newCourseId);
    setSections([]);
  };

  const confirmDelete = async () => {
    if (!deleteSectionId) return;

    try {
      const data = await adminApi.deleteSection(deleteSectionId);
      if (data.success) {
        setSections(sections.filter(s => s.id !== deleteSectionId));
        setDeleteModalOpen(false);
        setDeleteSectionId(null);
      } else {
        setError(data.error || 'Failed to delete section');
      }
    } catch (e: any) {
      setError(e.message || 'Failed to delete section');
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormLoading(true);
    setFormError(null);

    if (!selectedCourseId) {
      setFormError('Please select a course');
      setFormLoading(false);
      return;
    }

    try {
      if (editingSection) {
        const data = await adminApi.updateSection(editingSection.id, form);
        if (!data.success) {
          setFormError(data.error || 'Failed to update section');
          return;
        }
        setSections(sections.map(s =>
          s.id === editingSection.id ? { ...s, ...form } : s
        ));
      } else {
        const data = await adminApi.createSection(selectedCourseId, form);
        if (!data.success) {
          setFormError(data.error || 'Failed to create section');
          return;
        }
        setSections([...sections, data.data]);
      }
      setEditModalOpen(false);
      setEditingSection(null);
      setForm({ title: '', description: '', orderIndex: 1 });
    } catch (e: any) {
      setFormError(e.message || 'An error occurred');
    } finally {
      setFormLoading(false);
    }
  };

  const handleCreateNew = () => {
    setEditingSection(null);
    setForm({
      title: '',
      description: '',
      orderIndex: sections.length > 0 ? Math.max(...sections.map(s => s.orderIndex || 1)) + 1 : 1,
    });
    setEditModalOpen(true);
  };

  const handleLessonsClick = (sectionId: string) => {
    router.push(`/admin/sections/${sectionId}?courseId=${selectedCourseId}`);
  };

  const filteredSections = sections.filter(section => {
    const matchesSearch = section.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          (section.description || '').toLowerCase().includes(searchTerm.toLowerCase());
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
        title="Section Management"
        description="Manage sections and lessons within courses"
        action={
          selectedCourseId && (
            <Button
              onClick={handleCreateNew}
              variant="primary"
              icon={
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M10 3a1 1 0 011 1v5h5a1 1 0 110 2h-5v5a1 1 0 11-2 0v-5H4a1 1 0 110-2h5V4a1 1 0 011-1z" clipRule="evenodd" />
                </svg>
              }
            >
              New Section
            </Button>
          )
        }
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
                label: `${course.title} (${courseTypeLabels[course.type] || course.type})`
              })),
            ]}
          />
          {selectedCourseId && (
            <Input
              label="Search Sections"
              placeholder="Filter sections by title..."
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
              <p className="text-slate-600">Select a course to manage its sections</p>
            </div>
          </Card>
        </Section>
      ) : (
        <>
          {/* Stats Summary */}
          <Section>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Card>
                <div className="text-center py-4">
                  <p className="text-2xl font-bold text-black">{sections.length}</p>
                  <p className="text-sm text-black/60">Total Sections</p>
                </div>
              </Card>
              <Card>
                <div className="text-center py-4">
                  <p className="text-2xl font-bold text-blue-600">
                    {sections.reduce((sum, s) => sum + (s.lessons?.length || 0), 0)}
                  </p>
                  <p className="text-sm text-black/60">Total Lessons</p>
                </div>
              </Card>
              <Card>
                <div className="text-center py-4">
                  <p className="text-2xl font-bold text-green-600">
                    {sections.filter(s => s.lessons && s.lessons.length > 0).length}
                  </p>
                  <p className="text-sm text-black/60">Sections with Lessons</p>
                </div>
              </Card>
            </div>
          </Section>

          {/* Sections Table */}
          <Section>
            <Card>
              <div className="overflow-x-auto">
                <Table
                  columns={[
                    {
                      key: 'title',
                      header: 'Title',
                      render: (row: Section) => (
                        <div>
                          <p className="font-semibold text-black">{row.title}</p>
                          {row.description && (
                            <p className="text-xs text-black/60 truncate max-w-[200px]">{row.description}</p>
                          )}
                        </div>
                      ),
                    },
                    {
                      key: 'lessons',
                      header: 'Lessons',
                      render: (row: Section) => {
                        const lessonCount = row.lessons?.length || 0;
                        return <Badge variant={lessonCount > 0 ? 'success' : 'default'} size="sm">{lessonCount}</Badge>;
                      },
                    },
                    {
                      key: 'order',
                      header: 'Order',
                      render: (row: Section) => row.orderIndex || '-',
                    },
                    {
                      key: 'actions',
                      header: 'Actions',
                      render: (row: Section) => (
                        <div className="flex flex-wrap gap-1.5">
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() => handleEdit(row)}
                          >
                            Edit
                          </Button>
                          <Button
                            variant="secondary"
                            size="xs"
                            onClick={() => handleLessonsClick(row.id)}
                          >
                            Lessons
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
                  data={filteredSections}
                  keyExtractor={(row) => row.id}
                  emptyMessage={
                    searchTerm
                      ? 'No sections match your search'
                      : 'No sections created yet. Click "New Section" to get started!'
                  }
                />
              </div>
            </Card>
          </Section>

          {/* Delete Confirmation Modal */}
          <Modal
            isOpen={deleteModalOpen}
            onClose={() => setDeleteModalOpen(false)}
            title="Delete Section?"
            description="This action cannot be undone. All lessons in this section will be deleted."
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
                Delete Section
              </Button>
            </div>
          </Modal>

          {/* Edit/Create Modal */}
          <Modal
            isOpen={editModalOpen}
            onClose={() => setEditModalOpen(false)}
            title={editingSection ? 'Edit Section' : 'New Section'}
            description={editingSection ? 'Update section details' : 'Create a new section'}
            size="lg"
          >
            {formError && (
              <div className="mb-4">
                <Alert variant="danger">Error: {formError}</Alert>
              </div>
            )}
            <form onSubmit={handleFormSubmit} className="space-y-4">
              <div>
                <Input
                  label="Section Title *"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  required
                  placeholder="Enter section title"
                />
              </div>
              <Textarea
                label="Description"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Section description (optional)"
              />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Input
                    label="Order Index"
                    type="number"
                    value={form.orderIndex}
                    onChange={(e) => setForm({ ...form, orderIndex: parseInt(e.target.value) || 1 })}
                    placeholder="1"
                    min={1}
                  />
                </div>
              </div>
              <div className="flex gap-3 justify-end pt-4 border-t border-neutral-200">
                <Button type="button" variant="secondary" onClick={() => setEditModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" loading={formLoading}>
                  {editingSection ? 'Update Section' : 'Create Section'}
                </Button>
              </div>
            </form>
          </Modal>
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