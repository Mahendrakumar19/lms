'use client';

import { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Plus,
  Edit3,
  Trash2,
  Users,
  Layers,
  Check,
  X,
  Search,
  Save,
} from 'lucide-react';
import { plansApi } from '@/services/api';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import {
  Container,
  Card,
  Badge,
  PageHeader,
  Alert,
  LoadingState,
  Button,
} from '@/components/ui/design-system';

interface FeatureItem {
  key: string;
  label: string;
  category: string;
  description: string;
}

interface PlanItem {
  id: string;
  slug: string;
  name: string;
  category: string;
  price: string;
  period: string;
  badge?: string | null;
  description: string;
  assignedRole: string;
  features: string[];
  isActive: boolean;
  sortOrder: number;
}

interface UserAccessItem {
  id: string;
  fullName: string;
  email: string;
  role: string;
  isActive: boolean;
  planId: string | null;
  planName: string | null;
  customFeatures: string[];
}

export default function AdminPlansPage() {
  const [activeTab, setActiveTab] = useState<'plans' | 'users'>('plans');
  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [featureCatalog, setFeatureCatalog] = useState<FeatureItem[]>([]);
  const [availableRoles, setAvailableRoles] = useState<string[]>([]);
  const [users, setUsers] = useState<UserAccessItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Plan editor state
  const [editingPlan, setEditingPlan] = useState<Partial<PlanItem> | null>(null);
  const [isNewPlan, setIsNewPlan] = useState(false);

  // User access editor state
  const [userSearch, setUserSearch] = useState('');
  const [editingUser, setEditingUser] = useState<UserAccessItem | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [plansRes, usersRes] = await Promise.all([
        plansApi.getAdminPlans(),
        plansApi.getUsersAccess(),
      ]);
      if (plansRes?.success && plansRes?.data) {
        setPlans(plansRes.data.plans || []);
        setFeatureCatalog(plansRes.data.featureCatalog || []);
        setAvailableRoles(plansRes.data.availableRoles || []);
      }
      if (usersRes?.success && usersRes?.data) {
        setUsers(usersRes.data || []);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load plans & access data');
    } finally {
      setLoading(false);
    }
  };

  const showToast = (msg: string) => {
    setSuccess(msg);
    setTimeout(() => setSuccess(null), 3500);
  };

  const openNewPlan = () => {
    setIsNewPlan(true);
    setEditingPlan({
      name: '',
      category: 'individuals',
      price: '₹999',
      period: 'per month',
      badge: '',
      description: '',
      assignedRole: 'STUDENT',
      features: [],
      isActive: true,
      sortOrder: plans.length + 1,
    });
  };

  const openEditPlan = (plan: PlanItem) => {
    setIsNewPlan(false);
    setEditingPlan({ ...plan, features: Array.isArray(plan.features) ? [...plan.features] : [] });
  };

  const togglePlanFeature = (key: string) => {
    if (!editingPlan) return;
    const current = editingPlan.features || [];
    const updated = current.includes(key)
      ? current.filter((f) => f !== key)
      : [...current, key];
    setEditingPlan({ ...editingPlan, features: updated });
  };

  const handleSavePlan = async () => {
    if (!editingPlan?.name) {
      setError('Plan name is required');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (isNewPlan) {
        await plansApi.createPlan(editingPlan);
        showToast('Plan created successfully');
      } else if (editingPlan.id) {
        await plansApi.updatePlan(editingPlan.id, editingPlan);
        showToast('Plan updated successfully');
      }
      setEditingPlan(null);
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to save plan');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePlan = async (id: string, name: string) => {
    if (!confirm(`Delete plan "${name}"?`)) return;
    try {
      await plansApi.deletePlan(id);
      showToast(`Deleted "${name}"`);
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to delete plan');
    }
  };

  const toggleUserFeature = (key: string) => {
    if (!editingUser) return;
    const current = editingUser.customFeatures || [];
    const updated = current.includes(key)
      ? current.filter((f) => f !== key)
      : [...current, key];
    setEditingUser({ ...editingUser, customFeatures: updated });
  };

  const handleSaveUserAccess = async () => {
    if (!editingUser) return;
    setSaving(true);
    setError(null);
    try {
      await plansApi.updateUserAccess(editingUser.id, {
        role: editingUser.role,
        planId: editingUser.planId,
        customFeatures: editingUser.customFeatures,
      });
      showToast(`Updated access for ${editingUser.fullName}`);
      setEditingUser(null);
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to update user access');
    } finally {
      setSaving(false);
    }
  };

  const filteredUsers = users.filter(
    (u) =>
      u.fullName?.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.email?.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.role?.toLowerCase().includes(userSearch.toLowerCase())
  );

  if (loading) {
    return (
      <Container>
        <LoadingState message="Loading plans and role-based access controls..." />
      </Container>
    );
  }

  return (
    <Container>
      <PageHeader
        title="Plans & Role-Based Access"
        description="Configure subscription plans, assign default roles, and control exact feature permissions per plan or user."
        action={
          activeTab === 'plans' ? (
            <Button onClick={openNewPlan} className="flex items-center gap-2">
              <Plus className="w-4 h-4" />
              New Plan
            </Button>
          ) : undefined
        }
      />

      {error && (
        <Alert variant="danger" className="mb-4">
          {error}
        </Alert>
      )}
      {success && (
        <Alert variant="success" className="mb-4">
          {success}
        </Alert>
      )}

      {/* Tabs */}
      <div className="mb-5 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          data-ui-button={activeTab === 'plans' ? 'primary' : 'secondary'}
          aria-pressed={activeTab === 'plans'}
          onClick={() => setActiveTab('plans')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
            activeTab === 'plans'
              ? 'bg-blue-600 text-white'
              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
          }`}
        >
          <Layers className="w-4 h-4" />
          Plans & Feature Matrix ({plans.length})
        </button>
        <button
          data-ui-button={activeTab === 'users' ? 'primary' : 'secondary'}
          aria-pressed={activeTab === 'users'}
          onClick={() => setActiveTab('users')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
            activeTab === 'users'
              ? 'bg-blue-600 text-white'
              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
          }`}
        >
          <Users className="w-4 h-4" />
          User Role & Access Overrides ({users.length})
        </button>
      </div>

      {/* TAB 1: PLANS */}
      {activeTab === 'plans' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {plans.map((plan) => (
            <Card key={plan.id} className="p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div>
                    <span className="text-xs font-semibold uppercase tracking-wider text-blue-600">
                      {plan.category}
                    </span>
                    <h3 className="text-lg font-bold text-slate-900">{plan.name}</h3>
                  </div>
                  <Badge variant={plan.isActive ? 'success' : 'default'}>
                    {plan.isActive ? 'Active' : 'Inactive'}
                  </Badge>
                </div>

                <div className="flex items-baseline gap-1.5 mb-2">
                  <span className="text-2xl font-extrabold text-slate-900">{plan.price}</span>
                  <span className="text-xs text-slate-500">{plan.period}</span>
                </div>

                <p className="text-xs text-slate-600 mb-3">{plan.description}</p>

                <div className="flex items-center gap-2 mb-3">
                  <ShieldCheck className="w-4 h-4 text-indigo-600" />
                  <span className="text-xs font-semibold text-slate-700">
                    Role: <span className="text-indigo-700">{plan.assignedRole}</span>
                  </span>
                </div>

                <div className="border-t border-slate-100 pt-3">
                  <p className="text-xs font-semibold text-slate-500 mb-2">
                    Included Access ({plan.features?.length || 0} options)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(plan.features || []).map((fKey) => {
                      const feat = featureCatalog.find((fc) => fc.key === fKey);
                      return (
                        <span
                          key={fKey}
                          className="admin-caption inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-medium"
                        >
                          <Check className="w-3 h-3" />
                          {feat ? feat.label : fKey}
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 mt-5 pt-3 border-t border-slate-100">
                <button
                  data-ui-button="secondary"
                  onClick={() => openEditPlan(plan)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit Access
                </button>
                <button
                  data-ui-button="danger"
                  data-ui-size="xs"
                  onClick={() => handleDeletePlan(plan.id, plan.name)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-50 text-red-600 hover:bg-red-100"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* TAB 2: USERS */}
      {activeTab === 'users' && (
        <div>
          <div className="mb-4 relative max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Search users by name, email, or role..."
              className="w-full pl-9 pr-4 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <Card className="overflow-hidden">
            <div data-ui-table className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                    <th className="py-3 px-4">User</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Assigned Plan</th>
                    <th className="py-3 px-4">Custom Options</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{u.fullName}</div>
                        <div className="text-xs text-slate-500">{u.email}</div>
                      </td>
                      <td className="py-3 px-4">
                        <Badge variant="info">{u.role}</Badge>
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        {u.planName || <span className="text-slate-400 italic">No plan</span>}
                      </td>
                      <td className="py-3 px-4">
                        <span className="text-xs text-slate-600">
                          {u.customFeatures?.length || 0} extra options
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          data-ui-button="secondary"
                          data-ui-size="xs"
                          onClick={() =>
                            setEditingUser({
                              ...u,
                              customFeatures: Array.isArray(u.customFeatures) ? [...u.customFeatures] : [],
                            })
                          }
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100"
                        >
                          Manage Access
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* MODAL: EDIT / CREATE PLAN */}
      {editingPlan && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900">
                {isNewPlan ? 'Create New Plan' : `Edit Plan: ${editingPlan.name}`}
              </h2>
              <button onClick={() => setEditingPlan(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Plan Name</label>
                <input
                  type="text"
                  value={editingPlan.name || ''}
                  onChange={(e) => setEditingPlan({ ...editingPlan, name: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                <select
                  value={editingPlan.category || 'individuals'}
                  onChange={(e) => setEditingPlan({ ...editingPlan, category: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                >
                  <option value="individuals">Individuals (Exams)</option>
                  <option value="professionals">Professionals (Careers)</option>
                  <option value="business">Business & Teams</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Price</label>
                <input
                  type="text"
                  value={editingPlan.price || ''}
                  onChange={(e) => setEditingPlan({ ...editingPlan, price: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Period</label>
                <input
                  type="text"
                  value={editingPlan.period || ''}
                  onChange={(e) => setEditingPlan({ ...editingPlan, period: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Assigned Role</label>
                <select
                  value={editingPlan.assignedRole || 'STUDENT'}
                  onChange={(e) => setEditingPlan({ ...editingPlan, assignedRole: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                >
                  {availableRoles.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center justify-between pt-5">
                <span className="text-sm font-semibold text-slate-700">Plan Active</span>
                <ToggleSwitch
                  checked={Boolean(editingPlan.isActive)}
                  onChange={(val) => setEditingPlan({ ...editingPlan, isActive: val })}
                />
              </div>
            </div>

            <div className="mb-4">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
              <textarea
                rows={2}
                value={editingPlan.description || ''}
                onChange={(e) => setEditingPlan({ ...editingPlan, description: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div className="mb-6">
              <label className="block text-xs font-semibold text-slate-700 mb-2">
                Included Feature Options (What this plan unlocks)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto p-3 bg-slate-50 rounded-xl border border-slate-200">
                {featureCatalog.map((feat) => {
                  const checked = (editingPlan.features || []).includes(feat.key);
                  return (
                    <label
                      key={feat.key}
                      className={`flex items-start gap-2.5 p-2 rounded-lg cursor-pointer border transition-colors ${
                        checked ? 'bg-blue-50 border-blue-200' : 'bg-white border-slate-200'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => togglePlanFeature(feat.key)}
                        className="mt-0.5 rounded text-blue-600"
                      />
                      <div>
                        <div className="text-xs font-semibold text-slate-800">{feat.label}</div>
                        <div className="admin-caption text-slate-500">{feat.category}</div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                data-ui-button="secondary"
                onClick={() => setEditingPlan(null)}
                className="px-4 py-2 rounded-lg text-sm font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200"
              >
                Cancel
              </button>
              <Button onClick={handleSavePlan} disabled={saving} className="flex items-center gap-2">
                <Save className="w-4 h-4" />
                {saving ? 'Saving...' : 'Save Plan'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: EDIT USER ACCESS */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Manage User Access</h2>
                <p className="text-xs text-slate-500">
                  {editingUser.fullName} ({editingUser.email})
                </p>
              </div>
              <button onClick={() => setEditingUser(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">User Role</label>
                <select
                  value={editingUser.role}
                  onChange={(e) => setEditingUser({ ...editingUser, role: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                >
                  {availableRoles.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Assigned Plan</label>
                <select
                  value={editingUser.planId || ''}
                  onChange={(e) =>
                    setEditingUser({ ...editingUser, planId: e.target.value || null })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                >
                  <option value="">-- No Plan --</option>
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.price})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mb-6">
              <label className="block text-xs font-semibold text-slate-700 mb-2">
                Custom Feature Overrides (Extra options granted to this user)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto p-3 bg-slate-50 rounded-xl border border-slate-200">
                {featureCatalog.map((feat) => {
                  const checked = (editingUser.customFeatures || []).includes(feat.key);
                  return (
                    <label
                      key={feat.key}
                      className={`flex items-start gap-2.5 p-2 rounded-lg cursor-pointer border transition-colors ${
                        checked ? 'bg-indigo-50 border-indigo-200' : 'bg-white border-slate-200'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleUserFeature(feat.key)}
                        className="mt-0.5 rounded text-indigo-600"
                      />
                      <div>
                        <div className="text-xs font-semibold text-slate-800">{feat.label}</div>
                        <div className="admin-caption text-slate-500">{feat.category}</div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                data-ui-button="secondary"
                onClick={() => setEditingUser(null)}
                className="px-4 py-2 rounded-lg text-sm font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200"
              >
                Cancel
              </button>
              <Button onClick={handleSaveUserAccess} disabled={saving} className="flex items-center gap-2">
                <Save className="w-4 h-4" />
                {saving ? 'Saving...' : 'Save Access'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </Container>
  );
}
