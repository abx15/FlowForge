import Link from 'next/link';
import { ExecutionSimulator } from '../components/ExecutionSimulator';
import { MarketingFooter } from '../components/MarketingFooter';
import { MarketingNavbar } from '../components/MarketingNavbar';
import { WorkflowScene3D } from '../components/WorkflowScene3D';

const stats = [
  { value: '7', label: 'Typed DAG Nodes', sub: 'Triggers, logic, AI & sandbox' },
  { value: 'AES-256', label: 'Vault Encryption', sub: 'GCM at rest, zero read-back' },
  { value: 'HMAC-SHA256', label: 'Webhook Signing', sub: 'Raw body + 5m freshness' },
  { value: '15 min', label: 'Access Token TTL', sub: 'Rotating SHA-256 sessions' },
];

const triggers = [
  {
    badge: 'MANUAL',
    title: 'One-click studio run',
    desc: 'Launch any published workflow directly from the editor or API with custom JSON state.',
    snippet: `POST /api/v1/workflows/:id/execute\n{ "input": { "email": "ada@acme.dev" } }`,
  },
  {
    badge: 'CRON',
    title: 'Timezone-aware schedules',
    desc: 'Claim due occurrences transactionally with IANA timezones and duplicate protection.',
    snippet: `0 9 * * 1-5   # Asia/Kolkata\nUnique key: (scheduleId, scheduledFor)`,
  },
  {
    badge: 'WEBHOOK',
    title: 'Signed inbound events',
    desc: 'Verify HMAC-SHA256 over exact raw bytes and deduplicate retries via Idempotency-Key.',
    snippet: `X-FlowForge-Signature: sha256=<hex>\nIdempotency-Key: ord_2026_0192`,
  },
];

const starterTemplates = [
  { tag: 'BEGINNER', title: 'Hello World', nodes: '3 nodes', desc: 'Trigger a manual workflow, write structured state with data.set, and inspect the persisted log output.' },
  { tag: 'LOGIC', title: 'Condition Router', nodes: '4 nodes', desc: 'Evaluate incoming fields with logic.condition and route execution down TRUE or FALSE branches.' },
  { tag: 'AI', title: 'AI Summary', nodes: '4 nodes', desc: 'Interpolate {{key}} prompts using your encrypted OpenAI credential and track token budgets.' },
];

const pillars = [
  {
    href: '/platform',
    icon: '⌘',
    title: 'Visual Workflow Platform',
    text: 'Typed DAG nodes, immutable versions, queue-backed execution, and encrypted credentials in one clean workspace.',
    cta: 'Explore platform',
  },
  {
    href: '/how-it-works',
    icon: '↗',
    title: 'Interactive Lifecycle',
    text: 'Trace how a workflow moves from draft validation through BullMQ queuing, worker execution, and step logs.',
    cta: 'See how it works',
  },
  {
    href: '/use-cases',
    icon: '✳',
    title: 'Automation Blueprints',
    text: 'Filter real-world workflows for lead routing, AI summaries, scheduled ops digests, and sandboxed transforms.',
    cta: 'Browse use cases',
  },
  {
    href: '/security',
    icon: '⛨',
    title: 'Security & Guardrails',
    text: 'Argon2id auth, rotating refresh sessions, AES-256-GCM vault, HMAC webhooks, and isolated code execution.',
    cta: 'View security model',
  },
  {
    href: '/docs',
    icon: '▤',
    title: 'Nodes & API Reference',
    text: 'Inspect every supported node type, API prefix, and runtime guarantee without leaving the site.',
    cta: 'Open docs',
  },
  {
    href: '/register',
    icon: '⚡',
    title: 'Ready-to-Use Studio',
    text: 'Start with built-in templates or design your own DAG with branch routing, schedules, and token limits.',
    cta: 'Create workspace',
  },
];

const faqs = [
  { q: 'What is FlowForge?', a: 'FlowForge is a visual workflow automation platform for designing DAG workflows, publishing immutable versions, running queue-backed executions, and inspecting step-level history.' },
  { q: 'How do workflows start?', a: 'Workflows can start manually, on timezone-aware cron schedules, or from HMAC-SHA256 signed inbound webhooks with idempotency keys.' },
  { q: 'Can I use AI inside a workflow?', a: 'Yes. The ai.generate node calls OpenAI using your encrypted workspace credential, supports {{key}} prompt interpolation, and tracks monthly token budgets.' },
  { q: 'How is custom code isolated?', a: 'User transform code runs inside an isolated QuickJS (WebAssembly) sandbox (@flowforge/sandbox) in the worker process — no Node globals, with payload caps and strict timeouts.' },
];

export default function LandingPage() {
  return (
    <main className="marketing-shell">
      <a className="marketing-skip-link" href="#main-content">Skip to content</a>
      <MarketingNavbar />

      <section className="marketing-hero" id="main-content" aria-labelledby="hero-title">
        <div className="marketing-hero-copy">
          <p className="marketing-eyebrow"><i /> VISUAL WORKFLOW AUTOMATION</p>
          <h1 id="hero-title">
            Turn busywork<br />into <em>workflows.</em>
          </h1>
          <p className="marketing-lead">
            Design DAG workflows visually, connect signed webhooks, schedules, and AI steps, and inspect every execution step inside one fast workspace.
          </p>
          <div className="marketing-hero-actions">
            <Link href="/register" className="marketing-primary">
              Create your workspace <span>→</span>
            </Link>
            <Link href="/how-it-works" className="marketing-secondary">
              Interactive walkthrough →
            </Link>
          </div>
          <div className="marketing-trust">
            <span><b>✓</b> 3D visual canvas</span>
            <span><b>✓</b> Immutable versions</span>
            <span><b>✓</b> Step-level observability</span>
          </div>
        </div>

        <WorkflowScene3D />
      </section>

      <div className="ff-marquee" aria-hidden="true">
        <div className="ff-marquee-track">
          {[0, 1].map((copy) => (
            <div className="ff-marquee-group" key={copy}>
              {[
                ['trigger.webhook', 'INBOUND'],
                ['logic.condition', 'ROUTER'],
                ['ai.generate', 'OPENAI'],
                ['code.transform', 'SANDBOX'],
                ['data.set', 'STATE'],
                ['schedule.cron', 'IANA TZ'],
                ['version.pin', 'IMMUTABLE'],
                ['output.persist', 'OBSERVABILITY'],
              ].map(([name, tag]) => (
                <span className="ff-marquee-item" key={name}>
                  <b>{name}</b>
                  <i>◆</i>
                  {tag}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      <section className="stats-band" aria-label="Platform specifications">
        {stats.map((s) => (
          <article key={s.label} className="stats-band-card">
            <strong>{s.value}</strong>
            <b>{s.label}</b>
            <small>{s.sub}</small>
          </article>
        ))}
      </section>

      <section className="page-section" style={{ paddingTop: 64 }}>
        <div className="marketing-section-heading" style={{ marginBottom: 42 }}>
          <p className="marketing-eyebrow">EXPLORE FLOWFORGE</p>
          <h2>Every capability,<br /><em>its own deep dive.</em></h2>
          <p>
            Navigate across dedicated pages to explore the platform, interactive execution simulator, automation recipes, security layers, and node reference.
          </p>
        </div>

        <div className="card-3d-grid">
          {pillars.map((item) => (
            <Link key={item.title} href={item.href} className="card-3d">
              <span className="card-icon" aria-hidden="true">{item.icon}</span>
              <h3>{item.title}</h3>
              <p>{item.text}</p>
              <span className="card-more">{item.cta} →</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="page-section" style={{ paddingTop: 8 }}>
        <div className="marketing-section-heading" style={{ marginBottom: 34 }}>
          <p className="marketing-eyebrow">THREE WAYS TO TRIGGER</p>
          <h2>Start workflows<br /><em>on your terms.</em></h2>
          <p>Whether triggered by a teammate, a cron expression, or an external webhook, every run pins to an immutable published version.</p>
        </div>

        <div className="trigger-grid">
          {triggers.map((t) => (
            <article key={t.badge} className="trigger-card">
              <span className="trigger-badge">{t.badge}</span>
              <h3>{t.title}</h3>
              <p>{t.desc}</p>
              <pre><code>{t.snippet}</code></pre>
            </article>
          ))}
        </div>
      </section>

      <section className="page-section" style={{ paddingTop: 8 }}>
        <div className="marketing-section-heading" style={{ marginBottom: 34 }}>
          <p className="marketing-eyebrow">HOW IT WORKS</p>
          <h2>See the runtime<br /><em>step by step.</em></h2>
          <p>Switch stages or press Auto-play to see how data flows across the API, PostgreSQL, Redis/BullMQ, and worker.</p>
        </div>
        <ExecutionSimulator />
      </section>

      <section className="page-section" style={{ paddingTop: 8 }}>
        <div className="marketing-section-heading" style={{ marginBottom: 34 }}>
          <p className="marketing-eyebrow">STARTER TEMPLATES</p>
          <h2>Ship your first flow<br /><em>in minutes.</em></h2>
          <p>Start with built-in templates inside your workspace and customize every node on the canvas.</p>
        </div>

        <div className="card-3d-grid">
          {starterTemplates.map((tpl) => (
            <article key={tpl.title} className="card-3d">
              <div className="tpl-meta">
                <span className="recipe-cat" style={{ color: '#156d53', background: '#e7f5ed', margin: 0 }}>{tpl.tag}</span>
                <small>{tpl.nodes}</small>
              </div>
              <h3 style={{ marginTop: 14 }}>{tpl.title}</h3>
              <p>{tpl.desc}</p>
              <Link href="/register" className="card-more">Use template →</Link>
            </article>
          ))}
        </div>
      </section>

      <section className="marketing-faq" id="faq">
        <div className="marketing-section-heading">
          <p className="marketing-eyebrow">GOOD TO KNOW</p>
          <h2>Frequently asked<br /><em>questions.</em></h2>
        </div>
        <div className="faq-list">
          {faqs.map((faq, i) => (
            <details key={faq.q} open={i === 0}>
              <summary>{faq.q}<span>+</span></summary>
              <p>{faq.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="marketing-cta">
        <div>
          <p className="marketing-eyebrow">START WITH ONE WORKFLOW</p>
          <h2>Make room for<br /><em>better work.</em></h2>
          <p>Create a workspace and turn your next repeatable process into an observable workflow.</p>
        </div>
        <Link href="/register" className="marketing-primary">
          Get started with FlowForge <span>→</span>
        </Link>
      </section>

      <MarketingFooter />
    </main>
  );
}
