import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Control Room | FlowForge', template: '%s | FlowForge Control Room' },
  description: 'FlowForge platform operations, workspace administration and execution monitoring.',
  robots: { index: false, follow: false },
  icons: { icon: '/icon.png', apple: '/icon.png' },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#173d30' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
