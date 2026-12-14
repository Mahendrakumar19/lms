'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ChevronLeft, Play, Shield, AlertCircle, Timer, CheckCircle, Clock, Video } from 'lucide-react';

export default function ExamConductPage() {
  const params = useParams() as { examId: string; sessionId: string };
  const [examPhase, setExamPhase] = useState<'identity' | 'preparation' | 'exam' | 'review'>('identity');
  const [hasVerifiedIdentity] = useState(false);

  // Sample exam data
  const exam = {
    id: params.examId || 'jee-main-2025',
    title: 'JEE Main 2025',
    timeRemaining: 180 // 3 hours in minutes
  };

  const sessionId = params.sessionId;

  // Simulate identity verification
  const handleIdentityVerification = () => {
    // In real app, this would integrate with Aadhaar/PAN verification
    setExamPhase('preparation');
  };

  // Start exam button
  const startExam = () => {
    setExamPhase('exam');
  };

  return (
    <div className="min-h-screen bg-slate-900 text-white">
      {/* Header - visible during exam */}
      {examPhase !== 'identity' && (
        <header className="sticky top-0 z-40 bg-slate-900/95 backdrop-blur-sm border-b border-slate-700 shadow-sm px-6 h-16 flex items-center">
          <Link href={`/exams/${exam.id}/sessions`} className="flex items-center gap-2 no-underline text-slate-300 hover:text-white mr-4">
            <ChevronLeft className="w-4 h-4" />
            <span>Back to Sessions</span>
          </Link>
          <div className="ml-auto flex items-center gap-6">
            <span className="text-xs text-slate-400">ID: {sessionId.substring(0, 8).toUpperCase()}</span>
            <div className="flex items-center gap-2 text-xs">
              <Clock className="w-3 h-3" />
              <span>Time: {Math.floor(exam.timeRemaining / 60)}:{String(exam.timeRemaining % 60).padStart(2, '0')}</span>
            </div>
          </div>
        </header>
      )}

      <main className="max-w-4xl mx-auto px-6 py-12">
        {/* Identity Verification Phase */}
        {examPhase === 'identity' && (
          <div className="text-center py-20">
            <div className="bg-white rounded-2xl border border-slate-200 p-8 max-w-md mx-auto">
              <div className="mb-6">
                <div className="w-16 h-16 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center mx-auto mb-4">
                  <Shield className="w-8 h-8" />
                </div>
                <h2 className="font-heading font-bold text-slate-900 mb-2">Identity Verification</h2>
                <p className="text-slate-600 text-sm">Verify your identity before the exam</p>
              </div>

              <div className="bg-amber-50 rounded-xl p-4 mb-6">
                <div className="flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-amber-600 mt-0.5" />
                  <div>
                    <p className="font-medium text-amber-900 text-sm mb-1">Required Documents</p>
                    <p className="text-xs text-amber-700">
                      Please have your Aadhaar card or PAN card ready for verification.
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-3 mb-6">
                <button
                  onClick={handleIdentityVerification}
                  className="w-full px-4 py-3 rounded-xl bg-blue-600 text-white font-medium text-sm hover:bg-blue-700"
                >
                  Verify Identity Now
                </button>
                <button className="w-full px-4 py-2 rounded-xl border border-slate-300 text-slate-600 text-xs font-medium hover:bg-slate-50">
                  Use Aadhaar eKYC
                </button>
              </div>

              <p className="text-xs text-slate-500">
                By verifying your identity, you agree to the exam conduct rules and proctoring terms.
              </p>
            </div>
          </div>
        )}

        {/* Preparation Phase */}
        {examPhase === 'preparation' && (
          <div className="text-center py-20">
            <div className="bg-white rounded-2xl border border-slate-200 p-8 max-w-md mx-auto">
              <div className="mb-6">
                <div className="w-16 h-16 rounded-full bg-green-100 text-green-600 flex items-center justify-center mx-auto mb-4">
                  <CheckCircle className="w-8 h-8" />
                </div>
                <h2 className="font-heading font-bold text-slate-900 mb-2">Ready to Start</h2>
                <p className="text-slate-600 text-sm">Your examination will begin shortly</p>
              </div>

              <div className="bg-slate-50 rounded-xl p-4 mb-6">
                <div className="text-xs text-slate-600 mb-3">Exam Configuration</div>
                <div className="grid grid-cols-3 gap-4 text-center">
                  <div>
                    <p className="text-lg font-bold text-slate-900">120</p>
                    <p className="text-xs text-slate-500">Questions</p>
                  </div>
                  <div>
                    <p className="text-lg font-bold text-slate-900">300</p>
                    <p className="text-xs text-slate-500">Marks</p>
                  </div>
                  <div>
                    <p className="text-lg font-bold text-slate-900">3hr</p>
                    <p className="text-xs text-slate-500">Duration</p>
                  </div>
                </div>
              </div>

              <button
                onClick={startExam}
                className="w-full px-6 py-3 rounded-xl bg-blue-600 text-white font-bold text-sm hover:bg-blue-700"
              >
                Start Exam Now
              </button>

              <div className="mt-4">
                <p className="text-xs text-slate-500">
                  Camera and microphone will be activated for proctoring
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Exam Phase */}
        {examPhase === 'exam' && (
          <div>
            <div className="bg-slate-800 rounded-2xl border border-slate-700 overflow-hidden mb-6">
              {/* Proctoring View */}
              <div className="relative bg-slate-900 rounded-2xl overflow-hidden mb-6">
                <div className="flex items-center justify-between px-6 py-4 bg-slate-800 border-b border-slate-700">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-blue-500 flex items-center justify-center text-white font-bold">A</div>
                    <span className="font-medium">John Doe (Verified)</span>
                  </div>
                  <div className="text-xs text-slate-400 bg-slate-700 px-3 py-1 rounded">
                    Proctoring Active
                  </div>
                </div>

                <div className="relative pt-[56.25%] bg-slate-700">
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="text-center">
                      <div className="w-24 h-24 rounded-full border-2 border-dashed border-slate-600 flex items-center justify-center mb-4">
                        <Video className="w-8 h-8 text-slate-500" />
                      </div>
                      <p className="text-xs text-slate-500">Camera View</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Exam Interface */}
              <div className="p-6">
                <div className="flex items-center justify-between mb-6">
                  <div>
                    <h3 className="font-heading font-bold text-white mb-1">{exam.title}</h3>
                    <p className="text-xs text-slate-400">Question 1 of 120</p>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-slate-400">
                    <div className="flex items-center gap-1">
                      <Shield className="w-3 h-3" />
                      <span>Proctored</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Timer className="w-3 h-3" />
                      <span>180:00 remaining</span>
                    </div>
                  </div>
                </div>

                <div className="bg-slate-50 rounded-xl p-6 mb-6">
                  <div className="text-xs text-slate-600 mb-3 font-medium">Question 1</div>
                  <div className="text-sm text-slate-900 mb-4">The velocity of a particle moving in a straight line is given by v = 3t^2 - 2t + 5. The acceleration at t = 2 seconds is:</div>
                  <div className="space-y-3">
                    <label className="flex items-center gap-3 p-3 bg-white rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
                      <input type="radio" name="q1" className="h-4 w-4 text-blue-600" />
                      <span className="text-sm text-slate-800">A. 10 m/s²</span>
                    </label>
                    <label className="flex items-center gap-3 p-3 bg-white rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
                      <input type="radio" name="q1" className="h-4 w-4 text-blue-600" />
                      <span className="text-sm text-slate-800">B. 12 m/s²</span>
                    </label>
                    <label className="flex items-center gap-3 p-3 bg-white rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
                      <input type="radio" name="q1" className="h-4 w-4 text-blue-600" />
                      <span className="text-sm text-slate-800">C. 8 m/s²</span>
                    </label>
                    <label className="flex items-center gap-3 p-3 bg-white rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
                      <input type="radio" name="q1" className="h-4 w-4 text-blue-600" />
                      <span className="text-sm text-slate-800">D. 14 m/s²</span>
                    </label>
                  </div>
                </div>

                <div className="flex gap-3">
                  <button className="px-4 py-2 rounded-xl border border-slate-300 text-slate-600 text-sm font-medium hover:bg-slate-50">
                    Mark for Review
                  </button>
                  <button className="px-4 py-2 rounded-xl border border-slate-300 text-slate-600 text-sm font-medium hover:bg-slate-50">
                    Save & Next
                  </button>
                  <button className="px-4 py-2 rounded-xl border border-slate-300 text-slate-600 text-sm font-medium hover:bg-slate-50">
                    Flag Question
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}