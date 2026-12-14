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
import { Search, UserPlus, Shield, User, Mail, Phone } from 'lucide-react';

interface User {
  id: string;
  fullName: string;
  email: string;
  mobile: string;
  role: 'student' | 'faculty' | 'admin';
  isActive: boolean;
  isEmailVerified: boolean;
  targetExam?: string;
  enrolledCourses: number;
  createdAt: string;
}

const roleLabels: Record<string, string> = {
  student: 'Student',
  faculty: 'Faculty',
  admin: 'Admin'
};

const roleColors: Record<string, any> = {
  student: 'info',
  faculty: 'success',
  admin: 'warning'
};

export default function AdminUsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Create user modal
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    mobile: '',
    password: '',
    role: 'student' as 'student' | 'faculty' | 'admin',
    targetExam: ''
  });

  // Delete confirmation
  const [userToDelete, setUserToDelete] = useState<User | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    loadUsers();
  }, []);

  const loadUsers = async () => {
    try {
      const data = await adminApi.getUsers();
      if (data?.success) {
        setUsers(data.data);
      } else {
        setError(data?.error || 'Failed to load users');
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateUser = async () => {
    try {
      const password = formData.password.trim();
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }

      await adminApi.createUser({
        fullName: formData.fullName,
        email: formData.email,
        mobile: formData.mobile,
        role: formData.role,
        targetExam: formData.targetExam,
        password
      });

      setCreateModalOpen(false);
      setFormData({ fullName: '', email: '', mobile: '', password: '', role: 'student', targetExam: '' });
      loadUsers();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleDeleteUser = async () => {
    if (!userToDelete) return;

    try {
      await adminApi.deleteUser(userToDelete.id);
      setUserToDelete(null);
      setConfirmDelete(false);
      loadUsers();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleToggleStatus = async (user: User) => {
    try {
      await adminApi.updateUser(user.id, { isActive: !user.isActive });
      loadUsers();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const filteredUsers = users.filter(u => {
    const matchesSearch = u.fullName.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          u.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          u.mobile.includes(searchTerm);
    const matchesRole = roleFilter === '' || u.role === roleFilter;
    const matchesStatus = statusFilter === '' ||
                         (statusFilter === 'active' && u.isActive) ||
                         (statusFilter === 'inactive' && !u.isActive);
    return matchesSearch && matchesRole && matchesStatus;
  });

  if (loading) {
    return (
      <Container>
        <LoadingState message="Loading users..." />
      </Container>
    );
  }

  return (
    <Container size="xl">
      <PageHeader
        title="User Management"
        description="Manage users, roles, and account status"
        action={
          <Button
            variant="primary"
            size="sm"
            onClick={() => setCreateModalOpen(true)}
          >
            <UserPlus className="w-4 h-4 mr-2" />
            Create User
          </Button>
        }
      />

      {error && (
        <Alert variant="danger" title={error} onClose={() => setError(null)} className="mb-4" />
      )}

      {/* Filters */}
      <Card className="p-4 mb-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <Input
              placeholder="Search by name, email, or mobile..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              prefix={<Search className="w-4 h-4" />}
            />
          </div>
          <Select
            placeholder="Filter by role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            options={[
              { value: '', label: 'All Roles' },
              { value: 'student', label: 'Students' },
              { value: 'faculty', label: 'Faculty' },
              { value: 'admin', label: 'Admins' }
            ]}
          />
          <Select
            placeholder="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: '', label: 'All Status' },
              { value: 'active', label: 'Active' },
              { value: 'inactive', label: 'Inactive' }
            ]}
          />
        </div>
      </Card>

      <Card>
        <div className="overflow-x-auto">
          <Table>
            <Table.Head>
              <Table.Row>
                <Table.Heading>User</Table.Heading>
                <Table.Heading>Email</Table.Heading>
                <Table.Heading>Role</Table.Heading>
                <Table.Heading>Courses</Table.Heading>
                <Table.Heading>Status</Table.Heading>
                <Table.Heading>Created</Table.Heading>
                <Table.Heading className="w-px">Actions</Table.Heading>
              </Table.Row>
            </Table.Head>
            <Table.Body>
              {filteredUsers.map((user) => (
                <Table.Row key={user.id}>
                  <Table.Cell>
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center">
                        <User className="w-5 h-5 text-slate-600" />
                      </div>
                      <div>
                        <div className="font-medium text-slate-900">{user.fullName}</div>
                        <div className="text-xs text-slate-500">{user.mobile}</div>
                      </div>
                    </div>
                  </Table.Cell>
                  <Table.Cell>
                    <div>
                      <div className="font-medium text-slate-900">{user.email}</div>
                      {user.isEmailVerified ? (
                        <Badge variant="success" size="sm">Verified</Badge>
                      ) : (
                        <Badge variant="warning" size="sm">Unverified</Badge>
                      )}
                    </div>
                  </Table.Cell>
                  <Table.Cell>
                    <Badge variant={roleColors[user.role] as any}>{roleLabels[user.role]}</Badge>
                  </Table.Cell>
                  <Table.Cell>
                    <Badge variant="info" size="sm">{user.enrolledCourses}</Badge>
                  </Table.Cell>
                  <Table.Cell>
                    <Button
                      variant={user.isActive ? 'danger' : 'success'}
                      size="sm"
                      onClick={() => handleToggleStatus(user)}
                    >
                      {user.isActive ? 'Deactivate' : 'Activate'}
                    </Button>
                  </Table.Cell>
                  <Table.Cell>
                    <span className="text-slate-500 text-sm">
                      {new Date(user.createdAt).toLocaleDateString()}
                    </span>
                  </Table.Cell>
                  <Table.Cell>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setUserToDelete(user);
                        setConfirmDelete(true);
                      }}
                    >
                      Delete
                    </Button>
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        </div>

        {filteredUsers.length === 0 && !loading && (
          <div className="text-center py-8 text-slate-500">
            No users found matching your criteria
          </div>
        )}
      </Card>

      {/* Create User Modal */}
      <Modal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        title="Create New User"
        size="md"
      >
        <div className="space-y-4">
          <Input
            label="Full Name"
            placeholder="John Doe"
            value={formData.fullName}
            onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
            required
          />
          <Input
            label="Email"
            type="email"
            placeholder="john@example.com"
            value={formData.email}
            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
            required
          />
          <Input
            label="Mobile Number"
            placeholder="9876543210"
            value={formData.mobile}
            onChange={(e) => setFormData({ ...formData, mobile: e.target.value })}
            required
          />
          <Input
            label="Password"
            type="password"
            placeholder="Min 6 characters"
            value={formData.password}
            onChange={(e) => setFormData({ ...formData, password: e.target.value })}
            required
          />
          <Select
            label="Role"
            value={formData.role}
            onChange={(e) => setFormData({ ...formData, role: e.target.value as any })}
            options={[
              { value: 'student', label: 'Student' },
              { value: 'faculty', label: 'Faculty' },
              { value: 'admin', label: 'Admin' }
            ]}
          />
          <Input
            label="Target Exam (optional)"
            placeholder="JEE Main, NEET, etc."
            value={formData.targetExam}
            onChange={(e) => setFormData({ ...formData, targetExam: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCreateModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={handleCreateUser}>
              Create User
            </Button>
          </div>
        </div>
      </Modal>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={handleDeleteUser}
        title="Delete User"
        message={userToDelete ? `Are you sure you want to delete ${userToDelete.fullName}? This action cannot be undone.` : ''}
        confirmText="Delete"
        cancelText="Cancel"
        danger
      />
    </Container>
  );
}