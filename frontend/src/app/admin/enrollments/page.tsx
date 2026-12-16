'use client';

import { useState, useEffect } from 'react';
import {
  Container,
  Card,
  Table,
  Button,
  Input,
  Select,
  Modal,
  Alert,
  LoadingState,
  ErrorState,
  Badge,
  PageHeader,
  ConfirmDialog,
} from '@/components/ui/design-system';
import { adminApi } from '@/services/api';
import { Search, UserPlus, BookOpen, GraduationCap, Mail, Calendar } from 'lucide-react';

interface Enrollment {
  id: string;
  userId: string;
  user: {
    id: string;
    fullName: string;
    email: string;
  };
  courseId: string;
  course: {
    id: string;
    title: string;
    category?: string;
  };
  enrollmentDate: string;
  status: 'active' | 'completed' | 'dropped' | 'cancelled';
  progress?: number;
  quizAttempts?: number;
  examScore?: number;
}

const statusLabels: Record<string, string> = {
  active: 'Active',
  completed: 'Completed',
  dropped: 'Dropped',
  cancelled: 'Cancelled'
};

const statusColors: Record<string, any> = {
  active: 'success',
  completed: 'info',
  dropped: 'warning',
  cancelled: 'warning'
};

export default function AdminEnrollmentsPage() {
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [courseFilter, setCourseFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Create enrollment modal
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [usersList, setUsersList] = useState<any[]>([]);
  const [coursesList, setCoursesList] = useState<any[]>([]);
  const [formData, setFormData] = useState({
    userId: '',
    courseId: '',
    enrollmentDate: new Date().toISOString().split('T')[0]
  });

  // Delete confirmation
  const [enrollmentToDelete, setEnrollmentToDelete] = useState<Enrollment | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    loadEnrollments();
    loadDropdownData();
  }, []);

  const loadEnrollments = async () => {
    try {
      const data = await adminApi.getEnrollments({});
      if (data?.success) {
        setEnrollments(data.data);
      } else {
        setError(data?.error || 'Failed to load enrollments');
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const loadDropdownData = async () => {
    try {
      const [usersRes, coursesRes] = await Promise.all([
        adminApi.getUsers(),
        adminApi.getCourses()
      ]);
      if (usersRes?.success) setUsersList(usersRes.data);
      if (coursesRes?.success) setCoursesList(coursesRes.data || []);
    } catch (e: any) {
      console.error('Failed to load dropdown data:', e);
    }
  };

  const handleCreateEnrollment = async () => {
    try {
      await adminApi.createEnrollment({
        userId: formData.userId,
        courseId: formData.courseId
      });

      setCreateModalOpen(false);
      setFormData({ userId: '', courseId: '', enrollmentDate: new Date().toISOString().split('T')[0] });
      loadEnrollments();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleDeleteEnrollment = async () => {
    if (!enrollmentToDelete) return;

    try {
      await adminApi.deleteEnrollment({
        userId: enrollmentToDelete.userId,
        courseId: enrollmentToDelete.courseId
      });
      setEnrollmentToDelete(null);
      setConfirmDelete(false);
      loadEnrollments();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const filteredEnrollments = enrollments.filter(e => {
    const matchesSearch = e.user.fullName.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          e.user.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          e.course.title.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCourse = courseFilter === '' || e.courseId === courseFilter;
    const matchesStatus = statusFilter === '' || e.status === statusFilter;
    return matchesSearch && matchesCourse && matchesStatus;
  });

  if (loading) {
    return (
      <Container>
        <LoadingState message="Loading enrollments..." />
      </Container>
    );
  }

  const activeEnrollments = enrollments.filter(e => e.status === 'active').length;
  const completedCourses = enrollments.filter(e => e.status === 'completed').length;
  const totalUniqueStudents = new Set(enrollments.map(e => e.userId)).size;

  return (
    <Container size="xl">
      <PageHeader
        title="Enrollments Management"
        description="Manage user enrollments in courses"
        action={
          <Button
            variant="primary"
            size="sm"
            onClick={() => setCreateModalOpen(true)}
          >
            <UserPlus className="w-4 h-4 mr-2" />
            Enroll User
          </Button>
        }
      />

      {error && (
        <Alert variant="danger" title={error} onDismiss={() => setError(null)} className="mb-4" dismissible />
      )}

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-slate-500">Total Enrollments</p>
              <p className="text-2xl font-bold text-slate-900">{enrollments.length}</p>
            </div>
            <BookOpen className="w-8 h-8 text-blue-500" />
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-slate-500">Active Enrollments</p>
              <p className="text-2xl font-bold text-slate-900">{activeEnrollments}</p>
            </div>
            <GraduationCap className="w-8 h-8 text-green-500" />
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-slate-500">Unique Students</p>
              <p className="text-2xl font-bold text-slate-900">{totalUniqueStudents}</p>
            </div>
            <UserPlus className="w-8 h-8 text-purple-500" />
          </div>
        </Card>
      </div>

      {/* Filters */}
      <Card className="p-4 mb-4">
        <div className="admin-filters">
          <div className="flex-1">
            <Input
              placeholder="Search by student name, email, or course..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              prefix={<Search className="w-4 h-4" />}
            />
          </div>
          <Select
            placeholder="Filter by course"
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            options={[
              { value: '', label: 'All Courses' },
              ...(coursesList || []).map(c => ({ value: c.id, label: c.title }))
            ]}
          />
          <Select
            placeholder="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: '', label: 'All Status' },
              { value: 'active', label: 'Active' },
              { value: 'completed', label: 'Completed' },
              { value: 'dropped', label: 'Dropped' },
              { value: 'cancelled', label: 'Cancelled' }
            ]}
          />
        </div>
      </Card>

      <Card>
        <div className="overflow-x-auto">
          <Table>
            <Table.Head>
              <Table.Row>
                <Table.Heading>Student</Table.Heading>
                <Table.Heading>Course</Table.Heading>
                <Table.Heading>Enrolled</Table.Heading>
                <Table.Heading>Status</Table.Heading>
                <Table.Heading>Progress</Table.Heading>
                <Table.Heading className="w-px">Actions</Table.Heading>
              </Table.Row>
            </Table.Head>
            <Table.Body>
              {filteredEnrollments.map((enrollment) => (
                <Table.Row key={enrollment.id}>
                  <Table.Cell>
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center">
                        <GraduationCap className="w-5 h-5 text-slate-600" />
                      </div>
                      <div>
                        <div className="font-medium text-slate-900">{enrollment.user.fullName}</div>
                        <div className="text-xs text-slate-500">{enrollment.user.email}</div>
                      </div>
                    </div>
                  </Table.Cell>
                  <Table.Cell>
                    <div>
                      <div className="font-medium text-slate-900">{enrollment.course.title}</div>
                      {enrollment.course.category && (
                        <Badge variant="info" size="sm">{enrollment.course.category}</Badge>
                      )}
                    </div>
                  </Table.Cell>
                  <Table.Cell>
                    <span className="text-slate-600 text-sm">
                      {new Date(enrollment.enrollmentDate).toLocaleDateString()}
                    </span>
                  </Table.Cell>
                  <Table.Cell>
                    <Badge variant={statusColors[enrollment.status] as any}>{statusLabels[enrollment.status]}</Badge>
                  </Table.Cell>
                  <Table.Cell>
                    <div className="flex items-center gap-2.5">
                      <div className="w-16 h-2 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-500 rounded-full transition-all duration-300"
                          style={{ width: `${enrollment.progress || 0}%` }}
                        />
                      </div>
                      <span className="text-sm text-slate-500">{enrollment.progress || 0}%</span>
                    </div>
                  </Table.Cell>
                  <Table.Cell>
                    {enrollment.status === 'cancelled' ? <Button variant="ghost" size="sm" onClick={async () => {
                      try {
                        await adminApi.updateEnrollmentStatus({ userId: enrollment.userId, courseId: enrollment.courseId, status: 'ACTIVE' });
                        await loadEnrollments();
                      } catch (error) {
                        setError(error instanceof Error ? error.message : 'Could not restore enrollment.');
                      }
                    }}>Restore</Button> : <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setEnrollmentToDelete(enrollment);
                        setConfirmDelete(true);
                      }}
                    >
                      Cancel enrollment
                    </Button>}
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        </div>

        {filteredEnrollments.length === 0 && !loading && (
          <div className="text-center py-8 text-slate-500">
            No enrollments found matching your criteria
          </div>
        )}
      </Card>

      {/* Create Enrollment Modal */}
      <Modal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        title="Enroll User in Course"
        size="md"
      >
        <div className="space-y-4">
          <Select
            label="User"
            value={formData.userId}
            onChange={(e) => setFormData({ ...formData, userId: e.target.value })}
            options={[
              { value: '', label: 'Select User' },
              ...(usersList || []).map(u => ({ value: u.id, label: u.fullName }))
            ]}
            placeholder="Search users..."
          />
          <Select
            label="Course"
            value={formData.courseId}
            onChange={(e) => setFormData({ ...formData, courseId: e.target.value })}
            options={[
              { value: '', label: 'Select Course' },
              ...(coursesList || []).map(c => ({ value: c.id, label: c.title }))
            ]}
            placeholder="Select course..."
          />
          <Input
            label="Enrollment Date"
            type="date"
            value={formData.enrollmentDate}
            onChange={(e) => setFormData({ ...formData, enrollmentDate: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCreateModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={handleCreateEnrollment}>
              Enroll User
            </Button>
          </div>
        </div>
      </Modal>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={handleDeleteEnrollment}
        title="Cancel enrollment"
        message={enrollmentToDelete ?
          `Cancel course access for ${enrollmentToDelete.user.fullName} in ${enrollmentToDelete.course.title}?` : ''}
        confirmText="Cancel enrollment"
        cancelText="Keep enrollment"
        danger
      />
    </Container>
  );
}
