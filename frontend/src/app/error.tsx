'use client';

import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export default function RootErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Root error boundary caught:', error);
  }, [error]);

  return (
    <div className="min-h-screen bg-white text-black flex flex-col items-center justify-center p-6 text-center">
      <div className="p-8 bg-white rounded-2xl border border-black/20 max-w-md shadow-lg">
        <AlertTriangle className="w-12 h-12 text-rose-600 mx-auto mb-4" />
        <h2 className="text-lg font-bold text-black mb-2">Something went wrong</h2>
        <p className="text-sm text-black/60 mb-6">
          An unexpected error occurred. Our team has been notified.
        </p>
        <div className="flex gap-3 justify-center">
          <Button asChild>
            <button onClick={reset}>
              <RefreshCw className="w-4 h-4 mr-2" />
              Try again
            </button>
          </Button>
          <Button asChild variant="outline">
            <a href="/">Go home</a>
          </Button>
        </div>
      </div>
    </div>
  );
}