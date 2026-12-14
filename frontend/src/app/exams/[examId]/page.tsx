'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Calendar, Clock, Award, Users, ChevronLeft, Play, BarChart2, Download, Shield } from 'lucide-react';
import SiteHeader from '@/components/layout/SiteHeader';
import SiteFooter from '@/components/layout/SiteFooter';

export default function ExamDetailPage() {
  const params = useParams() as { examId: string };
  const [activeTab, setActiveTab] = useState<'overview' | 'syllabus' | 'sessions'>('overview');

  // Sample exam data
  const exam = {
    id: params.examId || 'jee-main-2025',
    title: 'JEE Main 2025',
    field: 'Engineering',
    examDate: '2025-01-20',
    duration: '3 hours',
    fee: 650,
    language: 'English, Hindi',
    pattern: 'Multiple Choice Questions (MCQ) + Numerical Value Type (NVT)',
    sections: [
      { name: 'Physics', questions: 25, marks: 100 },
      { name: 'Chemistry', questions: 25, marks: 100 },
      { name: 'Mathematics', questions: 25, marks: 100 },
    ],
    syllabus: [
      'Physics: Mechanics, Optics, Thermodynamics, EMF',
      'Chemistry: Organic, Inorganic, Physical',
      'Mathematics: Algebra, Calculus, Trigonometry, Coordinate Geometry',
    ],
    sessions: [
      { id: 'session-1', date: '2025-01-15', time: '9:00 AM - 12:00 PM', status: 'available' },
      { id: 'session-2', date: '2025-01-16', time: '2:00 PM - 5:00 PM', status: 'available' },
      { id: 'session-3', date: '2025-01-17', time: '9:00 AM - 12:00 PM', status: 'available' },
    ],
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <SiteHeader />

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-10">
        <div className="mb-4">
          <Link href="/exams" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-blue-600 transition-colors">
            <ChevronLeft className="w-4 h-4" />
            Back to Exams
          </Link>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          {/* Exam Header */}
          <div className="bg-gradient-to-r from-blue-600 to-indigo-600 p-6 text-white">
            <div className="flex items-start justify-between">
              <div>
                <h1 className="font-heading text-white text-3xl font-bold mb-2">{exam.title}</h1>
                <p className="text-blue-100 text-sm mb-4">{exam.field}</p>
                <div className="flex items-center gap-6 text-blue-100 text-xs">
                  <div className="flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    <span>{exam.examDate}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    <span>{exam.duration}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Shield className="w-3 h-3" />
                    <span>{exam.language}</span>
                  </div>
                </div>
              </div>
              <div className="text-center bg-white/10 px-4 py-2 rounded-full">
                <span className="text-xs text-blue-200 uppercase tracking-wider">Registration Fee</span>
                <span className="text-2xl font-bold text-white">₹{exam.fee}</span>
              </div>
            </div>
          </div>

          {/* Tabs */}
          <div className="border-b border-slate-200">
            <div className="flex gap-1 mb-0 overflow-x-auto">
              {(['overview', 'syllabus', 'sessions'] as const).map(tab => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`px-6 py-3 text-xs font-medium border-b-2 transition ${
                    activeTab === tab
                      ? 'border-blue-600 text-blue-600 bg-blue-50'
                      : 'border-transparent text-slate-600 hover:text-blue-600 hover:border-slate-300'
                  }`}
                >
                  {tab === 'overview' ? 'Overview' : tab === 'syllabus' ? 'Syllabus' : 'Schedule'}
                </button>
              ))}
            </div>
          </div>

          {/* Tab Content */}
          <div className="p-6">
            {activeTab === 'overview' && (
              <div>
                <div className="grid lg:grid-cols-2 gap-6">
                  <div>
                    <h3 className="font-heading font-bold text-slate-900 mb-4">Exam Pattern</h3>
                    <div className="bg-slate-50 rounded-xl p-4 mb-4">
                      <p className="text-xs text-slate-600 mb-2">{exam.pattern}</p>
                      <div className="space-y-3">
                        {exam.sections.map(section => (
                          <div key={section.name} className="flex items-center justify-between">
                            <span className="text-xs text-slate-700">{section.name}</span>
                            <div className="flex items-center gap-2">
                              <span className="text-xs text-slate-500">{section.questions} Qs</span>
                              <span className="text-xs font-medium text-slate-900">{section.marks} marks</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <h3 className="font-heading font-bold text-slate-900 mb-4">Downloadables</h3>
                    <div className="flex flex-col gap-2">
                      <button className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl hover:bg-slate-100 transition text-left">
                        <Download className="w-5 h-5 text-blue-600" />
                        <div>
                          <p className="font-medium text-slate-900 text-sm">Full Syllabus PDF</p>
                          <p className="text-xs text-slate-500">Download official syllabus document</p>
                        </div>
                      </button>
                      <button className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl hover:bg-slate-100 transition text-left">
                        <Download className="w-5 h-5 text-blue-600" />
                        <div>
                          <p className="font-medium text-slate-900 text-sm">Previous Year Papers</p>
                          <p className="text-xs text-slate-500">Last 5 years question papers</p>
                        </div>
                      </button>
                    </div>
                  </div>

                  <div>
                    <h3 className="font-heading font-bold text-slate-900 mb-4">Quick Stats</h3>
                    <div className="grid grid-cols-3 gap-4 mb-4">
                      <div className="text-center p-4 bg-slate-50 rounded-xl">
                        <Award className="w-6 h-6 text-amber-500 mx-auto mb-2" />
                        <p className="text-lg font-bold text-slate-900">95%</p>
                        <p className="text-xs text-slate-500">Pass Rate</p>
                      </div>
                      <div className="text-center p-4 bg-slate-50 rounded-xl">
                        <Users className="w-6 h-6 text-blue-500 mx-auto mb-2" />
                        <p className="text-lg font-bold text-slate-900">1.2K</p>
                        <p className="text-xs text-slate-500">Registered</p>
                      </div>
                      <div className="text-center p-4 bg-slate-50 rounded-xl">
                        <BarChart2 className="w-6 h-6 text-green-500 mx-auto mb-2" />
                        <p className="text-lg font-bold text-slate-900">87%</p>
                        <p className="text-xs text-slate-500">Average Score</p>
                      </div>
                    </div>

                    <Link href={`/exams/${exam.id}/sessions`} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white font-medium text-sm hover:bg-blue-700">
                      <Play className="w-4 h-4 fill-current" />
                      <span>Schedule Exam Session</span>
                    </Link>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'syllabus' && (
              <div>
                <h3 className="font-heading font-bold text-slate-900 mb-6">Syllabus</h3>
                <div className="grid md:grid-cols-3 gap-4">
                  {exam.syllabus.map((item, idx) => (
                    <div key={idx} className="bg-slate-50 rounded-xl p-4">
                      <h4 className="font-medium text-slate-900 text-sm mb-2 flex items-center gap-2">
                        <div className="w-2 h-2 rounded-full bg-blue-600"></div>
                        Subject Topic
                      </h4>
                      <p className="text-xs text-slate-600">{item}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'sessions' && (
              <div>
                <h3 className="font-heading font-bold text-slate-900 mb-6">Available Sessions</h3>
                <div className="space-y-3">
                  {exam.sessions.map(session => (
                    <div key={session.id} className="flex items-center justify-between p-4 bg-white border border-slate-200 rounded-xl hover:shadow-sm transition">
                      <div>
                        <h4 className="font-medium text-slate-900 text-sm">{session.date}</h4>
                        <p className="text-xs text-slate-500">{session.time}</p>
                      </div>
                      <Link href={`/exams/${exam.id}/sessions/${session.id}`} className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-medium hover:bg-blue-700">
                        Select
                      </Link>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}