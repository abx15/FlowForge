import type { Metadata } from 'next';
import Link from 'next/link';
import { MarketingFooter } from '../../components/MarketingFooter';
import { MarketingNavbar } from '../../components/MarketingNavbar';

export const metadata: Metadata = {
  title: 'Security',
  description: 'Defense-in-depth architecture: RBAC, AES-256-GCM vault, HMAC-SHA256 webhooks, and isolated code sandboxing.',
};

const layers = [
  { badge: 'LAYER 01', title: 'Edge, CORS & Rate Limits', desc: 'Helmet headers, explicit origin allow-list, and tiered per-IP/per-endpoint throttling across auth, webhooks, and scheduler dispatch.' },
  { badge: 'LAYER 02', title: 'Sessions & Dual RBAC', desc: 'Argon2id passwords, 15m JWTs, SHA-256 hashed rotating refresh sessions in HttpOnly cookies, plus separate workspace and platform roles.' },
  { badge: 'LAYER 03', title: 'AES-256-GCM Credential Vault', desc: 'Provider secrets and webhook signing keys are encrypted at rest with no read-back endpoints and decrypted only inside trusted backend paths.' },
  { badge: 'LAYER 04', title: 'Isolated Code Sandbox', desc: 'User transform code runs inside @flowforge/sandbox — an isolated V8 VM context in the worker — with payload caps and strict timeouts.' },
];

const signingSnippet = `import { createHmac } from 'node:crypto';

const timestamp = String(Math.floor(Date.now() / 1000));
const rawBody = Buffer.from(JSON.stringify({ event: 'order.created' }));
const signature = createHmac('sha256', signingSecret)
  .update(timestamp).update('.').update(rawBody).digest('hex');

// Send unchanged rawBody with:
// X-FlowForge-Timestamp: timestamp
// X-FlowForge-Signature: sha256=\${signature}
// Idempotency-Key: <unique-request-id>`;

export default function SecurityPage() {
  return (
    <main className="marketing-shell">
      <MarketingNavbar />
      <section className="page-hero">
        <p className="marketing-eyebrow"><i /> SECURITY ARCHITECTURE</p>
        <h1>Automation built with<br /><em>real guardrails.</em></h1>
        <p>
          Every layer of FlowForge — from HTTP ingress and session cookies to encrypted credentials and isolated code execution — is designed around explicit security boundaries.
        </p>
      </section>

      <section className="page-section">
        <div className="stack3d-wrap" aria-label="3D layered security architecture">
          {layers.map((layer) => (
            <article key={layer.badge} className="stack3d-layer">
              <div>
                <h3>{layer.title}</h3>
                <p>{layer.desc}</p>
              </div>
              <span>{layer.badge}</span>
            </article>
          ))}
        </div>

        <div id="webhooks" style={{ maxWidth: 820, margin: '0 auto 48px' }}>
          <p className="marketing-eyebrow">WEBHOOK SIGNING CONTRACT</p>
          <h2 style={{ fontSize: 30, margin: '10px 0 12px' }}>HMAC-SHA256 over exact raw bytes</h2>
          <p style={{ color: '#5b6e63', fontSize: 15, lineHeight: 1.7, marginBottom: 18 }}>
            Inbound webhooks require a fresh timestamp (±5 minutes), a valid HMAC signature over <code>timestamp.rawBody</code>, and a unique <code>Idempotency-Key</code>.
          </p>
          <pre className="code-block-dark">
            <code>{signingSnippet}</code>
          </pre>
        </div>

        <div id="sandbox" className="card-3d-grid">
          <article className="card-3d">
            <span className="card-icon" aria-hidden="true">⛨</span>
            <h3>Process Isolation</h3>
            <p>User code never evaluates inside the NestJS API; in the worker it runs only inside a dedicated VM context with no Node globals.</p>
          </article>
          <article className="card-3d">
            <span className="card-icon" aria-hidden="true">◷</span>
            <h3>Strict Timeouts</h3>
            <p>Execution requests enforce a 64KB payload limit and bounded timeouts (50ms–5000ms).</p>
          </article>
          <article className="card-3d">
            <span className="card-icon" aria-hidden="true">🔑</span>
            <h3>No Node Globals</h3>
            <p>The sandbox context exposes no <code>process</code>, <code>require</code>, filesystem, or network access.</p>
          </article>
        </div>
      </section>

      <section className="marketing-cta">
        <div>
          <p className="marketing-eyebrow">START SAFELY</p>
          <h2>Build in an isolated<br /><em>workspace today.</em></h2>
          <p>Every account starts with its own scoped workspace and role-based access control.</p>
        </div>
        <Link href="/register" className="marketing-primary">
          Get started <span>→</span>
        </Link>
      </section>
      <MarketingFooter />
    </main>
  );
}
