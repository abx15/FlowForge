import type { Metadata, Viewport } from 'next';
import './globals.css';

const siteUrl = process.env.NEXT_PUBLIC_APP_URL ? new URL(process.env.NEXT_PUBLIC_APP_URL) : undefined;

export const metadata: Metadata = {
  metadataBase: siteUrl,
  title: { default: 'FlowForge — Visual workflow automation', template: '%s | FlowForge' },
  description: 'Design visual workflows, connect triggers and AI-assisted actions, publish reliable automations, and inspect every execution from one workspace.',
  applicationName: 'FlowForge',
  icons: { icon: '/icon.png', apple: '/icon.png' },
  keywords: ['workflow automation', 'visual workflow builder', 'business process automation', 'AI workflows', 'webhook automation', 'workflow orchestration'],
  openGraph: {
    type: 'website',
    siteName: 'FlowForge',
    title: 'FlowForge — Turn busywork into workflows',
    description: 'Design, publish and observe your team’s workflows from one clear workspace.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'FlowForge — Visual workflow automation',
    description: 'Design, publish and observe your team’s workflows from one clear workspace.',
  },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 } },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#f7faf7' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('ff-js')" }} />
        {children}
      </body>
    </html>
  );;
}
