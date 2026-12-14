'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Building2, Mail, Phone, UserPlus, Shield, Award, BarChart3, Users, Settings } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { lmsApi } from '@/services/api';
import SiteHeader from '@/components/layout/SiteHeader';
import SiteFooter from '@/components/layout/SiteFooter';

export default function BusinessSignUp() {
  const router = useRouter();
  const setAuth = useAuthStore((s) => s.setAuth);

  const [formData, setFormData] = useState({
    companyName: '',
    contactPerson: '',
    email: '',
    mobile: '',
    employeeCount: '1-50',
    useCase: 'Training',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await lmsApi.register({ ...formData, userType: 'enterprise' });
      if (res.success && res.data) {
        setAuth(res.data.user, res.data.accessToken);
        router.push(`/auth/verify-otp?email=${encodeURIComponent(formData.email)}`);
      } else {
        setError(res.error || 'Registration failed. Please verify your details.');
      }
    } catch (err: any) {
      setError(err.message || 'An error occurred during registration.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <SiteHeader activeAudience="businesses" />
      <main className="flex-1 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg">
        <div className="text-center mb-6">
          <h1 className="font-heading text-3xl font-extrabold text-slate-900 mb-2">Business Account</h1>
          <p className="text-slate-600 text-sm">Enterprise learning solutions for your organization</p>
        </div>

        {/* Benefits */}
        <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-8 mb-6">
          <h3 className="font-heading font-bold text-slate-900 mb-4">Enterprise Features:</h3>
          <div className="grid md:grid-cols-3 gap-4">
            {[
              { icon: Users, title: "Bulk Enrollment", desc: "Add teams easily" },
              { icon: Settings, title: "Admin Controls", desc: "Role-based permissions" },
              { icon: BarChart3, title: "Analytics Dashboard", desc: "Team performance metrics" },
            ].map(benefit => (
              <div key={benefit.title} className="p-4 bg-slate-50 rounded-xl text-center">
                <benefit.icon className="w-6 h-6 text-blue-600 mx-auto mb-2" />
                <h4 className="font-bold text-slate-900 text-xs">{benefit.title}</h4>
                <p className="text-xs text-slate-500">{benefit.desc}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Form Card */}
        <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-8">
          {error && (
            <div className="mb-6 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5">
                <Building2 className="w-4 h-4" />
                Company Name
              </label>
              <input
                type="text"
                required
                value={formData.companyName}
                onChange={(e) => setFormData({ ...formData, companyName: e.target.value })}
                placeholder="TechCorp Solutions Pvt. Ltd."
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
              />
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5">
                <UserPlus className="w-4 h-4" />
                Contact Person
              </label>
              <input
                type="text"
                required
                value={formData.contactPerson}
                onChange={(e) => setFormData({ ...formData, contactPerson: e.target.value })}
                placeholder="John Smith (Admin)"
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
              />
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5">
                <Mail className="w-4 h-4" />
                Official Email
              </label>
              <input
                type="email"
                required
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                placeholder="admin@company.com"
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
              />
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5">
                <Phone className="w-4 h-4" />
                Mobile Number
              </label>
              <input
                type="tel"
                required
                pattern="[6-9][0-9]{9}"
                value={formData.mobile}
                onChange={(e) => setFormData({ ...formData, mobile: e.target.value })}
                placeholder="9876543210"
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Team Size
              </label>
              <select
                value={formData.employeeCount}
                onChange={(e) => setFormData({ ...formData, employeeCount: e.target.value })}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
              >
                <option value="1-50">1-50 employees</option>
                <option value="51-200">51-200 employees</option>
                <option value="201-500">201-500 employees</option>
                <option value="500+">500+ employees</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Primary Use Case
              </label>
              <select
                value={formData.useCase}
                onChange={(e) => setFormData({ ...formData, useCase: e.target.value })}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
              >
                <option value="Training">Employee Training</option>
                <option value="Certification">Professional Certification</option>
                <option value="Compliance">Compliance Training</option>
                <option value="ExamPrep">Exam Preparation</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-3.5 px-4 rounded-xl font-semibold text-white bg-blue-600 hover:bg-blue-700 transition-all duration-200 disabled:opacity-50 shadow-lg shadow-blue-600/20 text-sm"
            >
              {loading ? 'Creating Business Account...' : 'Get Enterprise Access'}
            </button>
          </form>

          <div className="mt-4 text-center">
            <Link href="/auth/register/individual" className="text-xs text-blue-600 hover:text-blue-500 font-medium">
              ← Back to Individual Registration
            </Link>
          </div>
        </div>
      </div>
      </main>
      <SiteFooter />
    </div>
  );
}