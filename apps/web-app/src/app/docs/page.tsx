import type { Metadata } from 'next';
import Link from 'next/link';
import { MarketingFooter } from '../../components/MarketingFooter';
import { MarketingNavbar } from '../../components/MarketingNavbar';

export const metadata: Metadata = {
  title: 'Documentation',
  description: 'Quick reference for FlowForge workflow nodes, API endpoints, and local architecture.',
};

const nodes = [
  { type: 'trigger.manual', title: 'Manual Trigger', desc: 'Starts a workflow run directly from the UI or authenticated API.' },
  { type: 'data.set', title: 'Set Value', desc: 'Writes a structured JSON value into the execution state.' },
  { type: 'data.get', title: 'Get Value', desc: 'Reads a key from execution state and optionally copies it to another key.' },
  { type: 'logic.condition', title: 'Condition Branch', desc: 'Evaluates safe comparisons (exists, equals, not_equals, contains, greater_than, less_than) and routes TRUE/FALSE.' },
  { type: 'output.log', title: 'Log Output', desc: 'Appends a structured entry to the persisted execution output.' },
  { type: 'ai.generate', title: 'AI Generate', desc: 'Calls OpenAI chat completions using a workspace credential with {{key}} interpolation and token metering.' },
  { type: 'code.run', title: 'Sandboxed Code', desc: 'Executes constrained transform code in an isolated V8 sandbox (@flowforge/sandbox) with timeout and payload limits.' },
];

export default function DocsPage() {
  return (
    <main className="marketing-shell">
      <MarketingNavbar />
      <section className="page-hero">
        <p className="marketing-eyebrow"><i /> DEVELOPER REFERENCE</p>
        <h1>Supported nodes &<br /><em>platform reference.</em></h1>
        <p>
          Everything you need to understand FlowForge’s typed DAG nodes, API boundaries, and runtime guarantees.
        </p>
      </section>

      <section className="page-section">
        <div className="node-ref-grid">
          {nodes.map((n) => (
            <article key={n.type} className="node-ref-card">
              <code>{n.type}</code>
              <h3>{n.title}</h3>
              <p>{n.desc}</p>
            </article>
          ))}
        </div>

        <div style={{ marginTop: 48 }}>
          <h2 style={{ fontSize: 28, marginBottom: 14 }}>Core API Prefixes</h2>
          <pre className="code-block-dark">
            <code>{`/api/v1/auth            # Register, login, refresh rotation, sessions, recovery
/api/v1/workspaces      # Multi-tenant workspaces, members, invitations, AI usage
/api/v1/workflows       # CRUD, draft versions, publish, pause, archive
/api/v1/workflows/:id/schedules   # Timezone-aware cron schedules & runs
/api/v1/workflows/:id/webhooks    # Signed inbound endpoints & deliveries
/api/v1/credentials     # Encrypted AES-256-GCM workspace credential vault
/api/v1/platform/admin  # Control Room endpoints (database-verified PlatformRole)`}</code>
          </pre>
        </div>
      </section>

      <section className="marketing-cta">
        <div>
          <p className="marketing-eyebrow">EXPLORE INTERACTIVELY</p>
          <h2>Walk through a live<br /><em>simulated run.</em></h2>
          <p>See how these nodes execute step by step inside the worker runtime.</p>
        </div>
        <Link href="/how-it-works" className="marketing-primary">
          Open simulator <span>→</span>
        </Link>
      </section>
      <MarketingFooter />
    </main>
  );
}
