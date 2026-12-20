import type { Metadata } from 'next';
import Link from 'next/link';
import { MarketingFooter } from '../../components/MarketingFooter';
import { MarketingNavbar } from '../../components/MarketingNavbar';

export const metadata: Metadata = {
  title: 'Platform',
  description: 'Explore FlowForge’s visual workflow canvas, immutable versions, queue-backed worker, AI nodes, and encrypted vault.',
};

const capabilities = [
  { icon: '⌘', title: 'Visual DAG Canvas', text: 'Drag, connect, and configure typed nodes with explicit TRUE/FALSE condition branches and live graph checks.' },
  { icon: '▤', title: 'Immutable Versions', text: 'Every saved edit creates a new WorkflowVersion snapshot. Running executions never shift mid-flight.' },
  { icon: '↗', title: 'Queue-Backed Worker', text: 'BullMQ consumers process jobs with exponential backoff, timeout budgets, and cooperative cancellation.' },
  { icon: '◇', title: 'AES-256-GCM Vault', text: 'Workspace secrets are encrypted at rest, rotated without read-back, and decrypted only server-side.' },
  { icon: '✳', title: 'AI Nodes & Budgets', text: 'Run OpenAI generation steps with {{key}} interpolation and enforce monthly workspace token budgets.' },
  { icon: '⌁', title: 'Cron & Signed Webhooks', text: 'Trigger workflows on IANA timezones or HMAC-SHA256 signed webhooks with replay and idempotency checks.' },
];

export default function PlatformPage() {
  return (
    <main className="marketing-shell">
      <MarketingNavbar />
      <section className="page-hero">
        <p className="marketing-eyebrow"><i /> PLATFORM OVERVIEW</p>
        <h1>One automation stack,<br /><em>engineered cleanly.</em></h1>
        <p>
          FlowForge separates authoring, execution, scheduling, and secrets into clear services — so workflows stay reliable, inspectable, and safe to operate.
        </p>
      </section>

      <section className="page-section">
        <div className="card-3d-grid">
          {capabilities.map((cap) => (
            <article key={cap.title} className="card-3d">
              <span className="card-icon" aria-hidden="true">{cap.icon}</span>
              <h3>{cap.title}</h3>
              <p>{cap.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="marketing-cta">
        <div>
          <p className="marketing-eyebrow">SEE IT IN ACTION</p>
          <h2>Explore how every<br /><em>execution runs.</em></h2>
          <p>Walk through the interactive lifecycle simulator from draft to observable step history.</p>
        </div>
        <Link href="/how-it-works" className="marketing-primary">
          Open interactive walkthrough <span>→</span>
        </Link>
      </section>
      <MarketingFooter />
    </main>
  );
}
