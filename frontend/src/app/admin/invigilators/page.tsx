'use client';

import { fetchWithAuth } from '@/services/api';

import { useState, useEffect } from 'react';
import {
  Container,
  Card,
  Button,
  Badge,
  Input,
  Alert,
  Modal,
  Table,
  Section,
  PageHeader,
  LoadingState,
  EmptyState,
  Select,
  Textarea,
  Divider,
} from '@/components/ui/design-system';

interface Invigilator {
  id: string;
  user_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  employee_id: string | null;
  assigned_centers: AssignedCenter[];
  is_active: boolean;
  created_at: string;
}

interface AssignedCenter {
  exam_center_id: string;
  center_code: string;
  center_name: string;
  exam_shift_id: string;
  shift_name: string;
  shift_date: string;
}

interface ExamCenter {
  id: string;
  code: string;
  name: string;
  city: string;
}

interface ExamShift {
  id: string;
  shift_name: string;
  shift_date: string;
  start_time: string;
  end_time: string;
  exam_center_id: string;
}

interface User {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  employee_id: string | null;
}

export default function AdminInvigilatorsPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [invigilators, setInvigilators] = useState<Invigilator[]>([]);
  const [centers, setCenters] = useState<ExamCenter[]>([]);
  const [shifts, setShifts] = useState<ExamShift[]>([]);
  const [availableUsers, setAvailableUsers] = useState<User[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [editingInvigilator, setEditingInvigilator] = useState<Invigilator | null>(null);
  const [form, setForm] = useState({
    user_id: '',
    employee_id: '',
    phone: '',
    is_active: true,
    assignments: [] as { exam_center_id: string; exam_shift_id: string }[],
  });

  useEffect(() => {
    loadAll();
  }, []);

  const loadAll = async () => {
    setLoading(true);
    try {
      await Promise.all([loadInvigilators(), loadCenters(), loadShifts(), loadAvailableUsers()]);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const loadInvigilators = async () => {
    const res = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000/api'}/admin/invigilators`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
    });
    const data = await res.json();
    if (data.success) setInvigilators(data.data);
  };

  const loadCenters = async () => {
    const res = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000/api'}/admissions/admin/centers/all`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
    });
    const data = await res.json();
    if (data.success) setCenters(data.data);
  };

  const loadShifts = async () => {
    const res = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000/api'}/admissions/admin/shifts/all`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
    });
    const data = await res.json();
    if (data.success) setShifts(data.data);
  };

  const loadAvailableUsers = async () => {
    const res = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000/api'}/admin/users?role=invigilator`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
    });
    const data = await res.json();
    if (data.success) setAvailableUsers(data.data);
  };

  const handleSubmit = async () => {
    const url = editingInvigilator
      ? `${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000/api'}/admin/invigilators/${editingInvigilator.id}`
      : `${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000/api'}/admin/invigilators`;
    const method = editingInvigilator ? 'PUT' : 'POST';
    try {
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (data.success) {
        setShowModal(false);
        setEditingInvigilator(null);
        setForm({ user_id: '', employee_id: '', phone: '', is_active: true, assignments: [] });
        loadInvigilators();
      } else {
        alert(data.error || 'Failed to save');
      }
    } catch (e: any) {
      alert(e.message);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this invigilator assignment?')) return;
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000/api'}/admin/invigilators/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      const data = await res.json();
      if (data.success) loadInvigilators();
    } catch (e: any) {
      alert(e.message);
    }
  };

  const openCreate = () => {
    setEditingInvigilator(null);
    setForm({ user_id: '', employee_id: '', phone: '', is_active: true, assignments: [] });
    setShowModal(true);
  };

  const openEdit = (inv: Invigilator) => {
    setEditingInvigilator(inv);
    setForm({
      user_id: inv.user_id,
      employee_id: inv.employee_id || '',
      phone: inv.phone || '',
      is_active: inv.is_active,
      assignments: inv.assigned_centers.map(a => ({
        exam_center_id: a.exam_center_id,
        exam_shift_id: a.exam_shift_id,
      })),
    });
    setShowModal(true);
  };

  const addAssignment = () => {
    setForm(prev => ({
      ...prev,
      assignments: [...prev.assignments, { exam_center_id: '', exam_shift_id: '' }],
    }));
  };

  const removeAssignment = (index: number) => {
    setForm(prev => ({
      ...prev,
      assignments: prev.assignments.filter((_, i) => i !== index),
    }));
  };

  const updateAssignment = (index: number, field: 'exam_center_id' | 'exam_shift_id', value: string) => {
    setForm(prev => ({
      ...prev,
      assignments: prev.assignments.map((a, i) => i === index ? { ...a, [field]: value } : a),
    }));
  };

  const getShiftsForCenter = (centerId: string) => {
    return shifts.filter(s => s.exam_center_id === centerId);
  };

  if (loading) {
    return <Container><LoadingState message="Loading invigilator management..." size="lg" /></Container>;
  }

  return (
    <Container size="xl">
      <PageHeader
        title="Invigilator Management"
        description="Assign invigilators to exam centers and shifts for real-time monitoring"
      />

      {error && <Alert variant="danger" className="mb-6" dismissible onDismiss={() => setError(null)}>{error}</Alert>}

      <Card className="mb-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-black">Invigilators</h3>
          <Button onClick={openCreate} variant="primary" size="sm">+ Add Invigilator</Button>
        </div>

        {invigilators.length === 0 ? (
          <EmptyState
            icon="👮"
            title="No Invigilators Assigned"
            description="Assign staff members to monitor exam centers"
            action={<Button onClick={openCreate} variant="primary">Add First Invigilator</Button>}
          />
        ) : (
          <Table<Invigilator>
            columns={[
              { key: 'full_name', header: 'Name', render: (row) => (
                <div>
                  <p className="font-medium text-black">{row.full_name}</p>
                  <p className="text-xs text-black/50">{row.email}</p>
                </div>
              )},
              { key: 'employee_id', header: 'Employee ID', render: (row) => <span className="font-mono text-sm">{row.employee_id || '—'}</span> },
              { key: 'phone', header: 'Phone', render: (row) => row.phone || '—' },
              { key: 'assigned_centers', header: 'Assignments', render: (row) => (
                <div className="flex flex-wrap gap-1">
                  {row.assigned_centers.map((a, i) => (
                    <Badge key={i} variant="info" size="xs">
                      {a.center_code} - {a.shift_name} ({new Date(a.shift_date).toLocaleDateString()})
                    </Badge>
                  ))}
                  {row.assigned_centers.length === 0 && <span className="text-xs text-black/40">No assignments</span>}
                </div>
              )},
              { key: 'is_active', header: 'Status', width: '100px', render: (row) => <Badge variant={row.is_active ? 'success' : 'default'} size="sm" dot>{row.is_active ? 'Active' : 'Inactive'}</Badge> },
              {
                key: 'actions',
                header: 'Actions',
                width: '120px',
                render: (row) => (
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="ghost" onClick={() => openEdit(row)}>Edit</Button>
                    <Button size="sm" variant="danger" onClick={() => handleDelete(row.id)}>Remove</Button>
                  </div>
                )
              },
            ]}
            data={invigilators}
            keyExtractor={(row) => row.id}
            striped
            hoverable
          />
        )}
      </Card>

      {/* Quick Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <Card className="p-4 text-center bg-blue-50 border-blue-200">
          <p className="text-3xl font-black text-blue-900">{invigilators.filter(i => i.is_active).length}</p>
          <p className="text-xs text-blue-700">Active Invigilators</p>
        </Card>
        <Card className="p-4 text-center bg-green-50 border-green-200">
          <p className="text-3xl font-black text-green-900">{invigilators.reduce((sum, i) => sum + i.assigned_centers.length, 0)}</p>
          <p className="text-xs text-green-700">Total Assignments</p>
        </Card>
        <Card className="p-4 text-center bg-purple-50 border-purple-200">
          <p className="text-3xl font-black text-purple-900">{centers.length}</p>
          <p className="text-xs text-purple-700">Total Centers</p>
        </Card>
        <Card className="p-4 text-center bg-orange-50 border-orange-200">
          <p className="text-3xl font-black text-orange-900">{shifts.length}</p>
          <p className="text-xs text-orange-700">Total Shifts</p>
        </Card>
      </div>

      {/* Assignment Matrix */}
      <Card>
        <h3 className="text-lg font-bold text-black mb-4">Assignment Matrix</h3>
        <p className="text-sm text-black/50 mb-4">View which invigilators are assigned to which centers and shifts</p>
        <div data-ui-table className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-white text-left text-black/50">
                <th className="p-3 font-medium">Invigilator</th>
                {centers.map(center => (
                  <th key={center.id} className="p-3 font-medium text-center">
                    {center.code}<br/><span className="text-xs">{center.city}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {invigilators.filter(i => i.is_active).map(inv => (
                <tr key={inv.id} className="border-t border-black/10 hover:bg-white">
                  <td className="p-3 font-medium text-black">{inv.full_name}</td>
                  {centers.map(center => {
                    const assignments = inv.assigned_centers.filter(a => a.exam_center_id === center.id);
                    return (
                      <td key={center.id} className="p-3 text-center">
                        {assignments.map((a, i) => (
                          <Badge key={i} variant="success" size="xs" className="block mb-1">
                            {a.shift_name}
                          </Badge>
                        ))}
                        {assignments.length === 0 && <span className="text-xs text-black/30">—</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
              {invigilators.filter(i => i.is_active).length === 0 && (
                <tr><td colSpan={centers.length + 1} className="p-8 text-center text-black/40">No active invigilators</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Add/Edit Modal */}
      <Modal
        isOpen={showModal}
        onClose={() => { setShowModal(false); setEditingInvigilator(null); setForm({ user_id: '', employee_id: '', phone: '', is_active: true, assignments: [] }); }}
        title={editingInvigilator ? 'Edit Invigilator' : 'Add Invigilator'}
        size="xl"
      >
        <div className="space-y-4 max-h-[80vh] overflow-y-auto">
          <div className="grid grid-cols-2 gap-4">
            <Select
              label="User"
              value={form.user_id}
              onChange={(e) => setForm({...form, user_id: e.target.value})}
              options={availableUsers.map(u => ({ value: u.id, label: `${u.full_name} (${u.email})` }))}
              placeholder="Select user account"
              required
            />
            <Input label="Employee ID" value={form.employee_id} onChange={(e) => setForm({...form, employee_id: e.target.value})} placeholder="EMP-001" />
          </div>
          <Input label="Phone" value={form.phone} onChange={(e) => setForm({...form, phone: e.target.value})} placeholder="+91-XXXXXXXXXX" type="tel" />

          <Divider children="Center & Shift Assignments" />

          {form.assignments.length === 0 ? (
            <div className="text-center py-4 text-black/50">
              <p>No assignments added yet</p>
              <Button variant="secondary" size="sm" onClick={addAssignment} className="mt-2">+ Add Assignment</Button>
            </div>
          ) : (
            <div className="space-y-3">
              {form.assignments.map((assignment, index) => (
                <div key={index} className="flex flex-col sm:flex-row gap-3 p-3 bg-white rounded-lg border border-black/20">
                  <div className="flex-1">
                    <label className="block text-xs font-medium text-black/60 mb-1">Test Center</label>
                    <Select
                      value={assignment.exam_center_id}
                      onChange={(e) => updateAssignment(index, 'exam_center_id', e.target.value)}
                      options={centers.map(c => ({ value: c.id, label: `${c.code} - ${c.name} (${c.city})` }))}
                      placeholder="Select center"
                    />
                  </div>
                  <div className="flex-1">
                    <label className="block text-xs font-medium text-black/60 mb-1">Shift</label>
                    <Select
                      value={assignment.exam_shift_id}
                      onChange={(e) => updateAssignment(index, 'exam_shift_id', e.target.value)}
                      options={getShiftsForCenter(assignment.exam_center_id).map(s => ({ value: s.id, label: `${s.shift_name} (${s.start_time}-${s.end_time})` }))}
                      placeholder="Select shift"
                      disabled={!assignment.exam_center_id}
                    />
                  </div>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => removeAssignment(index)}
                    className="self-end h-fit"
                  >
                    Remove
                  </Button>
                </div>
              ))}
              <Button variant="secondary" size="sm" onClick={addAssignment}>+ Add Another Assignment</Button>
            </div>
          )}

          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({...form, is_active: e.target.checked})} className="rounded border-black/30" />
            <span>Active</span>
          </label>

          <div className="flex justify-end gap-3 pt-4 border-t border-black/20">
            <Button variant="ghost" onClick={() => { setShowModal(false); setEditingInvigilator(null); setForm({ user_id: '', employee_id: '', phone: '', is_active: true, assignments: [] }); }}>Cancel</Button>
            <Button variant="primary" onClick={handleSubmit} disabled={!form.user_id}>{editingInvigilator ? 'Update' : 'Create'}</Button>
          </div>
        </div>
      </Modal>
    </Container>
  );
}
