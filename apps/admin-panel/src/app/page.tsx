'use client';

import { FormEvent, useEffect, useState } from 'react';
import { ROLE_SLUGS } from '../lib/nav';

type LoginResponse = {
  user?: { id: string; email: string; name?: string | null; platformRole: string };
  message?: string;
};

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [apiStatus, setApiStatus] = useState<'connecting' | 'ready' | 'waking'>('connecting');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/warmup', { cache: 'no-store' })
      .then((response) => { if (active) setApiStatus(response.ok ? 'ready' : 'waking'); })
      .catch(() => { if (active) setApiStatus('waking'); });
    return () => { active = false; };
  }, []);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = (await response.json().catch(() => ({}))) as LoginResponse;
      if (!response.ok) throw new Error(data.message ?? 'Sign in failed.');
      const role = data.user?.platformRole;
      const slug = role ? ROLE_SLUGS[role] : undefined;
      if (!slug) {
        await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
        throw new Error(`Account role "${role ?? 'USER'}" does not have platform dashboard access.`);
      }
      window.location.href = `/dashboard/${slug}`;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign in failed.');
      setBusy(false);
    }
  }

  return (
    <main className="admin-auth-shell">
      <section className="admin-auth-showcase" aria-label="Platform security overview">
        <div className="admin-showcase-grid" aria-hidden="true" />
        <div className="admin-showcase-brand">
          <img className="brand-img" src="/icon.png" alt="" />
          <div>
            <strong>FlowForge</strong>
            <small>ENTERPRISE CONSOLE</small>
          </div>
        </div>

        <div className="admin-showcase-copy">
          <span className="showcase-pill"><i /> ROLE-BASED ACCESS</span>
          <h2>
            Four dashboards.<br />
            One <em>platform.</em>
          </h2>
          <p>
            Dedicated workspaces for Super Admins, Platform Admins, Analysts and Support Agents — each with its own navigation, widgets and permissions verified server-side on every request.
          </p>
        </div>

        <div className="admin-3d-card" aria-hidden="true">
          <div className="admin-3d-head">
            <span>ACCESS HIERARCHY</span>
            <b>DB-VERIFIED</b>
          </div>
          <div className="admin-role-list">
            <span><b>SUPERADMIN</b>Full platform control</span>
            <span><b>PLATFORM_ADMIN</b>Operations & governance</span>
            <span><b>ANALYST</b>Business intelligence</span>
            <span><b>SUPPORT_AGENT</b>Helpdesk workspace</span>
          </div>
        </div>

        <div className="admin-showcase-footer">
          <span>HttpOnly isolated cookies</span>
          <span>·</span>
          <span>Same-origin API proxy</span>
        </div>
      </section>

      <section className="admin-auth-panel">
        <div className="admin-auth-card">
          <div className="admin-mobile-brand">
            <img className="brand-img" src="/icon.png" alt="" />
            <strong>FlowForge Console</strong>
          </div>

          <p className="admin-eyebrow">RESTRICTED ACCESS</p>
          <h1>Sign in to Console</h1>
          <p className="admin-subtitle">
            Your platform role determines which dashboard you land on. Tenant workspace accounts do not have console access.
          </p>
          <p className="admin-auth-note" role="status" aria-live="polite">{apiStatus === 'connecting' ? 'Connecting to FlowForge services…' : apiStatus === 'ready' ? 'Services are ready.' : 'The server is waking up. You can still sign in; this may take a little longer.'}</p>

          <form onSubmit={login} className="admin-login-form">
            <label>
              Operator email
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="demo.superadmin@example.com"
                required
                autoComplete="username"
              />
            </label>

            <label>
              Password
              <div className="admin-password-wrap">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  required
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="admin-pw-toggle"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </label>

            {error && <div className="admin-error" role="alert">{error}</div>}

            <button type="submit" className="admin-submit-btn" disabled={busy}>
              {busy ? (
                <>
                  <span className="admin-spinner" aria-hidden="true" />
                  Verifying credentials…
                </>
              ) : (
                <>Sign in securely <span aria-hidden="true">→</span></>
              )}
            </button>
          </form>

          <div className="admin-auth-note">
            <b>Access note:</b> Each role sees only its own dashboard. API authorization is enforced server-side — hidden navigation is not a security boundary.
          </div>
        </div>
      </section>
    </main>
  );
}
