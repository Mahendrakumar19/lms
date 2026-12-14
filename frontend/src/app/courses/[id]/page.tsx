'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { lmsApi } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import SiteHeader from '@/components/layout/SiteHeader';
import SiteFooter from '@/components/layout/SiteFooter';

export default function CourseDetailPage() {
  const params = useParams();
  const router = useRouter();
  const courseId = params.id as string;

  const [course, setCourse] = useState<any>(null);
  const [sections, setSections] = useState<any[]>([]);
  const [isEnrolled, setIsEnrolled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [enrolling, setEnrolling] = useState(false);

  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  useEffect(() => {
    if (courseId) {
      loadCourseDetails();
    }
  }, [courseId]);

  const loadCourseDetails = async () => {
    try {
      const [detailRes, secRes] = await Promise.all([
        lmsApi.getCourseDetail(courseId),
        lmsApi.getCourseSections(courseId)
      ]);

      if (detailRes.success && detailRes.data) {
        setCourse(detailRes.data);
      }
      if (secRes.success && secRes.data) {
        setSections(secRes.data.sections || []);
        setIsEnrolled(secRes.data.isEnrolled || false);
      }
    } catch (e) {
      console.error('Failed to load course details', e);
    } finally {
      setLoading(false);
    }
  };

  const handleEnrollOrPurchase = async () => {
    if (!isAuthenticated) {
      router.push(`/auth/login?redirect=/courses/${courseId}`);
      return;
    }

    if (isEnrolled) {
      router.push(`/student/course/${courseId}`);
      return;
    }

    setEnrolling(true);
    try {
      // 1. Initiate Razorpay order from backend
      const orderRes = await lmsApi.createOrder({ courseId });
      if (orderRes.success && orderRes.order_id) {
        // Direct simulation / checkout verification
        const verifyRes = await lmsApi.verifyPayment({
          razorpay_order_id: orderRes.order_id,
          razorpay_payment_id: `pay_sim_${Date.now()}`,
          courseId
        });

        if (verifyRes.success) {
          setIsEnrolled(true);
          router.push(`/student/course/${courseId}`);
        }
      }
    } catch (e: any) {
      console.error('Enrollment error', e);
      alert(e.message || 'Payment initiation failed.');
    } finally {
      setEnrolling(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex flex-col">
        <SiteHeader />
        <div className="flex-1 flex items-center justify-center text-slate-500">
          <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-blue-600 mr-3"></div>
          Loading course information...
        </div>
        <SiteFooter />
      </div>
    );
  }

  if (!course) {
    return (
      <div className="min-h-screen bg-white flex flex-col">
        <SiteHeader />
        <div className="flex-1 flex flex-col items-center justify-center text-slate-500 gap-4">
          <p>Course not found.</p>
          <Link href="/courses" className="text-sm font-semibold text-blue-600 hover:underline">&larr; Back to Courses</Link>
        </div>
        <SiteFooter />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white text-black flex flex-col">
      <SiteHeader />

      {/* Main Details */}
      <main className="max-w-7xl w-full mx-auto px-6 py-10 flex-1 space-y-10">
        <div className="flex items-center justify-between">
          <Link href="/courses" className="text-xs font-semibold text-slate-500 hover:text-blue-600 transition-colors">
            &larr; Back to Catalog
          </Link>
          <span className="text-xs font-bold text-blue-600 uppercase tracking-wider">{course.type || 'Course'}</span>
        </div>
        {/* Hero Section */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-4">
            <span className="text-xs font-bold uppercase tracking-wider text-blue-600">Certified Program</span>
            <h1 className="text-3xl sm:text-4xl font-black text-black">{course.title}</h1>
            <p className="text-black/60 text-sm leading-relaxed">{course.description}</p>
            <div className="flex flex-wrap gap-6 pt-4 text-xs text-black/50 border-t border-black/20">
              <div>⏱ <span className="text-black font-semibold">Duration:</span> {course.duration || 'Flexible'}</div>
              <div>📚 <span className="text-black font-semibold">Curriculum:</span> {sections.length} Modules</div>
              <div>🎖 <span className="text-black font-semibold">Certificate:</span> Yes</div>
            </div>
          </div>

          {/* Pricing & CTA Card */}
          <div className="p-6 rounded-3xl bg-white border border-black/20 shadow-xl shadow-slate-200/50 flex flex-col justify-between space-y-6">
            <div>
              <span className="text-xs font-bold text-black/50 uppercase tracking-wider">Access Fee</span>
              <div className="text-3xl font-extrabold text-black mt-1">
                {course.discountedPrice ? (
                  <>
                    ₹{course.discountedPrice}{' '}
                    <span className="text-sm font-normal text-black/50 line-through">₹{course.price || course.fee}</span>
                  </>
                ) : course.price || course.fee ? (
                  `₹${course.price || course.fee}`
                ) : (
                  'Free Enrollment'
                )}
              </div>
              <ul className="text-xs text-black/60 space-y-2 mt-6">
                <li>✓ Full lifetime access to all lecture recordings</li>
                <li>✓ Unlimited attempts on mock assessments</li>
                <li>✓ Direct mentorship chat with faculty</li>
                <li>✓ Comprehensive answer copy evaluation</li>
              </ul>
            </div>

            <button
              onClick={handleEnrollOrPurchase}
              disabled={enrolling}
              className="w-full py-3.5 rounded-xl font-bold text-white bg-blue-600 hover:bg-blue-500 transition-all text-xs shadow-lg shadow-blue-600/20 disabled:opacity-50"
            >
              {enrolling ? 'Processing...' : isEnrolled ? 'Go to Course Classroom' : 'Enroll Now'}
            </button>
          </div>
        </div>

        {/* Syllabus / Curriculum Accordion */}
        <div className="space-y-4 pt-6">
          <h2 className="text-xl font-bold text-black">Curriculum Outline</h2>
          <div className="space-y-3">
            {sections.map((sec, idx) => (
              <div key={idx} className="rounded-2xl border border-black/20 bg-white/50 p-5">
                <div className="flex justify-between items-center mb-2">
                  <h3 className="text-sm font-bold text-black">Section {idx + 1}: {sec.title}</h3>
                  <span className="text-xs text-black/50">{sec.lessons?.length || 0} Lectures</span>
                </div>
                <div className="space-y-1.5 mt-3">
                  {sec.lessons?.map((les: any, lIdx: number) => (
                    <div key={lIdx} className="text-xs text-black/60 flex justify-between py-1 border-t border-black/20/60">
                      <span>{les.title}</span>
                      <span className="text-black/50 font-mono">{les.duration}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
