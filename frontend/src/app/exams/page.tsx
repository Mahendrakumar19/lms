'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Search, Calendar, Clock, Award, ChevronRight, BookOpen, Shield, BarChart2 } from 'lucide-react';
import SiteHeader from '@/components/layout/SiteHeader';
import SiteFooter from '@/components/layout/SiteFooter';

export default function ExamsPage() {
  const [searchTerm, setSearchTerm] = useState('');
  const [filter, setFilter] = useState<'all' | 'upcoming' | 'live' | 'completed'>('all');

  // Sample exam data - in real app this would come from API
  const exams = [
    {
      id: 'jee-main-2025',
      title: 'JEE Main 2025',
      field: 'Engineering',
      examDate: '2025-01-20',
      duration: '3 hours',
      fee: 650,
      status: 'upcoming',
      icon: BookOpen,
      questions: '120 Questions'
    },
    {
      id: 'neet-2025',
      title: 'NEET 2025',
      field: 'Medical',
      examDate: '2025-02-15',
      duration: '3 hours',
      fee: 550,
      status: 'upcoming',
      icon: Award,
      questions: '200 Questions'
    },
    {
      id: 'gate-2025',
      title: 'GATE 2025',
      field: 'Post Graduate',
      examDate: '2025-02-03',
      duration: '3 hours',
      fee: 750,
      status: 'upcoming',
      icon: Shield,
      questions: '65 Questions'
    },
    {
      id: 'cat-2025',
      title: 'CAT 2025',
      field: 'Management',
      examDate: '2025-11-16',
      duration: '3 hours',
      fee: 850,
      status: 'upcoming',
      icon: BarChart2,
      questions: '100 Questions'
    },
  ];

  const upcomingExams = exams.filter(e => e.status === 'upcoming');
  const liveExams = exams.filter(e => e.status === 'live');
  const completedExams = exams.filter(e => e.status === 'completed');

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <SiteHeader />

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-12">
        <div className="mb-8">
          <h1 className="font-heading text-3xl font-extrabold text-slate-900 mb-2">Exam Center</h1>
          <p className="text-slate-600 text-sm">Conduct mock exams, scheduled tests, and competitive exam preparations</p>
        </div>

        {/* Search */}
        <div className="flex items-center gap-4 mb-6">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search exams by name, field..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 bg-white focus:ring-2 focus:ring-blue-500 outline-none text-sm"
            />
          </div>
        </div>

        {/* Status Tabs */}
        <div className="flex items-center gap-2 mb-8 overflow-x-auto pb-4">
          <button
            onClick={() => setFilter('all')}
            className={`px-4 py-2 rounded-full text-xs font-medium transition ${
              filter === 'all'
                ? 'bg-blue-600 text-white'
                : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-50'
            }`}
          >
            All Exams ({exams.length})
          </button>
          <button
            onClick={() => setFilter('upcoming')}
            className={`px-4 py-2 rounded-full text-xs font-medium transition ${
              filter === 'upcoming'
                ? 'bg-blue-600 text-white'
                : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-50'
            }`}
          >
            Upcoming ({upcomingExams.length})
          </button>
          <button
            onClick={() => setFilter('live')}
            className={`px-4 py-2 rounded-full text-xs font-medium transition ${
              filter === 'live'
                ? 'bg-red-600 text-white'
                : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-50'
            }`}
          >
            Live Now ({liveExams.length})
          </button>
          <button
            onClick={() => setFilter('completed')}
            className={`px-4 py-2 rounded-full text-xs font-medium transition ${
              filter === 'completed'
                ? 'bg-green-600 text-white'
                : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-50'
            }`}
          >
            Completed ({completedExams.length})
          </button>
        </div>

        {/* Exams Grid */}
        <div className="grid lg:grid-cols-2 xl:grid-cols-3 gap-6">
          {(filter === 'all' ? exams : filter === 'upcoming' ? upcomingExams : filter === 'live' ? liveExams : completedExams).map(exam => {
            const Icon = exam.icon;
            return (
              <Link key={exam.id} href={`/exams/${exam.id}`}>
                <div className="bg-white rounded-2xl border border-slate-200 p-6 hover:shadow-lg transition cursor-pointer">
                  <div className="flex items-start justify-between mb-4">
                    <div className="w-12 h-12 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center">
                      <Icon className="w-6 h-6" />
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                      exam.status === 'upcoming'
                        ? 'bg-amber-100 text-amber-700'
                        : exam.status === 'live'
                        ? 'bg-red-100 text-red-700'
                        : 'bg-green-100 text-green-700'
                    }`}>
                      {exam.status === 'upcoming' ? 'Upcoming' : exam.status === 'live' ? 'Live' : 'Completed'}
                    </span>
                  </div>
                  <h3 className="font-heading font-bold text-slate-900 mb-2">{exam.title}</h3>
                  <p className="text-xs text-slate-500 mb-4">{exam.field}</p>
                  <div className="flex items-center gap-4 text-xs text-slate-500 mb-4">
                    <div className="flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      <span>{exam.examDate}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      <span>{exam.duration}</span>
                    </div>
                  </div>
                  <div className="border-t border-slate-100 pt-4 flex items-center justify-between">
                    <div className="text-xs text-slate-500">
                      <span className="font-medium text-slate-900">{exam.questions}</span>
                    </div>
                    {exam.status !== 'completed' && (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-500">₹{exam.fee}</span>
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      </div>
                    )}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>

        {exams.length === 0 && (
          <div className="text-center py-20">
            <BookOpen className="w-16 h-16 text-slate-300 mx-auto mb-4" />
            <h3 className="font-heading font-bold text-slate-600 mb-2">No exams found</h3>
            <p className="text-xs text-slate-500">Check back later or try different filters</p>
          </div>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}