import type { Metadata } from 'next';
import Link from 'next/link';
import { MarketingFooter } from '../../components/MarketingFooter';
import { MarketingNavbar } from '../../components/MarketingNavbar';
import { UseCaseExplorer } from '../../components/UseCaseExplorer';

export const metadata: Metadata = {
  title: 'Use cases',
  description: 'Filterable workflow automation blueprints for webhooks, AI summaries, scheduled operations, and sandboxed transforms.',
};

export default function UseCasesPage() {
  return (
    <main className="marketing-shell">
      <MarketingNavbar />
      <section className="page-hero">
        <p className="marketing-eyebrow"><i /> AUTOMATION BLUEPRINTS</p>
        <h1>Real workflows you can<br /><em>build today.</em></h1>
        <p>
          Filter by category to inspect how FlowForge combines triggers, conditions, AI steps, and sandboxed code into repeatable automations.
        </p>
      </section>

      <section className="page-section">
        <UseCaseExplorer />
      </section>

      <section className="marketing-cta">
        <div>
          <p className="marketing-eyebrow">EXPLORE NODE TYPES</p>
          <h2>Need the technical<br /><em>node reference?</em></h2>
          <p>Review every supported node, webhook header, and runtime invariant.</p>
        </div>
        <Link href="/docs" className="marketing-primary">
          Browse documentation <span>→</span>
        </Link>
      </section>
      <MarketingFooter />
    </main>
  );
}
