'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  BookOpen,
  Video,
  Users,
  LogOut,
  ExternalLink,
  Plus,
  Settings,
  X,
} from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { lmsApi, adminApi } from '@/services/api';
import SiteHeader from '@/components/layout/SiteHeader';
import SiteFooter from '@/components/layout/SiteFooter';
import FileUploadInput from '@/components/ui/FileUploadInput';

export default function FacultyDashboardPage() {
  const router = useRouter();
  const { user, isAuthenticated, isLoading, initAuth, logout } = useAuthStore();
  const [activeTab, setActiveTab] = useState<'courses' | 'enrollments' | 'profile'>('courses');
  const [profileName, setProfileName] = useState('');
  const [profileAvatar, setProfileAvatar] = useState('');
  const [profileMobile, setProfileMobile] = useState('');
  const [profileSaved, setProfileSaved] = useState(false);
  const [courses, setCourses] = useState<any[]>([]);
  const [enrollments, setEnrollments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: '',
    duration: '12 weeks',
    price: 0,
    description: '',
  });

  useEffect(() => {
    initAuth();
  }, [initAuth]);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push('/auth/login');
      return;
    }
    if (!isLoading && isAuthenticated) {
      setProfileName(user?.fullName || '');
      setProfileAvatar(user?.avatarUrl || '');
      setProfileMobile((user as any)?.mobile || '');
      loadData();
    }
  }, [isLoading, isAuthenticated, router]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [coursesRes, enrollRes] = await Promise.all([
        lmsApi.getCourses(),
        adminApi.getEnrollments({ limit: 50 }).catch(() => null),
      ]);
      if (coursesRes?.success && Array.isArray(coursesRes.data)) {
        setCourses(coursesRes.data.filter((c: any) => c.type === 'course'));
      }
      if (enrollRes?.success && Array.isArray(enrollRes.data)) {
        setEnrollments(enrollRes.data);
      }
    } catch {
    } finally {
      setLoading(false);
    }
  };

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const slug = form.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      const res = await adminApi.createCourse({
        ...form,
        type: 'course',
        slug: `${slug}-${Date.now().toString(36)}`,
        isPublished: true,
        instructorId: user?.id,
      });
      setCreateOpen(false);
      setForm({ title: '', duration: '12 weeks', price: 0, description: '' });
      if (res?.data?.id) {
        router.push(`/admin/courses/${res.data.id}`);
      } else {
        await loadData();
      }
    } catch (err: any) {
      setError(err.message || 'Failed to create course');
    } finally {
      setSaving(false);
    }
  };

  if (isLoading || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <SiteHeader />

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <span className="inline-block text-xs font-bold uppercase tracking-wider text-blue-700 bg-blue-50 px-2.5 py-1 rounded-md mb-2">
              Faculty Portal • {user?.role || 'INSTRUCTOR'}
            </span>
            <h1 className="text-2xl font-extrabold text-slate-900">
              Welcome, {user?.fullName || 'Faculty'}
            </h1>
            <p className="text-sm text-slate-600">{user?.email}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start">
            <Link
              href="/faculty/live-classes"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50 transition-colors"
            >
              <Video className="w-4 h-4" />
              Live Classes
            </Link>
            <button
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Upload New Course
            </button>
            <button
              onClick={() => {
                logout();
                router.push('/auth/login');
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-red-50 text-red-600 text-xs font-bold hover:bg-red-100 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
          <div className="bg-white p-5 rounded-2xl border border-slate-200">
            <BookOpen className="w-5 h-5 text-blue-600 mb-2" />
            <div className="text-2xl font-extrabold text-slate-900">{courses.length}</div>
            <div className="text-xs text-slate-500">Courses Managed</div>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-slate-200">
            <Users className="w-5 h-5 text-emerald-600 mb-2" />
            <div className="text-2xl font-extrabold text-slate-900">{enrollments.length}</div>
            <div className="text-xs text-slate-500">Total Course Purchases</div>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-slate-200">
            <Video className="w-5 h-5 text-rose-600 mb-2" />
            <div className="text-2xl font-extrabold text-slate-900">RTMP Ready</div>
            <div className="text-xs text-slate-500">Live Class & Content Upload</div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 mb-6 border-b border-slate-200 pb-3">
          <button
            onClick={() => setActiveTab('courses')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors ${
              activeTab === 'courses' ? 'bg-blue-600 text-white' : 'bg-white text-slate-700 border border-slate-200'
            }`}
          >
            My Courses & Content ({courses.length})
          </button>
          <button
            onClick={() => setActiveTab('enrollments')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors ${
              activeTab === 'enrollments' ? 'bg-blue-600 text-white' : 'bg-white text-slate-700 border border-slate-200'
            }`}
          >
            Course Purchases & Students ({enrollments.length})
          </button>
          <button
            onClick={() => setActiveTab('profile')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors ${
              activeTab === 'profile' ? 'bg-blue-600 text-white' : 'bg-white text-slate-700 border border-slate-200'
            }`}
          >
            My Profile
          </button>
        </div>

        {activeTab === 'courses' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {courses.map((course) => (
              <div
                key={course.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded bg-emerald-50 text-emerald-700">
                      {course.isPublished ? 'Published' : 'Draft'}
                    </span>
                    <span className="text-xs font-bold text-slate-800">
                      {course.price > 0 ? `₹${course.price}` : 'Free'}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900 mb-1">{course.title}</h3>
                  <p className="text-xs text-slate-500 line-clamp-2 mb-4">
                    {course.description || 'No description'}
                  </p>
                </div>
                <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                  <Link
                    href={`/admin/courses/${course.id}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 text-xs font-bold hover:bg-blue-100"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    Manage Content
                  </Link>
                  <Link
                    href={`/courses/${course.id}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Preview
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === 'enrollments' && (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-4">Course</th>
                    <th className="py-3 px-4">Amount Paid</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {enrollments.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-xs text-slate-500">
                        No course purchases recorded yet.
                      </td>
                    </tr>
                  ) : (
                    enrollments.map((enr: any, idx: number) => (
                      <tr key={enr.id || idx} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-medium text-slate-900">
                          {enr.userName || enr.userEmail || enr.userId}
                        </td>
                        <td className="py-3 px-4 text-slate-700">{enr.courseTitle || enr.courseId}</td>
                        <td className="py-3 px-4 font-semibold text-slate-900">
                          ₹{enr.amountPaid ?? 0}
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-xs font-semibold">
                            Active
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {activeTab === 'profile' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 max-w-xl">
            <h2 className="text-lg font-bold text-slate-900 mb-4">Faculty Profile</h2>
            {profileSaved && (
              <div className="mb-4 p-3 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-semibold">
                Profile updated successfully
              </div>
            )}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await lmsApi.updateProfile({
                    fullName: profileName,
                    avatarUrl: profileAvatar,
                    mobile: profileMobile,
                  });
                  setProfileSaved(true);
                  setTimeout(() => setProfileSaved(false), 3000);
                } catch {}
              }}
              className="space-y-4"
            >
              <div className="flex items-center gap-4 mb-2">
                {profileAvatar ? (
                  <img
                    src={profileAvatar}
                    alt="Profile"
                    className="w-16 h-16 rounded-full object-cover border border-slate-200"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-full bg-blue-100 text-blue-700 font-bold text-lg flex items-center justify-center">
                    {(profileName || 'F').charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="flex-1">
                  <FileUploadInput
                    label="Profile Image"
                    value={profileAvatar}
                    onChange={setProfileAvatar}
                    accept="image/*"
                    placeholder="https://... or upload image"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile Number</label>
                <input
                  type="tel"
                  placeholder="+91..."
                  value={profileMobile}
                  onChange={(e) => setProfileMobile(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  disabled
                  value={user?.email || ''}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Role</label>
                <input
                  type="text"
                  disabled
                  value={user?.role || 'INSTRUCTOR'}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 text-slate-500"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-xs font-bold bg-blue-600 text-white hover:bg-blue-700"
              >
                Save Profile
              </button>
            </form>
          </div>
        )}
      </main>

      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900">Upload New Course</h2>
              <button onClick={() => setCreateOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            {error && (
              <div className="mb-3 p-3 rounded-lg bg-red-50 text-red-700 text-xs font-medium">{error}</div>
            )}
            <form onSubmit={handleCreateCourse} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Course Title *</label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Duration</label>
                  <input
                    type="text"
                    value={form.duration}
                    onChange={(e) => setForm({ ...form, duration: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Price (₹)</label>
                  <input
                    type="number"
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg text-xs font-bold bg-blue-600 text-white hover:bg-blue-700"
                >
                  {saving ? 'Creating...' : 'Create & Upload Content'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <SiteFooter />
    </div>
  );
}
