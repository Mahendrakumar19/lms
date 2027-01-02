import type { Metadata } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import SystemGate from '@/components/SystemGate';
import { ThemeProvider } from '@/components/ThemeProvider';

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
    <html lang="en" className={plusJakartaSans.variable} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('nglms-theme');var m=t==='dark'||t==='light'?t:(window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');var r=document.documentElement;r.setAttribute('data-theme',m);r.style.colorScheme=m;if(m==='dark'){r.classList.add('dark');}else{r.classList.remove('dark');}}catch(e){}})();`,
          }}
        />
      </head>
      <body className="font-sans antialiased selection:bg-blue-600 selection:text-white bg-gradient-to-b from-slate-50 to-white transition-colors duration-200">
        <ThemeProvider>
          <SystemGate>{children}</SystemGate>
        </ThemeProvider>
      </body>
    </html>
  );
}
