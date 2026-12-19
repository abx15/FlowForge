import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = { title: 'FlowForge — Visual workflow automation', description: 'Build dependable workflows, connect your tools, and see every execution in one workspace.' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
