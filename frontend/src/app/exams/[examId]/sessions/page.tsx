'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Calendar, Clock, ChevronLeft, Users, Shield, AlertCircle } from 'lucide-react';
import SiteHeader from '@/components/layout/SiteHeader';
import SiteFooter from '@/components/layout/SiteFooter';

export default function SessionSchedulePage() {
  const params = useParams() as { examId: string };
  const [selectedSession, setSelectedSession] = useState<string | null>(null);

  // Sample session data
  const sessions = [
    {
      id: 'session-1',
      date: '2025-01-15',
      time: '9:00 AM - 12:00 PM',
      duration: '3 hours',
      proctored: true,
      seatsRemaining: 42,
      totalSeats: 50,
      status: 'available'
    },
    {
      id: 'session-2',
      date: '2025-01-16',
      time: '2:00 PM - 5:00 PM',
      duration: '3 hours',
      proctored: true,
      seatsRemaining: 38,
      totalSeats: 50,
      status: 'available'
    },
    {
      id: 'session-3',
      date: '2025-01-17',
      time: '9:00 AM - 12:00 PM',
      duration: '3 hours',
      proctored: true,
      seatsRemaining: 45,
      totalSeats: 50,
      status: 'available'
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <SiteHeader />

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-10">
        <div className="mb-4">
          <Link href={`/exams/${params.examId}`} className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-blue-600 transition-colors">
            <ChevronLeft className="w-4 h-4" />
            Back to Exam
          </Link>
        </div>
        <div className="mb-8">
          <h1 className="font-heading text-3xl font-extrabold text-slate-900 mb-2">Schedule Your Exam</h1>
          <p className="text-slate-600 text-sm">Choose a session time for your exam</p>
        </div>

        <div className="max-w-3xl mx-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 mb-8">
            <h3 className="font-heading font-bold text-slate-900 mb-4">Exam Conduct Rules</h3>
            <div className="flex items-start gap-3 p-4 bg-amber-50 rounded-xl mb-4">
              <Shield className="w-5 h-5 text-amber-600 mt-0.5" />
              <div>
                <p className="font-medium text-amber-900 text-sm mb-1">AI Proctored Exam</p>
                <p className="text-xs text-amber-700">
                  All sessions include AI-based proctoring with identity verification via Aadhaar/PAN.
                </p>
              </div>
            </div>

            <div className="grid md:grid-cols-3 gap-4 text-xs text-slate-600">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-3 h-3" />
                <span>Webcam & Mic Required</span>
              </div>
              <div className="flex items-center gap-2">
                <Shield className="w-3 h-3" />
                <span>Aadhaar/PAN Required</span>
              </div>
              <div className="flex items-center gap-2">
                <Users className="w-3 h-3" />
                <span>No ID Sharing Allowed</span>
              </div>
            </div>
          </div>

          <div className="space-y-4 mb-8">
            {sessions.map(session => (
              <div
                key={session.id}
                onClick={() => setSelectedSession(session.id)}
                className={`border rounded-xl p-5 cursor-pointer transition ${
                  selectedSession === session.id
                    ? 'border-blue-600 bg-blue-50'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-start gap-4">
                    <div className="mt-1">
                      <input
                        type="radio"
                        name="session"
                        checked={selectedSession === session.id}
                        onChange={() => setSelectedSession(session.id)}
                        className="h-4 w-4 text-blue-600"
                      />
                    </div>
                    <div>
                      <h3 className="font-heading font-bold text-slate-900 mb-2">
                        {new Date(session.date).toLocaleDateString('en-US', {
                          weekday: 'long',
                          month: 'long',
                          day: 'numeric',
                          year: 'numeric'
                        })}
                      </h3>
                      <div className="flex items-center gap-4 text-xs text-slate-500 mb-3">
                        <div className="flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>{session.time}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          <span>{session.duration}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-4 text-xs">
                        <span className="flex items-center gap-1">
                          <Shield className="w-3 h-3 text-green-500" />
                          <span>AI Proctored</span>
                        </span>
                        <span className="flex items-center gap-1">
                          <Users className="w-3 h-3 text-blue-500" />
                          <span>{session.seatsRemaining}/{session.totalSeats} Seats Left</span>
                        </span>
                      </div>
                    </div>
                  </div>
                  <Link
                    href={`/exams/${params.examId}/sessions/${session.id}/conduct`}
                    className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
                  >
                    Select
                  </Link>
                </div>
              </div>
            ))}
          </div>

          {selectedSession && (
            <Link
              href={`/exams/${params.examId}/sessions/${selectedSession}/conduct`}
              className="block w-full max-w-md mx-auto px-6 py-3 rounded-xl bg-blue-600 text-white font-bold text-sm hover:bg-blue-700"
            >
              Proceed to Exam
            </Link>
          )}
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}