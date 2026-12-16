'use client';

import { motion, useReducedMotion } from 'motion/react';
import { GraduationCap, ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';

export default function AuthPanel({ admin = false, children }: { admin?: boolean; children: ReactNode }) {
  const reduceMotion = useReducedMotion();
  const Icon = admin ? ShieldCheck : GraduationCap;

  return (
    <motion.section initial={reduceMotion ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.32, ease: 'easeOut' }}
      className="mx-auto grid w-full max-w-5xl overflow-hidden rounded-[2rem] border border-slate-200 bg-white shadow-[0_24px_80px_-40px_rgba(30,41,59,0.45)] md:grid-cols-[0.9fr_1fr]">
      <div className="relative isolate hidden min-h-[31rem] flex-col justify-between overflow-hidden bg-[#131835] p-10 text-white md:flex">
        <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_right,#4f46e5,transparent_65%),radial-gradient(ellipse_at_bottom_left,#155e75,transparent_65%)]" />
        <div aria-hidden className="absolute -right-32 -bottom-40 -z-10 size-[32rem] rounded-full border border-white/15 ring-[42px] ring-white/5" />
        <div aria-hidden className="absolute -right-16 -bottom-24 -z-10 size-[24rem] rounded-full border border-white/15" />
        <span className="flex items-center gap-2.5 text-sm font-semibold tracking-wide"><Icon className="size-5 text-indigo-200" /> NG-LMS</span>
        <p className="max-w-xs text-4xl font-semibold leading-tight tracking-tight">{admin ? 'Exam administration' : 'Your courses and exams'}</p>
      </div>
      <div className="flex flex-col justify-center p-6 sm:p-10 lg:p-14">
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950">{admin ? 'Admin sign in' : 'Sign in'}</h1>
        <p className="mb-7 mt-2 text-sm text-slate-600">{admin ? 'Use your authorized administrator account.' : 'Use your NG-LMS account to continue.'}</p>
        {children}
      </div>
    </motion.section>
  );
}
