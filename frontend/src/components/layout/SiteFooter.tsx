'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { adminApi } from '@/services/api';

export default function SiteFooter() {
  const [branding, setBranding] = useState({
    siteName: 'NG-LMS',
    tagline: 'Learn • Certify • Grow',
    supportEmail: 'support@ng-lms.in',
    city: 'New Delhi, India',
  });

  useEffect(() => {
    adminApi.getWebsiteCms()
      .then((res) => {
        if (res?.success && res.data?.branding) {
          setBranding((prev) => ({ ...prev, ...res.data.branding }));
        }
      })
      .catch(() => {});
  }, []);

  return (
    <footer className="bg-slate-950 text-slate-400 border-t border-slate-800">
      <div className="max-w-7xl mx-auto px-6 py-14">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-8 mb-12">
          <div className="col-span-2 md:col-span-2">
            <Link href="/" className="flex items-center gap-2.5 mb-4 no-underline w-fit">
              <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white font-black text-sm">
                NG
              </div>
              <div>
                <span className="font-heading font-extrabold text-white text-lg leading-none block">
                  {branding.siteName}
                </span>
                <span className="text-[10px] font-semibold text-blue-400 uppercase tracking-widest block">
                  {branding.tagline}
                </span>
              </div>
            </Link>
            <p className="text-xs text-slate-400 leading-relaxed max-w-sm">
              India&apos;s unified learning and examination platform built for students, working professionals,
              universities, and businesses. Learn with live classes, earn verified certificates, and run secure
              AI-proctored assessments.
            </p>
          </div>

          <div>
            <h4 className="font-heading font-bold text-white text-xs mb-4 uppercase tracking-wider">Learners</h4>
            <ul className="space-y-2.5 text-xs">
              <li><Link href="/courses" className="hover:text-white transition-colors">Course Catalog</Link></li>
              <li><Link href="/exams" className="hover:text-white transition-colors">Mock Exams</Link></li>
              <li><Link href="/pricing" className="hover:text-white transition-colors">Plans &amp; Pricing</Link></li>
              <li><Link href="/student/dashboard" className="hover:text-white transition-colors">Student Portal</Link></li>
              <li><Link href="/auth/register/individual" className="hover:text-white transition-colors">Individual Sign Up</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="font-heading font-bold text-white text-xs mb-4 uppercase tracking-wider">Organizations</h4>
            <ul className="space-y-2.5 text-xs">
              <li><Link href="/auth/register/university" className="hover:text-white transition-colors">For Universities</Link></li>
              <li><Link href="/auth/register/business" className="hover:text-white transition-colors">For Businesses</Link></li>
              <li><Link href="/pricing?tab=business" className="hover:text-white transition-colors">Enterprise Plans</Link></li>
              <li><Link href="/invigilator" className="hover:text-white transition-colors">Invigilator Portal</Link></li>
              <li><Link href="/admin" className="hover:text-white transition-colors">Admin Console</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="font-heading font-bold text-white text-xs mb-4 uppercase tracking-wider">Company</h4>
            <ul className="space-y-2.5 text-xs">
              <li><Link href="/about" className="hover:text-white transition-colors">About Us</Link></li>
              <li><Link href="/blog" className="hover:text-white transition-colors">Blog &amp; Guides</Link></li>
              <li>
                <a href={`mailto:${branding.supportEmail}`} className="hover:text-white transition-colors">
                  {branding.supportEmail}
                </a>
              </li>
              <li className="text-slate-500">{branding.city}</li>
            </ul>
          </div>
        </div>

        <div className="pt-8 border-t border-slate-800 flex flex-col sm:flex-row justify-between items-center gap-3 text-xs text-slate-500">
          <p>&copy; {new Date().getFullYear()} {branding.siteName}. All rights reserved.</p>
          <p>Built for students, working professionals, universities &amp; enterprises across India</p>
        </div>
      </div>
    </footer>
  );
}
