import Link from 'next/link';

export function MarketingFooter() {
  return (
    <footer className="ff-footer">
      <div className="ff-footer-inner">
        <div className="ff-footer-brand">
          <Link className="marketing-brand" href="/">
            <img className="brand-logo" src="/logo.png" alt="FlowForge" />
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
            <Link href="/contact">Contact us</Link>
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
