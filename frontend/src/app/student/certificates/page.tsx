'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { lmsApi, type Certificate } from '@/services/api';

export default function MyCertificatesPage() {
  const [certificates, setCertificates] = useState<Certificate[]>();
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    lmsApi.getMyCertificates().then(({ data }) => {
      if (active) setCertificates(data);
    }).catch(() => {
      if (active) setError('Could not load your certificates.');
    });
    return () => { active = false; };
  }, []);

  return (
    <main className="mx-auto max-w-4xl px-6 py-8">
      <h1 className="mb-6 text-2xl font-bold">My certificates</h1>
      {error && <p role="alert">{error}</p>}
      {!error && !certificates && <p role="status">Loading certificates…</p>}
      {certificates?.length === 0 && <p>You have no certificates yet.</p>}
      {certificates?.map(certificate => (
        <article key={certificate.id} className="mb-3 rounded-xl border border-slate-200 p-5">
          <h2 className="font-semibold">{certificate.courseTitle}</h2>
          <p className="mb-3 text-sm text-slate-600">{certificate.organizationName}</p>
          <Link className="text-sm font-semibold text-blue-700 underline" href={`/verify/${certificate.id}`}>View certificate</Link>
        </article>
      ))}
    </main>
  );
}
