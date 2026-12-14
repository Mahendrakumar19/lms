'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { lmsApi } from '@/services/api';
import MentorshipChat from '@/components/lms/MentorshipChat';

export default function CourseViewerPage() {
  const params = useParams();
  const router = useRouter();
  const courseId = params.id as string;

  const [courseData, setCourseData] = useState<any>(null);
  const [activeLesson, setActiveLesson] = useState<any>(null);
  const [quizzes, setQuizzes] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'content' | 'discussion' | 'quizzes' | 'exams'>('content');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (courseId) {
      loadCourseContent();
    }
  }, [courseId]);

  const loadCourseContent = async () => {
    try {
      const [secRes, qRes] = await Promise.all([
        lmsApi.getCourseSections(courseId),
        lmsApi.getCourseQuizzes(courseId)
      ]);

      if (secRes.success && secRes.data) {
        setCourseData(secRes.data);
        // Find first unlocked lesson
        const firstLesson = secRes.data.sections?.[0]?.lessons?.[0];
        if (firstLesson) {
          setActiveLesson(firstLesson);
        }
      }

      if (qRes.success && Array.isArray(qRes.data)) {
        setQuizzes(qRes.data);
      }
    } catch (e) {
      console.error('Failed to load course details', e);
    } finally {
      setLoading(false);
    }
  };

  const handleLessonComplete = async (lessonId: string) => {
    try {
      await lmsApi.saveProgress(courseId, {
        lessonId,
        completed: true
      });
      // Mark as completed locally
      if (courseData) {
        setCourseData({
          ...courseData,
          sections: courseData.sections.map((sec: any) => ({
            ...sec,
            lessons: sec.lessons.map((les: any) =>
              les.id === lessonId ? { ...les, isCompleted: true } : les
            )
          }))
        });
      }
    } catch (e) {
      console.error('Failed to update lesson progress', e);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center text-black">
        <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-blue-600 mr-3"></div>
        Loading course module...
      </div>
    );
  }

  const course = courseData?.course;
  const sections = courseData?.sections || [];

  return (
    <div className="min-h-screen bg-white text-black flex flex-col">
      {/* Header */}
      <header className="border-b border-black/20 bg-white/90 h-16 flex items-center px-6 justify-between shrink-0 shadow-sm">
        <div className="flex items-center gap-4">
          <Link href="/student/dashboard" className="text-xs font-semibold text-black/70 hover:text-black transition-colors">
            &larr; Back to Dashboard
          </Link>
          <span className="text-black/50">/</span>
          <h1 className="text-sm font-bold text-black truncate max-w-md">{course?.title}</h1>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setActiveTab('content')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              activeTab === 'content' ? 'bg-blue-600 text-white' : 'text-black/70 hover:bg-white'
            }`}
          >
            Curriculum
          </button>
          <button
            onClick={() => setActiveTab('exams')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              activeTab === 'exams' ? 'bg-amber-600 text-white' : 'text-black/70 hover:bg-white'
            }`}
          >
            Exams ({quizzes.length})
          </button>
          <button
            onClick={() => setActiveTab('discussion')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              activeTab === 'discussion' ? 'bg-blue-600 text-white' : 'text-black/70 hover:bg-white'
            }`}
          >
            Mentorship Chat
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        {/* Left Video / Content Panel */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {activeTab === 'discussion' ? (
            <MentorshipChat courseId={courseId} courseTitle={course?.title} />
          ) : activeTab === 'exams' ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 mb-4">
                <h3 className="text-sm font-bold text-amber-600 flex items-center gap-2 mb-2">
                  ⚠️ AI Proctored Exams
                </h3>
                <ul className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs text-black/70">
                  <li className="flex items-center gap-2">📷 Camera required - Face must be visible</li>
                  <li className="flex items-center gap-2">🚫 No other person in frame</li>
                  <li className="flex items-center gap-2">📱 No tab switching allowed</li>
                  <li className="flex items-center gap-2">⚠️ 3 violations = Auto submit</li>
                </ul>
              </div>
              <h2 className="text-lg font-bold text-black">Module Exams</h2>
              {quizzes.length === 0 ? (
                <div className="p-8 text-center text-xs text-black/70 bg-white rounded-xl border border-black/20">
                  No exams scheduled for this module yet.
                </div>
              ) : (
                quizzes.map((q, idx) => (
                  <Link
                    key={idx}
                    href={`/student/exams/${courseId}/quiz/${q.id}`}
                    className="block p-5 rounded-xl bg-white border border-black/20 hover:border-amber-300 transition-colors shadow-sm"
                  >
                    <div className="flex justify-between items-center">
                      <div>
                        <h3 className="text-sm font-bold text-black">{q.title}</h3>
                        <p className="text-xs text-black/70 mt-1">{q.description || 'Standard timed evaluation.'}</p>
                        <div className="text-[11px] text-black/70 mt-2 flex gap-4">
                          <span>⏱ {q.duration} mins</span>
                          <span>❓ {q.questionCount || 'N/A'} questions</span>
                          <span>📊 {q.totalMarks} marks</span>
                          <span>✓ Pass: {q.passingMarks || 40}%</span>
                        </div>
                      </div>
                      <span className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold transition-colors shadow-md shadow-amber-600/20">
                        Start Proctored Exam &rarr;
                      </span>
                    </div>
                  </Link>
                ))
              )}
            </div>
          ) : activeTab === 'quizzes' ? (
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-black">Course Mock Assessments</h2>
              {quizzes.length === 0 ? (
                <div className="p-8 text-center text-xs text-black/70 bg-white rounded-xl border border-black/20">
                  No mock assessments assigned to this module yet.
                </div>
              ) : (
                quizzes.map((q, idx) => (
                  <div key={idx} className="p-5 rounded-xl bg-white border border-black/20 flex justify-between items-center shadow-sm">
                    <div>
                      <h3 className="text-sm font-bold text-black">{q.title}</h3>
                      <p className="text-xs text-black/70 mt-1">{q.description || 'Standard timed evaluation.'}</p>
                      <div className="text-[11px] text-black/70 mt-2 flex gap-4">
                        <span>⏱ {q.duration} mins</span>
                        <span>Marks: {q.totalMarks}</span>
                      </div>
                    </div>
                    <Link
                      href={`/student/course/${courseId}/quiz?quizId=${q.id}`}
                      className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors shadow-md shadow-blue-600/20"
                    >
                      Start Assessment &rarr;
                    </Link>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Video Player Box */}
              <div className="aspect-video w-full bg-black rounded-2xl border border-black/20 overflow-hidden shadow-xl flex items-center justify-center relative">
                {activeLesson?.videoUrl ? (
                  <iframe
                    src={activeLesson.videoUrl}
                    className="w-full h-full"
                    allowFullScreen
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  />
                ) : (
                  <div className="text-center p-8">
                    <span className="text-4xl block mb-2">🎬</span>
                    <p className="text-sm font-semibold text-black/70">
                      {activeLesson?.title || 'Select a lecture to stream'}
                    </p>
                    {activeLesson?.isLocked && (
                      <p className="text-xs text-rose-600 mt-1">This lecture is locked. Full course enrollment required.</p>
                    )}
                  </div>
                )}
              </div>

              {/* Lesson Info Card */}
              {activeLesson && (
                <div className="p-6 rounded-2xl bg-white border border-black/20 flex justify-between items-center shadow-sm">
                  <div>
                    <h2 className="text-base font-bold text-black">{activeLesson.title}</h2>
                    <span className="text-xs text-black/70 mt-1 block">Duration: {activeLesson.duration}</span>
                  </div>
                  <button
                    onClick={() => handleLessonComplete(activeLesson.id)}
                    className="px-4 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-600 text-xs font-semibold transition-colors"
                  >
                    ✓ Mark as Completed
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Curriculum Sidebar */}
        <div className="w-full lg:w-96 border-l border-black/20 bg-white p-4 overflow-y-auto shrink-0 space-y-4">
          <h2 className="text-xs font-bold uppercase tracking-wider text-black/50 px-2">Course Sections</h2>
          <div className="space-y-3">
            {sections.map((section: any, sIdx: number) => (
              <div key={sIdx} className="rounded-xl border border-black/20 bg-white overflow-hidden shadow-sm">
                <div className="p-3 bg-white text-xs font-bold text-black/70 border-b border-black/20">
                  {section.title}
                </div>
                <div className="divide-y divide-slate-200">
                  {section.lessons?.map((les: any, lIdx: number) => {
                    const isActive = activeLesson?.id === les.id;
                    return (
                      <button
                        key={lIdx}
                        disabled={les.isLocked}
                        onClick={() => {
                          setActiveLesson(les);
                          setActiveTab('content');
                        }}
                        className={`w-full text-left p-3 text-xs flex items-center justify-between transition-colors ${
                          isActive
                            ? 'bg-blue-50 text-black font-semibold'
                            : les.isLocked
                            ? 'text-black/40 cursor-not-allowed'
                            : 'text-black/70 hover:bg-white hover:text-black'
                        }`}
                      >
                        <div className="flex items-center gap-2 truncate pr-2">
                          <span>{les.isLocked ? '🔒' : les.isCompleted ? '✅' : '▶'}</span>
                          <span className="truncate">{les.title}</span>
                        </div>
                        <span className="text-[10px] text-black/40 shrink-0">{les.duration}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
