'use client';

import { useState, useEffect } from 'react';
import { Users, BookOpen, Award, Globe, Shield, Target, Heart, Lightbulb } from 'lucide-react';
import SiteHeader from '@/components/layout/SiteHeader';
import SiteFooter from '@/components/layout/SiteFooter';
import { adminApi } from '@/services/api';

export default function AboutPage() {
  const [activeTab, setActiveTab] = useState<'mission' | 'vision' | 'team' | 'impact'>('mission');
  const [cmsAbout, setCmsAbout] = useState<any>(null);

  useEffect(() => {
    adminApi.getWebsiteCms()
      .then((res) => { if (res?.success && res.data?.about) setCmsAbout(res.data.about); })
      .catch(() => {});
  }, []);

  const stats = [
    { label: 'Students & Pros Trained', value: '25,000+', icon: Users },
    { label: 'Courses & Exams', value: '120+', icon: BookOpen },
    { label: 'Certificates Issued', value: '15,000+', icon: Award },
    { label: 'Cities Covered', value: '50+', icon: Globe },
    { label: 'Faculty Members', value: '200+', icon: Target },
    { label: 'Institution Partners', value: '150+', icon: Shield },
  ];

  const team = [
    { name: 'Dr. Rajesh Kumar', title: 'Founder & CEO', field: 'IIT Delhi Alumnus' },
    { name: 'Priya Sharma', title: 'Head of Academics', field: '30+ years teaching' },
    { name: 'Amit Singh', title: 'Technology Lead', field: 'CTO, former Google' },
    { name: 'Dr. Neha Patel', title: 'Exam Strategy', field: 'NEET Topper' },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <SiteHeader />

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-14">
        {/* Hero */}
        <section className="text-center mb-12">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-100 border border-blue-200 text-blue-700 text-xs font-bold mb-5">
            <Heart className="w-3.5 h-3.5" />
            <span>Building India&apos;s Premier Learning Platform</span>
          </div>
          <h1 className="font-heading text-4xl font-extrabold text-slate-900 mb-4">
            {cmsAbout?.heroTitle || 'Empowering Learners & Organizations Across India'}
          </h1>
          <p className="text-slate-600 text-sm max-w-3xl mx-auto leading-relaxed">
            {cmsAbout?.heroSubtitle ||
              'NG-LMS is a unified learning and examination platform built for competitive exam aspirants, working professionals, universities, and enterprise teams.'}
          </p>
        </section>

        {/* Stats Grid */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-12">
          {stats.map((stat) => {
            const Icon = stat.icon;
            return (
              <div key={stat.label} className="bg-white rounded-2xl border border-slate-200 p-5 flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center flex-shrink-0">
                  <Icon className="w-6 h-6" />
                </div>
                <div>
                  <div className="text-2xl font-bold text-slate-900">{stat.value}</div>
                  <p className="text-xs text-slate-500">{stat.label}</p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Tab Navigation ABOVE Content */}
        <div className="flex items-center gap-2 mb-6 overflow-x-auto pb-2">
          {(
            [
              { key: 'mission', label: 'Mission' },
              { key: 'vision', label: 'Vision' },
              { key: 'team', label: 'Team' },
              { key: 'impact', label: 'Impact' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`px-5 py-2.5 rounded-full text-xs font-bold transition-colors ${
                activeTab === tab.key
                  ? 'bg-blue-600 text-white'
                  : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab Content */}
        {activeTab === 'mission' && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-8">
            <h2 className="font-heading text-2xl font-bold text-slate-900 mb-4">Our Mission</h2>
            <p className="text-sm text-slate-600 mb-4 leading-relaxed">
              {cmsAbout?.mission ||
                'To make high-quality exam preparation, career upskilling, and fair online assessment accessible to every learner and institution across India, regardless of location or background.'}
            </p>
            <ul className="space-y-3 text-sm text-slate-700">
              <li className="flex items-start gap-3">
                <Lightbulb className="w-4 h-4 text-amber-500 mt-0.5 flex-shrink-0" />
                <span>Expert-led content by IIT/IISc, AIIMS, IIM faculty and industry practitioners</span>
              </li>
              <li className="flex items-start gap-3">
                <Lightbulb className="w-4 h-4 text-amber-500 mt-0.5 flex-shrink-0" />
                <span>AI-powered proctored mock exams and Safe Exam Browser security</span>
              </li>
              <li className="flex items-start gap-3">
                <Lightbulb className="w-4 h-4 text-amber-500 mt-0.5 flex-shrink-0" />
                <span>Flexible tracks for students, working professionals, and enterprise teams</span>
              </li>
            </ul>
          </div>
        )}

        {activeTab === 'vision' && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-8">
            <h2 className="font-heading text-2xl font-bold text-slate-900 mb-4">Our Vision</h2>
            <p className="text-sm text-slate-600 mb-4 leading-relaxed">
              {cmsAbout?.vision ||
                'An India where every student and working professional has access to world-class education, verified certifications, and fair assessments to achieve their highest potential.'}
            </p>
            <p className="text-sm text-slate-600 leading-relaxed">
              We envision a future where geographical barriers no longer hinder educational excellence, and every
              learner can grow on equal footing.
            </p>
          </div>
        )}

        {activeTab === 'team' && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-8">
            <h2 className="font-heading text-2xl font-bold text-slate-900 mb-6">Our Leadership</h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {team.map((member) => (
                <div key={member.name} className="text-center p-4 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="w-16 h-16 rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white font-bold text-lg mx-auto mb-3">
                    {member.name.split(' ').map((n) => n[0]).join('')}
                  </div>
                  <h3 className="font-bold text-slate-900 text-sm">{member.name}</h3>
                  <p className="text-xs text-blue-600 font-medium mt-0.5">{member.title}</p>
                  <p className="text-xs text-slate-500 mt-1">{member.field}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'impact' && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-8">
            <h2 className="font-heading text-2xl font-bold text-slate-900 mb-6">Key Highlights &amp; Impact</h2>
            <ul className="grid sm:grid-cols-2 gap-4 text-sm text-slate-600">
              <li className="p-4 rounded-xl bg-slate-50 border border-slate-100">Strong improvement in mock exam percentile scores</li>
              <li className="p-4 rounded-xl bg-slate-50 border border-slate-100">200+ teachers trained through our faculty enablement program</li>
              <li className="p-4 rounded-xl bg-slate-50 border border-slate-100">Tamper-evident audit chains for AI-proctored online exams</li>
              <li className="p-4 rounded-xl bg-slate-50 border border-slate-100">50+ partner exam centers across India</li>
            </ul>
          </div>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
