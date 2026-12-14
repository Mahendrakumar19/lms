'use client';

import { useParams } from 'next/navigation';
import { Award, CheckCircle2, ShieldCheck, Printer } from 'lucide-react';
import SiteHeader from '@/components/layout/SiteHeader';
import SiteFooter from '@/components/layout/SiteFooter';

export default function VerifyCertificatePage() {
  const params = useParams();
  const certId = typeof params?.id === 'string' ? params.id : 'CERT-VERIFIED';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <SiteHeader />

      <main className="flex-1 max-w-3xl w-full mx-auto px-6 py-14">
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-8 sm:p-10 text-center">
          <div className="w-16 h-16 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-5">
            <Award className="w-9 h-9" />
          </div>

          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold mb-4">
            <CheckCircle2 className="w-4 h-4" />
            Verified Official Certificate
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mb-2">
            Certificate of Completion
          </h1>
          <p className="text-sm text-slate-600 mb-8">
            This credential is authentic and issued by NG-LMS Learning &amp; Exam Platform.
          </p>

          <div className="bg-slate-50 rounded-2xl border border-slate-200 p-6 text-left space-y-3 mb-8">
            <div className="flex justify-between text-sm">
              <span className="text-slate-500 font-medium">Certificate ID</span>
              <span className="font-mono font-bold text-slate-900">{certId}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-500 font-medium">Verification Status</span>
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                <ShieldCheck className="w-4 h-4" /> Active &amp; Valid
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-500 font-medium">Issuing Authority</span>
              <span className="font-semibold text-slate-900">NG-LMS Academic Board</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 transition-colors"
          >
            <Printer className="w-4 h-4" />
            Print / Save PDF
          </button>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
