'use client';

import { useState } from 'react';
import Link from 'next/link';
import { BadgeCheck, Calendar, ChevronDown, Clock, ExternalLink, Gauge, GraduationCap, LayoutDashboard, Zap, BarChart3, CheckCircle, FileText, Trophy, Users, Video, Award, BookOpen, Shield, Star, ChevronLeft, ChevronRight } from 'lucide-react';

export default function StudentExamsPage() {
  const [activeTab, setActiveTab] = useState<'upcoming' | 'past' | 'practice'>('upcoming');

  // Sample data for pan-India exams
  const upcomingExams = [
    {
      id: 'jee-main-mock-1',
      title: 'JEE Main Mock Test - 1',
      examCode: 'JEE-MAIN-MOCK-001',
      date: '2024-12-15',
      time: '9:00 AM - 12:00 PM',
      duration: '3 hours',
      fee: 650,
      status: 'scheduled',
      proctored: true,
      questions: 120,
      field: 'Engineering'
    },
    {
      id: 'neet-section-test',
      title: 'NEET Section Test',
      examCode: 'NEET-SEC-TEST',
      date: '2024-12-20',
      time: '2:00 PM - 4:00 PM',
      duration: '2 hours',
      fee: 550,
      status: 'scheduleable',
      proctored: true,
      questions: 60,
      field: 'Medical'
    },
    {
      id: 'gate-apt-test',
      title: 'GATE Aptitude & Reasoning',
      examCode: 'GATE-APT-01',
      date: '2024-12-18',
      time: '10:00 AM - 12:00 PM',
      duration: '2 hours',
      fee: 400,
      status: 'available',
      proctored: false,
      questions: 65,
      field: 'Post Graduate'
    },
  ];

  const pastExams = [
    {
      id: 'jee-main-mock-001',
      title: 'JEE Main Mock Test - 1',
      examCode: 'JEE-MAIN-MOCK-001',
      date: '2024-11-15',
      score: 82,
      percentile: 92,
      rank: 12,
      maxScore: 100,
      duration: '3 hours',
      questions: 120,
      result: 'Pass'
    },
    {
      id: 'neet-practice-01',
      title: 'NEET Practice Set',
      examCode: 'NEET-PRACTICE-01',
      date: '2024-11-10',
      score: 76,
      percentile: 78,
      rank: 45,
      maxScore: 100,
      duration: '3 hours',
      questions: 200,
      result: 'Pass'
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <div className="bg-blue-600 text-white text-xs font-semibold py-2.5 px-6 text-center tracking-wide">
        <span className="bg-amber-400 text-slate-900 font-extrabold px-2 py-0.5 rounded mr-2 uppercase tracking-widest text-[10px]">Pan-India LMS</span>
        Student Exams
      </div>

      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200/50 shadow-sm">
        <div className="max-w-7xl mx-auto flex items-center justify-between px-6 h-20">
          <Link href="/student/dashboard" className="flex items-center gap-2 no-underline text-slate-600 hover:text-blue-600">
            <ChevronLeft className="w-4 h-4" />
            <span>Dashboard</span>
          </Link>

          <nav className="hidden lg:flex items-center gap-8">
            <Link href="/" className="text-slate-600 hover:text-blue-600 transition text-sm font-medium">Home</Link>
            <Link href="/exams" className="text-blue-600 font-bold text-sm">Exams</Link>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-6 py-12">
        <div className="mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="font-heading text-3xl font-extrabold text-slate-900 mb-2">My Examinations</h1>
            <p className="text-slate-600 text-sm">Schedule, take, and review all your mock tests</p>
          </div>
          <Link href="/exams" className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700">
            <Award className="w-4 h-4" />
            <span>Browse All Exams</span>
          </Link>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-2 mb-8 overflow-x-auto pb-4">
          <button
            onClick={() => setActiveTab('upcoming')}
            className={`px-5 py-2.5 rounded-full text-xs font-medium transition ${
              activeTab === 'upcoming'
                ? 'bg-blue-600 text-white'
                : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-50'
            }`}
          >
            Upcoming ({upcomingExams.length})
          </button>
          <button
            onClick={() => setActiveTab('past')}
            className={`px-5 py-2.5 rounded-full text-xs font-medium transition ${
              activeTab === 'past'
                ? 'bg-blue-600 text-white'
                : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-50'
            }`}
          >
            Past Results ({pastExams.length})
          </button>
          <button
            onClick={() => setActiveTab('practice')}
            className={`px-5 py-2.5 rounded-full text-xs font-medium transition ${
              activeTab === 'practice'
                ? 'bg-amber-600 text-white'
                : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-50'
            }`}
          >
            Practice Materials
          </button>
        </div>

        {/* Upcoming Exams */}
        {activeTab === 'upcoming' && (
          <div className="space-y-4">
            {upcomingExams.map(exam => (
              <Link key={exam.id} href={`/exams/${exam.id}/sessions`} className="group bg-white rounded-2xl border border-slate-200 p-6 hover:shadow-lg transition">
                <div className="flex items-start justify-between">
                  <div className="flex items-start gap-4">
                    <div className="w-12 h-12 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center">
                      <Shield className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="font-heading font-bold text-slate-900 mb-1">{exam.title}</h3>
                      <p className="text-xs text-slate-500 mb-2">{exam.examCode} &bull; {exam.field}</p>
                      <div className="flex items-center gap-4 text-xs text-slate-500">
                        <div className="flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          <span>{exam.date}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>{exam.duration}</span>
                        </div>
                        {exam.proctored && (
                          <span className="flex items-center gap-1">
                            <Shield className="w-3 h-3" />
                            <span>AI Proctored</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-slate-500 mb-2">
                      {exam.status === 'scheduled' ? 'Scheduled' : exam.status === 'scheduleable' ? 'Can Schedule' : 'Available'}
                    </div>
                    <Link
                      href={`/exams/${exam.id}/sessions`}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
                    >
                      {exam.status === 'scheduled' ? 'View Details' : 'Schedule Exam'}
                      <ChevronRight className="w-3 h-3" />
                    </Link>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}

        {/* Past Results */}
        {activeTab === 'past' && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="border-b border-slate-100 p-6">
              <h2 className="font-heading font-bold text-slate-900">Past Exam Results</h2>
              <p className="text-xs text-slate-500 mt-1">Review your performance and compare with percentiles</p>
            </div>
            <div className="p-6">
              {pastExams.length === 0 ? (
                <div className="text-center py-12">
                  <BookOpen className="w-12 h-12 text-slate-300 mx-auto mb-4" />
                  <h3 className="font-bold text-slate-600 mb-2">No past results</h3>
                  <p className="text-xs text-slate-500">Take your first mock test to see results here</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {pastExams.map(result => (
                    <Link key={result.id} href={`/student/exam/results/${result.id}`} className="flex items-center justify-between p-4 hover:bg-slate-50 transition">
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
                          <Star className="w-5 h-5" />
                        </div>
                        <div>
                          <h3 className="font-medium text-slate-900 text-sm">{result.title}</h3>
                          <p className="text-xs text-slate-500">{result.date} &bull; {result.duration}</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-right">
                          <span className="text-2xl font-bold text-slate-900">{result.score}/{result.maxScore}</span>
                          <span className="text-xs text-slate-500 block">Percentile: {result.percentile}</span>
                          <span className="text-xs font-medium text-slate-600 block">Rank: {result.rank}</span>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 mt-2" />
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Practice Materials */}
        {activeTab === 'practice' && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
            <h2 className="font-heading font-bold text-slate-900 mb-6">Practice Materials</h2>
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[
                { title: "Physics MCQs", type: "Subject", questions: 500, icon: BookOpen, color: "blue" },
                { title: "Chemistry Practice", type: "Subject", questions: 450, icon: BookOpen, color: "emerald" },
                { title: "Mathematics Problems", type: "Subject", questions: 600, icon: BookOpen, color: "amber" },
                { title: "Full Syllabus Tests", type: "Mock", questions: 120, icon: Award, color: "purple" },
                { title: "Section Tests", type: "Mock", questions: 60, icon: Shield, color: "indigo" },
                { title: "Previous Year Qs", type: "Archive", questions: 800, icon: FileText, color: "rose" },
              ].map((item, idx) => (
                <Link key={idx} href="/student/resources" className="group">
                  <div className="p-4 bg-slate-50 rounded-xl border border-slate-100 hover:border-slate-200 transition">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center">
                        <BookOpen className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="font-medium text-slate-900 text-sm mb-1">{item.title}</h3>
                        <p className="text-xs text-slate-500">{item.type} &bull; {item.questions}+ Questions</p>
                      </div>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}