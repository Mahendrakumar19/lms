'use client';

import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Award, CheckCircle2, ShieldCheck, Printer } from 'lucide-react';
import SiteHeader from '@/components/layout/SiteHeader';
import SiteFooter from '@/components/layout/SiteFooter';
import { lmsApi, type Certificate } from '@/services/api';

export default function VerifyCertificatePage() {
  const params = useParams();
  const certId = typeof params?.id === 'string' ? params.id : '';
  const [certificate, setCertificate] = useState<Certificate | null>();
  const [error, setError] = useState('');
  const qr = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let active = true;
    lmsApi.verifyCertificate(certId).then(result => {
      if (active) setCertificate(result);
    }).catch(() => {
      if (active) setError('Certificate verification is temporarily unavailable.');
    });
    return () => { active = false; };
  }, [certId]);

  useEffect(() => {
    if (!certificate || !qr.current) return;
    const url = new URL(`/verify/${certificate.id}`, window.location.origin);
    void QRCode.toCanvas(qr.current, url.toString(), { width: 144 }).catch(() => {});
  }, [certificate]);

  if (error || certificate?.id !== certId) {
    return (
      <div className="min-h-screen flex flex-col bg-slate-50">
        <SiteHeader />
        <main className="flex-1 max-w-3xl w-full mx-auto px-6 py-14">
          <p role="status">{error || (certificate === null ? 'This certificate is unavailable or invalid.' : 'Checking certificate…')}</p>
        </main>
        <SiteFooter />
      </div>
    );
  }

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
            {certificate.learnerName} completed {certificate.courseTitle}.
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
              <span className="font-semibold text-slate-900">{certificate.organizationName}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-500 font-medium">Issued</span>
              <time dateTime={certificate.issuedAt}>{new Date(certificate.issuedAt).toLocaleDateString()}</time>
            </div>
          </div>

          <canvas ref={qr} role="img" aria-label="QR code for this certificate verification page" className="mx-auto mb-5" />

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
