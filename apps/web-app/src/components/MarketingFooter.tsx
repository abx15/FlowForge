import Link from 'next/link';

export function MarketingFooter() {
  return (
    <footer className="ff-footer">
      <div className="ff-footer-inner">
        <div className="ff-footer-brand">
          <Link className="marketing-brand" href="/">
            <span className="marketing-brand-icon" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                <path d="M6 5h12v3.2H9.6v3.1h6.8v3.2H9.6V19H6V5Z" fill="currentColor" />
              </svg>
            </span>
            <span>FlowForge</span>
          </Link>
          <p>
            Visual workflow automation with immutable versions, queue-backed execution, encrypted credentials, and step-level observability.
          </p>
        </div>

        <div className="ff-footer-cols">
          <div>
            <h4>Product</h4>
            <Link href="/platform">Platform</Link>
            <Link href="/how-it-works">How it works</Link>
            <Link href="/use-cases">Use cases</Link>
            <Link href="/docs">Documentation</Link>
          </div>
          <div>
            <h4>Trust</h4>
            <Link href="/security">Security</Link>
            <Link href="/security#webhooks">Webhook signing</Link>
            <Link href="/security#sandbox">Code sandbox</Link>
          </div>
          <div>
            <h4>Workspace</h4>
            <Link href="/login">Sign in</Link>
            <Link href="/register">Create account</Link>
            <Link href="/dashboard">Open dashboard</Link>
          </div>
        </div>
      </div>

      <div className="ff-footer-bottom">
        <span>© 2026 FlowForge. Built for reliable automation.</span>
        <span className="ff-footer-status"><i /> All core systems documented</span>
      </div>
    </footer>
  );
}
