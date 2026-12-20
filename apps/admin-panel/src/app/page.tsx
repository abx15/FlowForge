'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';

type AdminUser = {
  id: string;
  email: string;
  name?: string | null;
  platformRole: string;
  emailVerifiedAt?: string | null;
  createdAt: string;
  _count?: { memberships: number };
};
type Workspace = {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  owner: { email: string; name?: string | null };
  _count: { memberships: number; workflows: number };
};
type Execution = {
  id: string;
  status: string;
  createdAt: string;
  workflowVersion: { version: number; workflow: { id: string; name: string; workspaceId: string } };
};
type Overview = {
  users: number;
  workspaces: number;
  workflows: number;
  executionsToday: number;
  queue: { queued: number; running: number; failed: number };
  aiTokensThisMonth: number;
  generatedAt: string;
};
type Tab = 'overview' | 'workspaces' | 'users' | 'executions';

const allowedRoles = ['SUPERADMIN', 'PLATFORM_ADMIN', 'ANALYST', 'SUPPORT_AGENT'];

export default function AdminPage() {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [executions, setExecutions] = useState<Execution[]>([]);
  const [tab, setTab] = useState<Tab>('overview');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadTab = useCallback(async (selected: Tab) => {
    setError('');
    const endpoint =
      selected === 'overview'
        ? 'overview'
        : selected === 'workspaces'
          ? 'workspaces'
          : selected === 'users'
            ? 'users'
            : 'executions';
    const response = await fetch('/api/proxy/platform/admin/' + endpoint, { cache: 'no-store' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message ?? 'Could not load platform data.');
    if (selected === 'overview') setOverview(data);
    if (selected === 'workspaces') setWorkspaces(data);
    if (selected === 'users') setUsers(data);
    if (selected === 'executions') setExecutions(data);
  }, []);

  // Run initial session check once on mount (prevents duplicate requests on tab switch).
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const response = await fetch('/api/proxy/auth/me', { cache: 'no-store' });
        if (!alive) return;
        if (!response.ok) {
          setUser(null);
          return;
        }
        const current = await response.json();
        if (!alive) return;
        if (!allowedRoles.includes(current.platformRole)) {
          setUser(current);
          setError(`Signed in as ${current.email} (${current.platformRole}). This account does not have Control Room access.`);
          return;
        }
        setUser(current);
        await loadTab('overview');
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : 'Unable to load platform console.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [loadTab]);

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
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message ?? 'Sign in failed.');
      if (!allowedRoles.includes(data.user?.platformRole)) {
        await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
        throw new Error(`Account role "${data.user?.platformRole ?? 'USER'}" does not have Control Room access. A SUPERADMIN must promote it first.`);
      }
      setUser(data.user);
      setPassword('');
      setTab('overview');
      await loadTab('overview');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    setUser(null);
    setOverview(null);
    setWorkspaces([]);
    setUsers([]);
    setExecutions([]);
    setError('');
  }

  async function changeRole(target: AdminUser, role: string) {
    setError('');
    try {
      const response = await fetch('/api/proxy/platform/admin/users/' + target.id + '/platform-role', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ role }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message ?? 'Could not update role.');
      setUsers((current) =>
        current.map((item) => (item.id === target.id ? { ...item, platformRole: data.platformRole } : item)),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update platform role.');
    }
  }

  async function selectTab(next: Tab) {
    setTab(next);
    if (user && allowedRoles.includes(user.platformRole)) {
      try {
        await loadTab(next);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not load data.');
      }
    }
  }

  if (loading) {
    return (
      <main className="admin-loading" role="status" aria-live="polite">
        <img className="brand-img" src="/icon.png" alt="FlowForge" />
        <p>Connecting to FlowForge Control Room…</p>
      </main>
    );
  }

  if (!user || !allowedRoles.includes(user.platformRole)) {
    return (
      <main className="admin-auth-shell">
        <section className="admin-auth-showcase" aria-label="Platform security overview">
          <div className="admin-showcase-grid" aria-hidden="true" />
          <div className="admin-showcase-brand">
            <img className="brand-img" src="/icon.png" alt="" />
            <div>
              <strong>FlowForge</strong>
              <small>CONTROL ROOM</small>
            </div>
          </div>

          <div className="admin-showcase-copy">
            <span className="showcase-pill"><i /> PLATFORM OPERATIONS</span>
            <h2>
              Operate every tenant<br />
              with <em>precision.</em>
            </h2>
            <p>
              Dedicated operations console isolated from tenant workspaces. Access requires an elevated platform role verified directly against PostgreSQL on every request.
            </p>
          </div>

          <div className="admin-3d-card" aria-hidden="true">
            <div className="admin-3d-head">
              <span>ACCESS HIERARCHY</span>
              <b>DB-VERIFIED</b>
            </div>
            <div className="admin-role-list">
              <span><b>SUPERADMIN</b>Full control & role assignment</span>
              <span><b>PLATFORM_ADMIN</b>Tenant & queue operations</span>
              <span><b>ANALYST</b>Read-only metrics & logs</span>
              <span><b>SUPPORT_AGENT</b>Operational inspection</span>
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
              <strong>FlowForge Control Room</strong>
            </div>

            <p className="admin-eyebrow">RESTRICTED ACCESS</p>
            <h1>Sign in to Control Room</h1>
            <p className="admin-subtitle">
              Use your operator credentials to inspect workspaces, users, executions, and queue health.
            </p>

            <form onSubmit={login} className="admin-login-form">
              <label>
                Operator email
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@company.com"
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

              {error && (
                <div className="admin-error" role="alert">
                  {error}
                  {user && !allowedRoles.includes(user.platformRole) && (
                    <button type="button" className="admin-switch-btn" onClick={logout}>
                      Sign out & switch account
                    </button>
                  )}
                </div>
              )}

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
              <b>Bootstrap note:</b> Standard workspace accounts start as <code>USER</code>. First <code>SUPERADMIN</code> promotion is performed directly in PostgreSQL.
            </div>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="admin">
      <aside aria-label="Control Room sidebar">
        <div className="brand"><img className="brand-img" src="/icon.png" alt="" /> FlowForge <small>CONTROL ROOM</small></div>
        <p>PLATFORM</p>
        {(['overview', 'workspaces', 'users', 'executions'] as Tab[]).map((item) => (
          <button key={item} className={tab === item ? 'active' : ''} onClick={() => selectTab(item)}>
            {item === 'overview' ? 'Overview' : item.charAt(0).toUpperCase() + item.slice(1)}
          </button>
        ))}
        <div className="admin-sidebar-bottom">
          <small>{user.email}</small>
          <b>{user.platformRole}</b>
          <button onClick={logout}>Sign out</button>
        </div>
      </aside>

      <section>
        <header>
          <div>
            <small>PLATFORM ADMINISTRATION</small>
            <h1>{tab === 'overview' ? 'Control room' : tab.charAt(0).toUpperCase() + tab.slice(1)}</h1>
            <p>Live platform operations and tenant administration.</p>
          </div>
          <span className="status" role="status">● AUTHENTICATED</span>
        </header>

        {error && <div className="admin-error" role="alert">{error}</div>}

        {tab === 'overview' && overview && (
          <>
            <div className="cards">
              <article><small>WORKSPACES</small><strong>{overview.workspaces.toLocaleString()}</strong><span>Connected tenants</span></article>
              <article><small>REGISTERED USERS</small><strong>{overview.users.toLocaleString()}</strong><span>Across all workspaces</span></article>
              <article><small>EXECUTIONS TODAY</small><strong>{overview.executionsToday.toLocaleString()}</strong><span>Workflow activity</span></article>
              <article><small>AI TOKENS THIS MONTH</small><strong>{overview.aiTokensThisMonth.toLocaleString()}</strong><span>Provider token usage</span></article>
            </div>
            <div className="panel">
              <h2>Execution queue</h2>
              <div className="queue-grid">
                <article><small>Queued</small><b>{overview.queue.queued}</b></article>
                <article><small>Running</small><b>{overview.queue.running}</b></article>
                <article><small>Failed</small><b>{overview.queue.failed}</b></article>
              </div>
              <p>Last refreshed {new Date(overview.generatedAt).toLocaleString()}</p>
            </div>
          </>
        )}

        {tab === 'workspaces' && (
          <div className="panel">
            <h2>Workspace directory</h2>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Workspace</th><th>Owner</th><th>Members</th><th>Workflows</th><th>Created</th></tr></thead>
                <tbody>
                  {workspaces.map((item) => (
                    <tr key={item.id}>
                      <td><b>{item.name}</b><small>{item.slug}</small></td>
                      <td>{item.owner.email}</td>
                      <td>{item._count.memberships}</td>
                      <td>{item._count.workflows}</td>
                      <td>{new Date(item.createdAt).toLocaleDateString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'users' && (
          <div className="panel">
            <h2>User directory</h2>
            <div className="table-wrap">
              <table>
                <thead><tr><th>User</th><th>Platform role</th><th>Workspaces</th><th>Email</th><th>Joined</th></tr></thead>
                <tbody>
                  {users.map((item) => (
                    <tr key={item.id}>
                      <td><b>{item.name || '—'}</b><small>{item.email}</small></td>
                      <td>
                        {user.platformRole === 'SUPERADMIN' ? (
                          <select value={item.platformRole} onChange={(e) => changeRole(item, e.target.value)}>
                            {['USER', 'SUPERADMIN', 'PLATFORM_ADMIN', 'ANALYST', 'SUPPORT_AGENT'].map((role) => (
                              <option key={role}>{role}</option>
                            ))}
                          </select>
                        ) : (
                          item.platformRole
                        )}
                      </td>
                      <td>{item._count?.memberships ?? 0}</td>
                      <td>{item.emailVerifiedAt ? 'Verified' : 'Pending'}</td>
                      <td>{new Date(item.createdAt).toLocaleDateString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'executions' && (
          <div className="panel">
            <h2>Recent workflow executions</h2>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Workflow</th><th>Workspace</th><th>Status</th><th>Version</th><th>Created</th></tr></thead>
                <tbody>
                  {executions.map((item) => (
                    <tr key={item.id}>
                      <td>{item.workflowVersion.workflow.name}</td>
                      <td>{item.workflowVersion.workflow.workspaceId}</td>
                      <td><span className={'exec-status ' + item.status.toLowerCase()}>{item.status}</span></td>
                      <td>{item.workflowVersion.version}</td>
                      <td>{new Date(item.createdAt).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
