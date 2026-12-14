'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { lmsApi } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';

export default function StudentProfilePage() {
  const { user, setUser } = useAuthStore();
  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    mobile: '',
    targetExam: '',
    state: '',
    district: ''
  });
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  useEffect(() => {
    if (user) {
      setFormData({
        fullName: user.fullName || '',
        email: user.email || '',
        mobile: user.mobile || '',
        targetExam: user.targetExam || '',
        state: (user as any).state || '',
        district: (user as any).district || ''
      });
    }
  }, [user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setStatusMsg(null);

    try {
      const res = await lmsApi.updateProfile(formData);
      if (res.success) {
        if (user) {
          setUser({ ...user, ...formData });
        }
        setStatusMsg({ text: 'Profile updated successfully!', type: 'success' });
      } else {
        setStatusMsg({ text: res.error || 'Failed to update profile.', type: 'error' });
      }
    } catch (e: any) {
      setStatusMsg({ text: e.message || 'Error updating profile.', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-black flex flex-col">
      <header className="border-b border-black/20 bg-white/80 px-6 h-16 flex items-center justify-between shadow-sm">
        <Link href="/student/dashboard" className="text-xs font-semibold text-black/70 hover:text-black transition-colors">
          &larr; Back to Dashboard
        </Link>
        <span className="text-xs font-bold text-blue-600 uppercase tracking-wider">Account Settings</span>
      </header>

      <main className="max-w-2xl w-full mx-auto px-6 py-12 flex-1">
        <div className="bg-white border border-black/20 rounded-3xl p-8 shadow-xl shadow-black/200">
          <div className="flex items-center gap-4 mb-8">
            <div className="w-14 h-14 rounded-2xl bg-blue-100 border border-blue-200 flex items-center justify-center font-bold text-xl text-blue-700">
              {user?.fullName?.charAt(0) || 'U'}
            </div>
            <div>
              <h1 className="text-xl font-bold text-black">{user?.fullName}</h1>
              <p className="text-xs text-black/50">{user?.email} • <span className="capitalize text-emerald-600 font-semibold">{user?.role}</span></p>
            </div>
          </div>

          {statusMsg && (
            <div className={`p-4 rounded-xl text-xs mb-6 border ${
              statusMsg.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-rose-50 border-rose-200 text-rose-700'
            }`}>
              {statusMsg.text}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div>
              <label className="block text-black/70 font-semibold mb-1">Full Name</label>
              <input
                type="text"
                required
                value={formData.fullName}
                onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                className="w-full px-4 py-2.5 rounded-xl bg-white border border-black/30 text-black focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-black/70 font-semibold mb-1">Mobile Number</label>
              <input
                type="tel"
                value={formData.mobile}
                onChange={(e) => setFormData({ ...formData, mobile: e.target.value })}
                className="w-full px-4 py-2.5 rounded-xl bg-white border border-black/30 text-black focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-black/70 font-semibold mb-1">Target Exam / Core Focus</label>
              <input
                type="text"
                value={formData.targetExam}
                onChange={(e) => setFormData({ ...formData, targetExam: e.target.value })}
                placeholder="e.g. AI / Cloud Architecture"
                className="w-full px-4 py-2.5 rounded-xl bg-white border border-black/30 text-black focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-black/70 font-semibold mb-1">State</label>
                <input
                  type="text"
                  value={formData.state}
                  onChange={(e) => setFormData({ ...formData, state: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl bg-white border border-black/30 text-black focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-black/70 font-semibold mb-1">District</label>
                <input
                  type="text"
                  value={formData.district}
                  onChange={(e) => setFormData({ ...formData, district: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl bg-white border border-black/30 text-black focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 mt-4 rounded-xl font-bold text-white bg-blue-600 hover:bg-blue-500 transition-colors shadow-lg shadow-blue-600/20 disabled:opacity-50"
            >
              {loading ? 'Saving Changes...' : 'Update Profile'}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
