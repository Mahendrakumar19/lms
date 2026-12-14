'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function InvigilatorIndex() {
  const router = useRouter();

  useEffect(() => {
    router.push('/invigilator/dashboard');
  }, [router]);

  return (
    <div className="min-h-screen bg-white flex items-center justify-center">
      <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-green-600"></div>
    </div>
  );
}