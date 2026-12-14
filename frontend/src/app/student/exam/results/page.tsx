'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ChevronLeft, BarChart3, Award, TrendingUp, Calendar, Download, Share, Save } from 'lucide-react';

export default function ExamResultsPage() {
  const params = useParams() as { examId: string };

  // Sample detailed result data
  const examData = {
    id: params.examId || 'result-001',
    examTitle: 'JEE Main Mock Test - 1',
    examDate: '2024-11-15',
    duration: '3 hours',
    questions: 120,
    maxMarks: 300,
    passedMarks: 150,

    personalScore: 186,
    percentile: 92,
    rank: 12,
    avgScore: 150,
    totalCandidates: 2500,

    subjectAnalysis: [
      { subject: 'Physics', score: 62, maxScore: 100, rank: 15, improvement: 'Need more practice on Mechanics' },
      { subject: 'Chemistry', score: 65, maxScore: 100, rank: 8, improvement: 'Good overall' },
      { subject: 'Mathematics', score: 59, maxScore: 100, rank: 28, improvement: 'Practice Calculus and Algebra' },
    ],

    questionAnalysis: {
      correct: 93,
      wrong: 27,
      unattempted: 0,
      accuracy: 77.5,
    },

    timeAnalysis: {
      avgTime: 90,
      subject: 'Time management could be improved'
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <div className="bg-blue-600 text-white text-xs font-semibold py-2.5 px-6 text-center tracking-wide">
        <span className="bg-amber-400 text-slate-900 font-extrabold px-2 py-0.5 rounded mr-2 uppercase tracking-widest text-[10px]">Pan-India LMS</span>
        Exam Results
      </div>

      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200/50 shadow-sm">
        <div className="max-w-7xl mx-auto flex items-center justify-between px-6 h-20">
          <Link href="/student/exams" className="flex items-center gap-2 no-underline text-slate-600 hover:text-blue-600">
            <ChevronLeft className="w-4 h-4" />
            <span>My Exams</span>
          </Link>

          <div className="flex items-center gap-3">
            <button className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-600 text-xs font-medium hover:bg-slate-50">
              <Download className="w-4 h-4 inline mr-1.5" />
              <span>Download PDF</span>
            </button>
            <button className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-600 text-xs font-medium hover:bg-slate-50">
              <Share className="w-4 h-4 inline mr-1.5" />
              <span>Share</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-6 py-12">
        <div className="mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="font-heading text-3xl font-extrabold text-slate-900 mb-2">{examData.examTitle}</h1>
            <p className="text-slate-600 text-sm flex items-center gap-4">
              <Calendar className="w-4 h-4" />
              <span>Conducted on {examData.examDate}</span>
              <span className="flex items-center gap-1">•</span>
              <span>{examData.duration} duration</span>
            </p>
          </div>
        </div>

        {/* Overall Score Card */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 mb-8">
          <div className="text-center mb-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-100 border border-emerald-200 mb-4">
              <Award className="w-4 h-4 text-emerald-600" />
              <span className="text-xs font-bold text-emerald-700">PASsED</span>
            </div>

            <div className="grid md:grid-cols-3 gap-6 text-center">
              <div>
                <div className="text-8xl font-bold text-slate-900 mb-2">
                  {examData.personalScore}
                  <span className="text-2xl text-slate-500">/100</span>
                </div>
                <p className="text-xs text-slate-500">Your Score</p>
              </div>
              <div className="border-l border-r border-slate-200 px-6">
                <div className="text-4xl font-bold text-blue-600 mb-2">{examData.percentile}</div>
                <p className="text-xs text-slate-500">Percentile Rank</p>
              </div>
              <div>
                <div className="text-4xl font-bold text-emerald-600 mb-2">#{examData.rank}</div>
                <p className="text-xs text-slate-500">
                  Out of {examData.totalCandidates} candidates
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 text-center">
            <div className="bg-slate-50 rounded-xl p-4">
              <p className="text-xs text-slate-600 uppercase tracking-wider mb-1">Correct</p>
              <p className="text-xl font-bold text-slate-900">{examData.questionAnalysis.correct}</p>
            </div>
            <div className="bg-slate-50 rounded-xl p-4">
              <p className="text-xs text-slate-600 uppercase tracking-wider mb-1">Wrong</p>
              <p className="text-xl font-bold text-amber-600">{examData.questionAnalysis.wrong}</p>
            </div>
            <div className="bg-slate-50 rounded-xl p-4">
              <p className="text-xs text-slate-600 uppercase tracking-wider mb-1">Accuracy</p>
              <p className="text-xl font-bold text-green-600">{examData.questionAnalysis.accuracy}%</p>
            </div>
          </div>
        </div>

        {/* Subject Analysis */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 mb-8">
          <h3 className="font-heading font-bold text-slate-900 mb-6">Subject Analysis</h3>
          <div className="grid md:grid-cols-3 gap-4">
            {examData.subjectAnalysis.map(subject => (
              <div key={subject.subject} className="bg-slate-50 rounded-xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="font-medium text-slate-900">{subject.subject}</h4>
                  <span className="text-xs text-slate-500">{subject.score}/{subject.maxScore}</span>
                </div>
                <div className="w-full bg-slate-200 rounded-full h-2 mb-3">
                  <div
                    className="h-2 rounded-full bg-blue-600"
                    style={{ width: `${(subject.score / subject.maxScore) * 100}%` }}
                  ></div>
                </div>
                <div className="text-xs text-slate-600">{subject.improvement}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Improvement Recommendations */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 mb-8">
          <h3 className="font-heading font-bold text-slate-900 mb-4 flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-purple-600" />
            <span>Improvement Recommendations</span>
          </h3>
          <div className="space-y-3">
            <div className="p-4 bg-amber-50 rounded-xl border border-amber-100">
              <p className="text-xs text-amber-900"><strong>Mathematics:</strong> Focus on Calculus and Coordinate Geometry problems</p>
            </div>
            <div className="p-4 bg-blue-50 rounded-xl border border-blue-100">
              <p className="text-xs text-blue-900"><strong>General:</strong> Maintain accuracy - aim for minimal wrong answers</p>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex gap-3">
          <Link href="/student/courses" className="flex-1">
            <button className="w-full px-5 py-3 rounded-xl bg-blue-600 text-white font-medium text-sm hover:bg-blue-700">
              Continue Learning
            </button>
          </Link>
          <Link href="/exams" className="flex-1">
            <button className="w-full px-5 py-3 rounded-xl bg-white border border-slate-300 text-slate-700 font-medium text-sm hover:bg-slate-50">
              Take Another Mock
            </button>
          </Link>
        </div>
      </main>
    </div>
  );
}