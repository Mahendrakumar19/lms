import type { Metadata } from 'next';
import './globals.css';
import SystemGate from '@/components/SystemGate';

export const metadata: Metadata = {
  title: 'NG-LMS | India\'s Complete Learning & Exam Platform',
  description: 'Professional learning management and exam conduction platform with AI proctoring for students across India',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="antialiased selection:bg-blue-600 selection:text-white bg-gradient-to-b from-slate-50 to-white">
        <SystemGate>{children}</SystemGate>
      </body>
    </html>
  );
}
