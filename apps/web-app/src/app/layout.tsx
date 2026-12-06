import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = { title: 'FlowForge — Automate your work', description: 'Design, run, and monitor workflows from one workspace.' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
