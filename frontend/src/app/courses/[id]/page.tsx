'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import Script from 'next/script';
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
  const [checkoutError, setCheckoutError] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [codeBusy, setCodeBusy] = useState(false);
  const [codeMessage, setCodeMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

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
    setCheckoutError('');
    let checkoutOpened = false;
    const openCourse = () => {
      setIsEnrolled(true);
      router.push(`/student/course/${courseId}`);
    };
    try {
      if (course.priceInPaise === 0) {
        await lmsApi.enrollInFreeCourse(course.id);
        openCourse();
        return;
      }
      if (course.priceInPaise === null) throw new Error('Online enrollment is unavailable for this course.');
      if (typeof window.Razorpay !== 'function') throw new Error('Checkout is unavailable. Reload the page to try again.');
      const { data: order } = await lmsApi.createOrder({ courseId: course.id });
      const checkout = new window.Razorpay({
        key: order.key,
        order_id: order.id,
        amount: order.amount,
        currency: order.currency,
        name: course.title,
        modal: { ondismiss: () => setEnrolling(false) },
        handler: async (payment: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
          try {
            await lmsApi.verifyPayment({ ...payment, courseId: course.id });
            openCourse();
          } catch {
            setCheckoutError('Payment confirmation is pending. Refresh the course page to check your enrollment before paying again.');
          } finally {
            setEnrolling(false);
          }
        }
      });
      checkout.open();
      checkoutOpened = true;
    } catch (e: any) {
      setCheckoutError(e.message || 'Could not start enrollment.');
    } finally {
      if (!checkoutOpened) setEnrolling(false);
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
      {course.priceInPaise > 0 && <Script src="https://checkout.razorpay.com/v1/checkout.js" />}
      <SiteHeader />

      {/* Main Details */}
      <main className="max-w-7xl w-full mx-auto px-6 py-10 flex-1 space-y-10">
        {checkoutError && <p role="alert" className="text-sm text-red-700">{checkoutError}</p>}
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

            {!isEnrolled && (
              <div className="pt-4 border-t border-slate-200 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Have a batch access code?</p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Enter code"
                    value={accessCode}
                    onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
                    className="flex-1 min-w-0 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-mono uppercase focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    disabled={codeBusy || !accessCode.trim()}
                    onClick={async () => {
                      if (!isAuthenticated) {
                        router.push('/auth/login');
                        return;
                      }
                      setCodeBusy(true);
                      setCodeMessage(null);
                      try {
                        await lmsApi.enrollWithCode(courseId, accessCode.trim());
                        setIsEnrolled(true);
                        setCodeMessage({ type: 'ok', text: 'Unlocked! Redirecting to classroom…' });
                        router.push(`/student/course/${courseId}`);
                      } catch (err: any) {
                        setCodeMessage({ type: 'err', text: err?.message || 'Invalid access code.' });
                      } finally {
                        setCodeBusy(false);
                      }
                    }}
                    className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {codeBusy ? '…' : 'Unlock'}
                  </button>
                </div>
                {codeMessage && (
                  <p className={`text-[11px] font-medium ${codeMessage.type === 'ok' ? 'text-emerald-700' : 'text-rose-600'}`}>
                    {codeMessage.text}
                  </p>
                )}
              </div>
            )}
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
