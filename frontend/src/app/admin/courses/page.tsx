'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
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
  description: string;
  type: string;
  slug: string;
  duration: string;
  price: number;
  discountedPrice: number | null;
  fee: string;
  thumbnailUrl: string | null;
  badge: string | null;
  isPublished: boolean | string;
  createdAt: string;
  updatedAt: string;
  sections?: Section[];
  lessons?: Lesson[];
  enrollments?: Enrollment[];
}

interface Section {
  id: string;
  title: string;
  orderIndex: number;
  lessons?: Lesson[];
}

interface Lesson {
  id: string;
  title: string;
  type: string;
  duration: string;
  isFree: boolean;
  isPublished: boolean;
}

interface Enrollment {
  id: string;
  userId: string;
  status: string;
}

// Helper to safely get enrollment count
function getEnrollmentCount(course: any): number {
  if (course.enrollments) {
    if (typeof course.enrollments === 'number') return course.enrollments;
    if (Array.isArray(course.enrollments)) return course.enrollments.length;
  }
  return 0;
}

// Helper to safely convert isPublished to boolean
function toBoolean(value: boolean | string | undefined): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return value === 'true';
  return false;
}

interface CourseForm {
  title: string;
  description: string;
  type: string;
  duration: string;
  price: number;
  fee: string;
  discountedPrice: number | null;
  thumbnailUrl: string | null;
  badge: string | null;
  isPublished: boolean | string;
}

const courseTypeOptions = [
  { value: 'course', label: 'Course' },
  { value: 'exam', label: 'Exam' },
  { value: 'entrance_exam', label: 'Entrance Exam' },
  { value: 'test_series', label: 'Test Series' },
];

export default function AdminCoursesPage() {
  const router = useRouter();
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedType, setSelectedType] = useState<string>('all');
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteCourseId, setDeleteCourseId] = useState<string | null>(null);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [form, setForm] = useState<CourseForm>({
    title: '',
    description: '',
    type: 'course',
    duration: '',
    price: 0,
    fee: '',
    discountedPrice: null,
    thumbnailUrl: null,
    badge: null,
    isPublished: true,
  });
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    loadCourses();
  }, []);

  const loadCourses = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await adminApi.getCourses(true);
      if (data.success) {
        setCourses(data.data || []);
      } else {
        setError(data.error || 'Failed to load courses');
      }
    } catch (e: any) {
      setError(e.message || 'Failed to load courses');
    } finally {
      setLoading(false);
    }
  };

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchTerm(e.target.value);
  };

  const handleTypeChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setSelectedType(e.target.value);
  };

  const handleRefresh = () => {
    loadCourses();
  };

  const handleEdit = (course: Course) => {
    setEditingCourse(course);
    setForm({
      title: course.title,
      description: course.description || '',
      type: course.type,
      duration: course.duration || '',
      price: course.price,
      fee: course.fee || '',
      discountedPrice: course.discountedPrice,
      thumbnailUrl: course.thumbnailUrl,
      badge: course.badge,
      isPublished: typeof course.isPublished === 'string' ? course.isPublished === 'true' : course.isPublished,
    });
    setEditModalOpen(true);
  };

  const handleDelete = (course: Course) => {
    setDeleteCourseId(course.id);
    setDeleteModalOpen(true);
  };

  const confirmDelete = async () => {
    if (!deleteCourseId) return;

    try {
      const data = await adminApi.deleteCourse(deleteCourseId);
      if (data.success) {
        loadCourses();
        setDeleteModalOpen(false);
        setDeleteCourseId(null);
      } else {
        setError(data.error || 'Failed to delete course');
      }
    } catch (e: any) {
      setError(e.message || 'Failed to delete course');
    }
  };

  const handlePublishToggle = async (course: Course) => {
    try {
      if (toBoolean(course.isPublished)) {
        await adminApi.unpublishCourse(course.id);
      } else {
        await adminApi.publishCourse(course.id);
      }
      loadCourses();
    } catch (e: any) {
      setError(e.message || 'Failed to update course status');
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormLoading(true);
    setFormError(null);

    try {
      if (editingCourse) {
        const data = await adminApi.updateCourse(editingCourse.id, form);
        if (!data.success) {
          setFormError(data.error || 'Failed to update course');
          return;
        }
      } else {
        const data = await adminApi.createCourse(form);
        if (!data.success) {
          setFormError(data.error || 'Failed to create course');
          return;
        }
        setEditModalOpen(false);
        setEditingCourse(null);
        if (data.data?.id) {
          router.push(`/admin/courses/${data.data.id}`);
          return;
        }
      }
      setEditModalOpen(false);
      setEditingCourse(null);
      loadCourses();
    } catch (e: any) {
      setFormError(e.message || 'An error occurred');
    } finally {
      setFormLoading(false);
    }
  };

  const handleCreateNew = () => {
    setEditingCourse(null);
    setForm({
      title: '',
      description: '',
      type: 'course',
      duration: '',
      price: 0,
      fee: '',
      discountedPrice: null,
      thumbnailUrl: null,
      badge: null,
      isPublished: true,
    });
    setEditModalOpen(true);
  };

  const filteredCourses = courses.filter(course => {
    const matchesSearch = course.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          (course.description || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                          course.id.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesType = selectedType === 'all' || course.type === selectedType;
    return matchesSearch && matchesType;
  });

  if (loading) {
    return (
      <Container>
        <LoadingState message="Loading courses..." size="lg" />
      </Container>
    );
  }

  if (error) {
    return (
      <Container>
        <ErrorState
          message={error}
          action={<Button onClick={handleRefresh}>Retry</Button>}
        />
      </Container>
    );
  }

  return (
    <Container size="xl">
      <PageHeader
        title="Course Management"
        description="Create, edit, and manage all LMS courses and test series"
        action={
          <div className="flex flex-wrap items-center gap-2">
          <Link href="/admin/sections" data-ui-button="secondary" className="inline-flex items-center px-3 py-2 font-semibold">Sections</Link>
          <Link href="/admin/lessons" data-ui-button="secondary" className="inline-flex items-center px-3 py-2 font-semibold">Lessons</Link>
          <Button
            onClick={handleCreateNew}
            variant="primary"
            icon={
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M10 3a1 1 0 011 1v5h5a1 1 0 110 2h-5v5a1 1 0 11-2 0v-5H4a1 1 0 110-2h5V4a1 1 0 011-1z" clipRule="evenodd" />
              </svg>
            }
          >
            New Course
          </Button>
          </div>
        }
      />

      {/* Filters */}
      <Section>
        <div className="admin-filters">
          <div className="flex-1">
            <Input
              type="text"
              placeholder="Search courses by title, ID, or description..."
              value={searchTerm}
              onChange={handleSearchChange}
              leftIcon={
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z" clipRule="evenodd" />
                </svg>
              }
            />
          </div>
          <div>
            <Select
              label="Filter by Type"
              options={[
                { value: 'all', label: 'All Types' },
                ...courseTypeOptions,
              ]}
              value={selectedType}
              onChange={handleTypeChange}
              placeholder="Select type..."
            />
          </div>
        </div>
      </Section>

      {/* Stats Summary */}
      <Section>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <Card>
            <div className="text-center py-4">
              <p className="text-2xl font-bold text-black">{courses.length}</p>
              <p className="text-sm text-black/60">Total Courses</p>
            </div>
          </Card>
          <Card>
            <div className="text-center py-4">
              <p className="text-2xl font-bold text-green-600">
                {courses.filter(c => c.isPublished).length}
              </p>
              <p className="text-sm text-black/60">Published</p>
            </div>
          </Card>
          <Card>
            <div className="text-center py-4">
              <p className="text-2xl font-bold text-orange-600">
                {courses.filter(c => !c.isPublished).length}
              </p>
              <p className="text-sm text-black/60">Drafts</p>
            </div>
          </Card>
          <Card>
            <div className="text-center py-4">
              <p className="text-2xl font-bold text-blue-600">
                {courseTypeOptions.length}
              </p>
              <p className="text-sm text-black/60">Course Types</p>
            </div>
          </Card>
        </div>
      </Section>

      {/* Courses Table */}
      <Section>
        <Card>
          <div className="overflow-x-auto">
            <Table
              columns={[
                {
                  key: 'thumbnail',
                  header: '',
                  width: '60px',
                  render: (row: Course) => (
                    row.thumbnailUrl ? (
                      <img src={row.thumbnailUrl} alt={row.title} className="w-10 h-10 rounded-xl object-cover" />
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-neutral-100 border border-neutral-200 flex items-center justify-center text-neutral-400">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                          <path d="M9 4.804A7.968 7.968 0 005.5 4c-1.255 0-2.443.29-3.5.804v10A7.969 7.969 0 015.5 14c1.669 0 3.218.51 4.5 1.385A7.962 7.962 0 0114.5 14c1.255 0 2.443.29 3.5.804v-10A7.968 7.968 0 0014.5 4c-1.255 0-2.443.29-3.5.804V12a1 1 0 11-2 0V4.804z" />
                        </svg>
                      </div>
                    )
                  ),
                },
                {
                  key: 'title',
                  header: 'Title',
                  render: (row: Course) => (
                    <button
                      type="button"
                      onClick={() => router.push(`/admin/courses/${row.id}`)}
                      className="text-left group"
                    >
                      <p className="font-semibold text-black group-hover:text-blue-600 transition-colors">{row.title}</p>
                      <p className="text-xs text-black/60 truncate max-w-[200px]">{row.description || 'No description'}</p>
                    </button>
                  ),
                },
                {
                  key: 'type',
                  header: 'Type',
                  render: (row: Course) => {
                    const typeConfig = {
                      course: { label: 'Course', color: 'primary' as const },
                      exam: { label: 'Exam', color: 'danger' as const },
                      entrance_exam: { label: 'Entrance Exam', color: 'warning' as const },
                      test_series: { label: 'Test Series', color: 'info' as const },
                    }[row.type] || { label: row.type, color: 'default' as const };
                    return <Badge variant={typeConfig.color} size="sm">{typeConfig.label}</Badge>;
                  },
                },
                {
                  key: 'price',
                  header: 'Price',
                  render: (row: Course) => (
                    <div>
                      {row.price > 0 ? (
                        <div className="flex items-center gap-1.5">
                          {row.discountedPrice && row.discountedPrice < row.price ? (
                            <>
                              <span className="font-semibold text-black">₹{row.discountedPrice}</span>
                              <span className="text-xs text-black/50 line-through">₹{row.price}</span>
                            </>
                          ) : (
                            <span className="font-semibold text-black">₹{row.price}</span>
                          )}
                        </div>
                      ) : (
                        <Badge variant="success" size="sm">Free</Badge>
                      )}
                    </div>
                  ),
                },
                {
                  key: 'enrollments',
                  header: 'Enrollments',
                  render: (row: Course) => {
                    const count = getEnrollmentCount(row);
                    return (
                      <Badge variant={count > 0 ? 'success' : 'default'} size="sm">
                        {count}
                      </Badge>
                    );
                  },
                },
                {
                  key: 'status',
                  header: 'Status',
                  render: (row: Course) => {
                    // Handle both boolean and string "true"/"false" from backend
                    const isPublished = row.isPublished === true || row.isPublished === 'true';
                    return (
                      <Button
                        variant={isPublished ? 'danger' : 'success'}
                        size="xs"
                        onClick={() => handlePublishToggle(row)}
                        className="font-medium"
                      >
                        {isPublished ? 'Unpublish' : 'Publish'}
                      </Button>
                    );
                  },
                },
                {
                  key: 'actions',
                  header: 'Actions',
                  render: (row: Course) => (
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        variant="primary"
                        size="xs"
                        onClick={() => router.push(`/admin/courses/${row.id}`)}
                      >
                        Manage
                      </Button>
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => handleEdit(row)}
                      >
                        Edit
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
              data={filteredCourses}
              keyExtractor={(row) => row.id}
              emptyMessage={
                searchTerm
                  ? 'No courses match your search'
                  : 'No courses created yet. Click "New Course" to get started!'
              }
            />
          </div>
        </Card>
      </Section>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        title="Delete Course?"
        description="This action cannot be undone. All sections, lessons, quizzes, and assignments will be deleted."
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
            Delete Course
          </Button>
        </div>
      </Modal>

      {/* Edit/Create Modal */}
      <Modal
        isOpen={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        title={editingCourse ? 'Edit Course' : 'New Course'}
        description={editingCourse ? 'Update course details' : 'Create a new course or test series'}
        size="lg"
      >
        {formError && (
          <div className="mb-4">
            <Alert variant="danger" title="Error">{formError}</Alert>
          </div>
        )}
        <form onSubmit={handleFormSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Input
                label="Course Title *"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                required
                placeholder="Enter course title"
              />
            </div>
            <div>
              <Select
                label="Course Type"
                options={[
                  { value: 'course', label: 'Course' },
                  { value: 'exam', label: 'Exam' },
                  { value: 'entrance_exam', label: 'Entrance Exam' },
                  { value: 'test_series', label: 'Test Series' },
                ]}
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value as any })}
              />
            </div>
          </div>

          <Textarea
            label="Description"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="Course description..."
          />

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <Input
                label="Duration"
                value={form.duration}
                onChange={(e) => setForm({ ...form, duration: e.target.value })}
                placeholder="e.g., 8 weeks"
              />
            </div>
            <div>
              <Input
                label="Price"
                type="number"
                value={form.price}
                onChange={(e) => setForm({ ...form, price: parseFloat(e.target.value) || 0 })}
                placeholder="0"
              />
            </div>
            <div>
              <Input
                label="Discounted Price"
                type="number"
                value={form.discountedPrice || ''}
                onChange={(e) => setForm({ ...form, discountedPrice: e.target.value ? parseFloat(e.target.value) : null })}
                placeholder="Optional"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Input
                label="Fee (e.g., ₹500+)"
                value={form.fee}
                onChange={(e) => setForm({ ...form, fee: e.target.value })}
                placeholder="Fee structure"
              />
            </div>
            <div>
              <Input
                label="Badge"
                value={form.badge || ''}
                onChange={(e) => setForm({ ...form, badge: e.target.value || null })}
                placeholder="e.g., Featured"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-black mb-1.5">Thumbnail URL</label>
            <Input
              value={form.thumbnailUrl || ''}
              onChange={(e) => setForm({ ...form, thumbnailUrl: e.target.value || null })}
              placeholder="https://example.com/image.jpg"
            />
          </div>

          <div className="flex items-center gap-3 pt-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={toBoolean(form.isPublished)}
                onChange={(e) => setForm({ ...form, isPublished: e.target.checked })}
                className="w-4 h-4 rounded border border-neutral-300"
              />
              <span className="text-sm text-black">Published (visible to students)</span>
            </label>
          </div>

          <div className="flex gap-3 justify-end pt-4 border-t border-neutral-200">
            <Button type="button" variant="secondary" onClick={() => setEditModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={formLoading}>
              {editingCourse ? 'Update Course' : 'Create Course'}
            </Button>
          </div>
        </form>
      </Modal>
    </Container>
  );
}
