'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';

type AdminUser = { id: string; email: string; name?: string | null; platformRole: string; emailVerifiedAt?: string | null; createdAt: string; _count?: { memberships: number } };
type Workspace = { id: string; name: string; slug: string; createdAt: string; owner: { email: string; name?: string | null }; _count: { memberships: number; workflows: number } };
type Execution = { id: string; status: string; createdAt: string; workflowVersion: { version: number; workflow: { id: string; name: string; workspaceId: string } } };
type Overview = { users: number; workspaces: number; workflows: number; executionsToday: number; queue: { queued: number; running: number; failed: number }; aiTokensThisMonth: number; generatedAt: string };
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
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadTab = useCallback(async (selected: Tab) => {
    setError('');
    const endpoint = selected === 'overview' ? 'overview'
      : selected === 'workspaces' ? 'workspaces'
      : selected === 'users' ? 'users' : 'executions';
    const response = await fetch('/api/proxy/platform/admin/' + endpoint, { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message ?? 'Could not load platform data.');
    if (selected === 'overview') setOverview(data);
    if (selected === 'workspaces') setWorkspaces(data);
    if (selected === 'users') setUsers(data);
    if (selected === 'executions') setExecutions(data);
  }, []);

  const checkSession = useCallback(async () => {
    const response = await fetch('/api/proxy/auth/me', { cache: 'no-store' });
    if (!response.ok) { setUser(null); return; }
    const current = await response.json();
    if (!allowedRoles.includes(current.platformRole)) {
      setUser(current);
      setError('This account does not have platform administration access.');
      return;
    }
    setUser(current);
    await loadTab(tab);
  }, [loadTab, tab]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try { await checkSession(); }
      catch (e) { if (alive) setError(e instanceof Error ? e.message : 'Unable to load platform console.'); }
      finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, [checkSession]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Sign in failed.');
      if (!allowedRoles.includes(data.user?.platformRole)) {
        await fetch('/api/auth/logout', { method: 'POST' });
        throw new Error('This account does not have platform administration access.');
      }
      setUser(data.user);
      setPassword('');
      await loadTab('overview');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign in failed.');
    } finally { setBusy(false); }
  }

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    setUser(null); setOverview(null); setWorkspaces([]); setUsers([]); setExecutions([]);
  }

  async function changeRole(target: AdminUser, role: string) {
    setError('');
    try {
      const response = await fetch('/api/proxy/platform/admin/users/' + target.id + '/platform-role', {
        method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ role }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not update role.');
      setUsers((current) => current.map((item) => item.id === target.id ? { ...item, platformRole: data.platformRole } : item));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update platform role.');
    }
  }

  async function selectTab(next: Tab) {
    setTab(next);
    if (user && allowedRoles.includes(user.platformRole)) {
      try { await loadTab(next); } catch (e) { setError(e instanceof Error ? e.message : 'Could not load data.'); }
    }
  }

  if (loading) return <main className="admin-loading" role="status" aria-live="polite">Loading FlowForge Control Room…</main>;

  if (!user || !allowedRoles.includes(user.platformRole)) {
    return <main className="admin-login">
      <form onSubmit={login}>
        <div className="brand"><span>F</span> FlowForge <small>CONTROL ROOM</small></div>
        <p>PLATFORM ADMINISTRATION</p><h1>Sign in to Control Room</h1>
        <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" /></label>
        <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" /></label>
        {error && <div className="admin-error">{error}</div>}
        <button disabled={busy}>{busy ? 'Signing in…' : 'Sign in securely'}</button>
      </form>
    </main>;
  }

  return <main className="admin">
    <aside aria-label="Control Room sidebar">
      <div className="brand"><span>F</span> FlowForge <small>CONTROL ROOM</small></div>
      <p>PLATFORM</p>
      {(['overview', 'workspaces', 'users', 'executions'] as Tab[]).map((item) => <button key={item} className={tab === item ? 'active' : ''} onClick={() => selectTab(item)}>{item === 'overview' ? 'Overview' : item.charAt(0).toUpperCase() + item.slice(1)}</button>)}
      <div className="admin-sidebar-bottom"><small>{user.email}</small><b>{user.platformRole}</b><button onClick={logout}>Sign out</button></div>
    </aside>
    <section>
      <header><div><small>PLATFORM ADMINISTRATION</small><h1>{tab === 'overview' ? 'Control room' : tab.charAt(0).toUpperCase() + tab.slice(1)}</h1><p>Live platform operations and tenant administration.</p></div><span className="status" role="status">● AUTHENTICATED</span></header>
      {error && <div className="admin-error">{error}</div>}
      {tab === 'overview' && overview && <>
        <div className="cards">
          <article><small>WORKSPACES</small><strong>{overview.workspaces.toLocaleString()}</strong><span>Connected tenants</span></article>
          <article><small>REGISTERED USERS</small><strong>{overview.users.toLocaleString()}</strong><span>Across all workspaces</span></article>
          <article><small>EXECUTIONS TODAY</small><strong>{overview.executionsToday.toLocaleString()}</strong><span>Workflow activity</span></article>
          <article><small>AI TOKENS THIS MONTH</small><strong>{overview.aiTokensThisMonth.toLocaleString()}</strong><span>Provider token usage</span></article>
        </div>
        <div className="panel"><h2>Execution queue</h2><div className="queue-grid"><article><small>Queued</small><b>{overview.queue.queued}</b></article><article><small>Running</small><b>{overview.queue.running}</b></article><article><small>Failed</small><b>{overview.queue.failed}</b></article></div><p>Last refreshed {new Date(overview.generatedAt).toLocaleString()}</p></div>
      </>}
      {tab === 'workspaces' && <div className="panel"><h2>Workspace directory</h2><div className="table-wrap"><table><thead><tr><th>Workspace</th><th>Owner</th><th>Members</th><th>Workflows</th><th>Created</th></tr></thead><tbody>{workspaces.map((item) => <tr key={item.id}><td><b>{item.name}</b><small>{item.slug}</small></td><td>{item.owner.email}</td><td>{item._count.memberships}</td><td>{item._count.workflows}</td><td>{new Date(item.createdAt).toLocaleDateString()}</td></tr>)}</tbody></table></div></div>}
      {tab === 'users' && <div className="panel"><h2>User directory</h2><div className="table-wrap"><table><thead><tr><th>User</th><th>Platform role</th><th>Workspaces</th><th>Email</th><th>Joined</th></tr></thead><tbody>{users.map((item) => <tr key={item.id}><td><b>{item.name || '—'}</b><small>{item.email}</small></td><td>{user.platformRole === 'SUPERADMIN' ? <select value={item.platformRole} onChange={(e) => changeRole(item, e.target.value)}>{['USER','SUPERADMIN','PLATFORM_ADMIN','ANALYST','SUPPORT_AGENT'].map((role) => <option key={role}>{role}</option>)}</select> : item.platformRole}</td><td>{item._count?.memberships ?? 0}</td><td>{item.emailVerifiedAt ? 'Verified' : 'Pending'}</td><td>{new Date(item.createdAt).toLocaleDateString()}</td></tr>)}</tbody></table></div></div>}
      {tab === 'executions' && <div className="panel"><h2>Recent workflow executions</h2><div className="table-wrap"><table><thead><tr><th>Workflow</th><th>Workspace</th><th>Status</th><th>Version</th><th>Created</th></tr></thead><tbody>{executions.map((item) => <tr key={item.id}><td>{item.workflowVersion.workflow.name}</td><td>{item.workflowVersion.workflow.workspaceId}</td><td><span className={'exec-status ' + item.status.toLowerCase()}>{item.status}</span></td><td>{item.workflowVersion.version}</td><td>{new Date(item.createdAt).toLocaleString()}</td></tr>)}</tbody></table></div></div>}
    </section>
  </main>;
}
