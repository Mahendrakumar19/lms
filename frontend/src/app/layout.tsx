import type { Metadata } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import SystemGate from '@/components/SystemGate';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-sans',
  display: 'swap',
});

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
    <html lang="en" className={plusJakartaSans.variable}>
      <body className="font-sans antialiased selection:bg-blue-600 selection:text-white bg-gradient-to-b from-slate-50 to-white">
        <SystemGate>{children}</SystemGate>
      </body>
    </html>
  );
}
