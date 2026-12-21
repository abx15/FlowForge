import type { Metadata } from 'next';
import Link from 'next/link';
import { ExecutionSimulator } from '../../components/ExecutionSimulator';
import { MarketingFooter } from '../../components/MarketingFooter';
import { MarketingNavbar } from '../../components/MarketingNavbar';

export const metadata: Metadata = {
  title: 'How it works',
  description: 'Interactive walkthrough showing how FlowForge validates, publishes, queues, executes, and records workflows.',
};

export default function HowItWorksPage() {
  return (
    <main className="marketing-shell">
      <MarketingNavbar />
      <section className="page-hero">
        <p className="marketing-eyebrow"><i /> INTERACTIVE WALKTHROUGH</p>
        <h1>How FlowForge runs<br /><em>every workflow.</em></h1>
        <p>
          Click any stage below — or hit Auto-play — to trace how a workflow moves from your visual canvas to PostgreSQL, Redis/BullMQ, the worker, and step-level execution history.
        </p>
      </section>

      <section className="page-section">
        <ExecutionSimulator />

        <div className="architecture-grid" style={{ marginTop: 48 }}>
          <article>
            <span>01 / EXPERIENCE</span>
            <h3>Next.js 16 Frontends</h3>
            <p>Separate user workspace and operator Control Room apps communicating via same-origin proxies and HttpOnly cookies.</p>
          </article>
          <article>
            <span>02 / CONTROL PLANE</span>
            <h3>NestJS 12 + PostgreSQL</h3>
            <p>Validates DTOs, enforces workspace RBAC, stores immutable WorkflowVersion snapshots, and verifies webhook signatures.</p>
          </article>
          <article>
            <span>03 / EXECUTION PLANE</span>
            <h3>Redis + BullMQ + Sandbox</h3>
            <p>Workers execute DAGs asynchronously, log every retry attempt, and isolate user code inside a dedicated VM sandbox context.</p>
          </article>
        </div>
      </section>

      <section className="marketing-cta">
        <div>
          <p className="marketing-eyebrow">READY TO BUILD?</p>
          <h2>Try it with your<br /><em>first workflow.</em></h2>
          <p>Start from a starter template or build a custom DAG from scratch.</p>
        </div>
        <Link href="/register" className="marketing-primary">
          Create your workspace <span>→</span>
        </Link>
      </section>
      <MarketingFooter />
    </main>
  );
}
