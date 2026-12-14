'use client';

import { useState } from 'react';
import Link from 'next/link';
import { BadgeCheck, Calendar, ChevronDown, Clock, ExternalLink, Gauge, GraduationCap, LayoutDashboard, Zap, BarChart3, CheckCircle, FileText, Trophy, Users, Video, Award, BookOpen, Shield } from 'lucide-react';

export default function StudentDashboard() {
  const [activeTab, setActiveTab] = useState<'overview' | 'courses' | 'progress' | 'upcoming'>('overview');

  // Sample data for pan-India platform
  const userData = {
    name: 'Rahul Sharma',
    enrollments: 12,
    completedCourses: 7,
    avgScore: 87,
    nextExam: 'JEE Main 2025',
    examDate: '2025-01-20'
  };

  const quickActions = [
    { href: "/student/admit-card", icon: FileText, title: "Admit Card", desc: "Download hall ticket & center details", color: "amber", badge: null },
    { href: "/student/exams", icon: Award, title: "Live / Mock Exams", desc: "Attempt proctored assessments", color: "blue", badge: "New" },
    { href: "/student/exam/results", icon: BarChart3, title: "Exam Scorecards", desc: "View rank, percentiles & analytics", color: "emerald", badge: null },
    { href: "/student/live-classes", icon: Video, title: "Live Classes", desc: "Join scheduled classes", color: "indigo", badge: null },
    { href: "/student/resources", icon: BookOpen, title: "Study Resources", desc: "Notes, videos & practice tests", color: "purple", badge: null },
    { href: "/student/certificates", icon: BadgeCheck, title: "Certificates", desc: "Verified completion certificates", color: "rose", badge: null }
  ];

  const statCards = [
    { label: "Enrolled Courses", value: userData.enrollments, icon: GraduationCap, color: "blue" },
    { label: "Completed Assessments", value: userData.completedCourses, icon: CheckCircle, color: "emerald" },
    { label: "Average Score", value: `${userData.avgScore}%`, icon: Trophy, color: "amber" }
  ];

  const colorMap = {
    blue: "text-blue-600 bg-blue-50 border-blue-100",
    emerald: "text-emerald-600 bg-emerald-50 border-emerald-100",
    amber: "text-amber-600 bg-amber-50 border-amber-100",
    indigo: "text-indigo-600 bg-indigo-50 border-indigo-100",
    purple: "text-purple-600 bg-purple-50 border-purple-100",
    rose: "text-rose-600 bg-rose-50 border-rose-100"
  };

  const recentCourses = [
    { id: 'phy-101', title: 'Physics - Mechanics', progress: 85, instructor: 'Dr. A.K. Singh', icon: BookOpen },
    { id: 'chem-202', title: 'Chemistry - Organic', progress: 60, instructor: 'Prof. S. Mehta', icon: BookOpen },
    { id: 'math-303', title: 'Mathematics - Calculus', progress: 92, instructor: 'Dr. R. Kumar', icon: BookOpen },
  ];

  const upcomingExams = [
    { id: 'jee-main-mock-1', title: 'JEE Main Mock 1', date: '2024-12-15', time: '9:00 AM', duration: '3 hours' },
    { id: 'neet-section-test', title: 'NEET Section Test', date: '2024-12-20', time: '2:00 PM', duration: '2 hours' },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-16">
      <div className="max-w-7xl mx-auto px-6 py-8">
        {/* Welcome Banner */}
        <div className="rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 p-8 shadow-lg border border-slate-200 text-white relative overflow-hidden mb-8">
          <div className="absolute inset-0 opacity-10">
            <svg className="w-full h-full" viewBox="0 0 400 400" fill="none">
              <defs>
                <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
                  <path d="M40 0H0v40" stroke="white" strokeWidth="1" opacity="0.1"/>
                </pattern>
              </defs>
              <rect width="100%" height="100%" fill="url(#grid)" />
            </svg>
          </div>
          <div className="relative z-10 max-w-2xl">
            <span className="text-xs font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-white/20 text-white border border-white/30 inline-block mb-3">
              Student Portal
            </span>
            <h1 className="text-3xl font-bold tracking-tight mb-2">
              Welcome back, {userData.name}!
            </h1>
            <p className="text-sm text-blue-100 leading-relaxed">
              Access your upcoming proctored entrance assessments, download official hall tickets, and track your progress.
            </p>
          </div>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 mb-8">
          {statCards.map((stat, idx) => {
            const Icon = stat.icon;
            const colorClass = colorMap[stat.color as keyof typeof colorMap] as string;
            return (
              <div key={idx} className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition-all">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">{stat.label}</span>
                  <div className={`w-10 h-10 rounded-xl ${colorClass.split(' ')[1]} flex items-center justify-center`}>
                    <Icon className="w-5 h-5" />
                  </div>
                </div>
                <div className="text-2xl font-black text-slate-900">
                  {stat.value}
                </div>
              </div>
            );
          })}
        </div>

        {/* Exam Quick Actions */}
        <div className="mb-10">
          <h2 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
            <Zap className="w-4 h-4 text-blue-500" />
            Quick Actions
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {quickActions.map((action, idx) => {
              const Icon = action.icon;
              const colorClass = colorMap[action.color as keyof typeof colorMap];
              return (
                <Link
                  key={idx}
                  href={action.href}
                  className="group p-5 rounded-xl bg-white border border-slate-200 shadow-sm hover:border-slate-300 hover:shadow-md transition-all flex items-center gap-4"
                >
                  <div className={`w-12 h-12 rounded-xl ${colorClass.split(' ')[1]} flex items-center justify-center`}>
                    <Icon className="w-6 h-6" />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <h3 className="font-bold text-slate-900 text-sm group-hover:text-blue-600 transition-colors">
                        {action.title}
                      </h3>
                      {action.badge && (
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">
                          {action.badge}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">{action.desc}</p>
                  </div>
                  <ExternalLink className="w-4 h-4 text-slate-400 group-hover:text-blue-600 transition-colors" />
                </Link>
              );
            })}
          </div>
        </div>

        {/* My Courses Section */}
        <div>
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-blue-500" />
              Your Enrolled Programs
            </h2>
            <Link href="/courses" className="text-xs font-bold text-blue-600 hover:text-blue-700 transition-colors">
              Browse All Programs &rarr;
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {recentCourses.map((course, idx) => (
              <div key={idx} className="group">
                <div className="rounded-xl bg-white border border-slate-200 shadow-sm hover:shadow-md transition-all overflow-hidden">
                  <div className="p-6">
                    <div className="flex justify-between items-start mb-3">
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                        Course
                      </span>
                      <span className="text-xs text-emerald-600 font-bold">Active</span>
                    </div>
                    <h3 className="text-base font-bold text-slate-900 mb-2 line-clamp-1">{course.title}</h3>
                    <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed mb-4">
                      {course.instructor}
                    </p>
                    <div className="flex items-center gap-3 text-xs text-slate-500">
                      <div className="flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>4h 32m remaining</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <Users className="w-3 h-3" />
                        <span>25 students</span>
                      </div>
                    </div>
                  </div>
                  <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-between items-center">
                    <Link
                      href={`/student/course/${course.id}`}
                      className="text-xs text-slate-600 hover:text-blue-600 transition-colors"
                    >
                      View Details &rarr;
                    </Link>
                    <Link
                      href={`/student/course/${course.id}/modules`}
                      className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors shadow-sm"
                    >
                      Continue
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Upcoming Exams */}
        <div className="mt-12">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Award className="w-5 h-5 text-amber-500" />
              Scheduled Exams
            </h2>
            <Link href="/student/exams" className="text-xs font-bold text-amber-600 hover:text-amber-700 transition-colors">
              View All &rarr;
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {upcomingExams.map(exam => (
              <Link key={exam.id} href={`/exams/${exam.id}/sessions`} className="group">
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 hover:shadow-md transition">
                  <div className="flex items-start gap-3 mb-3">
                    <div className="w-10 h-10 rounded-lg bg-amber-100 flex items-center justify-center">
                      <Shield className="w-5 h-5 text-amber-600" />
                    </div>
                    <div className="flex-1">
                      <h3 className="font-bold text-slate-900 text-sm mb-1 line-clamp-1">{exam.title}</h3>
                      <p className="text-xs text-slate-500">Proctored Exam</p>
                    </div>
                  </div>
                  <div className="text-xs text-slate-600 mb-3">
                    {new Date(exam.date).toLocaleDateString('en-US', {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric'
                    })} &bull; {exam.time} ({exam.duration})
                  </div>
                  <button className="w-full text-center py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition-colors">
                    Schedule Exam
                  </button>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}