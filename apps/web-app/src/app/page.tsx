'use client';

import { useEffect, useMemo, useState } from 'react';

type Workspace = { id: string; name: string; role: string };
type User = { id: string; email: string; name?: string | null; platformRole?: string };
type Workflow = { id: string; name: string; description?: string | null; status: string; updatedAt: string };

const navigation = [
  { href: '/', label: 'Overview', icon: '◫' },
  { href: '/workflows', label: 'Workflows', icon: '⌘' },
  { href: '/templates', label: 'Templates', icon: '▦' },
  { href: '/executions', label: 'Executions', icon: '↗' },
  { href: '/settings/credentials', label: 'Credentials', icon: '◇' },
  { href: '/settings/usage', label: 'AI usage', icon: '✳' },
];

function initials(value: string) {
  return value.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || 'FF';
}

function dateLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Recently updated' : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function HomePage() {
  const [user, setUser] = useState<User | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspaceId, setWorkspaceId] = useState('');
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [loading, setLoading] = useState(true);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState('');

  async function readJson(response: Response) {
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message ?? 'Something went wrong while loading your workspace.');
    return data;
  }

  async function loadWorkflows(id: string) {
    const response = await fetch('/api/proxy/workflows', {
      headers: { 'x-workspace-id': id },
      cache: 'no-store',
    });
    const data = await readJson(response);
    setWorkflows(Array.isArray(data) ? data : []);
  }

  async function loadDashboard(preferredWorkspaceId?: string) {
    setError('');
    try {
      const meResponse = await fetch('/api/proxy/auth/me', { cache: 'no-store' });
      if (meResponse.status === 401) {
        window.location.replace('/login');
        return;
      }
      const currentUser = await readJson(meResponse);
      setUser(currentUser);

      const workspaceResponse = await fetch('/api/proxy/workspaces', { cache: 'no-store' });
      if (workspaceResponse.status === 401) {
        window.location.replace('/login');
        return;
      }
      const available: Workspace[] = await readJson(workspaceResponse);
      setWorkspaces(available);
      const selected = available.find((item) => item.id === preferredWorkspaceId)
        ?? available.find((item) => item.id === workspaceId)
        ?? available[0];

      if (!selected) {
        setWorkspaceId('');
        setWorkflows([]);
        setError('This account does not have a workspace yet. Contact your workspace administrator.');
        return;
      }

      setWorkspaceId(selected.id);
      await loadWorkflows(selected.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load your workspace.');
    } finally {
      setLoading(false);
      setSwitching(false);
    }
  }

  useEffect(() => {
    void loadDashboard();
    // Load the authenticated session once on entry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedWorkspace = workspaces.find((item) => item.id === workspaceId);
  const activeCount = useMemo(() => workflows.filter((item) => item.status === 'ACTIVE').length, [workflows]);
  const draftCount = useMemo(() => workflows.filter((item) => item.status === 'DRAFT' || item.status === 'PAUSED').length, [workflows]);
  const recentWorkflows = useMemo(() => [...workflows].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()).slice(0, 5), [workflows]);

  async function changeWorkspace(nextId: string) {
    if (!nextId || nextId === workspaceId) return;
    setSwitching(true);
    setWorkspaceId(nextId);
    try {
      await loadWorkflows(nextId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not switch workspace.');
    } finally {
      setSwitching(false);
    }
  }

  async function signOut() {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    window.location.assign('/login');
  }

  if (loading) {
    return <main className="dashboard-loading"><span className="loading-mark">F</span><p>Preparing your workspace…</p></main>;
  }

  const displayName = user?.name?.trim() || user?.email?.split('@')[0] || 'there';

  return (
    <main className="app-shell">
      <aside className="app-sidebar">
        <a className="app-brand" href="/"><span className="app-brand-mark">F</span><span>FlowForge<small>WORKSPACE</small></span></a>
        <div className="workspace-switcher">
          <span className="workspace-switcher-icon">{initials(selectedWorkspace?.name ?? 'My workspace')}</span>
          <label><small>WORKSPACE</small><select aria-label="Select workspace" value={workspaceId} onChange={(event) => void changeWorkspace(event.target.value)}>{workspaces.map((workspace) => <option value={workspace.id} key={workspace.id}>{workspace.name}</option>)}</select></label>
          <span className="switcher-chevron">⌄</span>
        </div>
        <p className="sidebar-label">WORKSPACE</p>
        <nav className="app-nav">{navigation.map((item) => <a key={item.href} href={item.href} className={item.href === '/' ? 'active' : ''}><span className="nav-icon">{item.icon}</span>{item.label}</a>)}</nav>
        <div className="sidebar-bottom">
          <div className="sidebar-help"><span>✦</span><div><b>Need a hand?</b><small>Explore guides and tips</small></div><span className="help-arrow">↗</span></div>
          <div className="profile-row"><span className="profile-avatar">{initials(user?.name ?? user?.email ?? 'FF')}</span><div className="profile-copy"><b>{user?.name || 'Your account'}</b><small>{user?.email}</small></div><button className="signout-button" onClick={signOut} aria-label="Sign out" title="Sign out">↪</button></div>
        </div>
      </aside>

      <section className="dashboard-main">
        <header className="dashboard-topbar">
          <div className="breadcrumb">Workspace <span>/</span> <b>Overview</b></div>
          <div className="topbar-right"><span className="system-status"><i /> All systems operational</span><a className="topbar-avatar" href="/settings/credentials">{initials(user?.name ?? user?.email ?? 'FF')}</a></div>
        </header>

        <div className="dashboard-content">
          <div className="dashboard-heading">
            <div><p className="dashboard-eyebrow">YOUR AUTOMATION HQ</p><h1>Good {new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 18 ? 'afternoon' : 'evening'}, {displayName.split(' ')[0]}.</h1><p>Here’s what’s happening across {selectedWorkspace?.name ?? 'your workspace'}.</p></div>
            <a className="dashboard-primary" href="/workflows"><span>＋</span> Create workflow</a>
          </div>

          {error && <div className="dashboard-error" role="alert"><span>{error}</span><button onClick={() => { setLoading(true); void loadDashboard(workspaceId); }}>Try again</button></div>}

          <div className="dashboard-metrics">
            <article className="metric-card"><div className="metric-top"><span className="metric-icon mint">⌘</span><span className="metric-caption">WORKSPACE</span></div><strong>{workflows.length}</strong><p>Total workflows</p><small>Across this workspace</small></article>
            <article className="metric-card"><div className="metric-top"><span className="metric-icon green">↗</span><span className="metric-caption">RUNNING</span></div><strong>{activeCount}</strong><p>Active workflows</p><small>Published and enabled</small></article>
            <article className="metric-card"><div className="metric-top"><span className="metric-icon amber">◷</span><span className="metric-caption">IN PROGRESS</span></div><strong>{draftCount}</strong><p>Drafts & paused</p><small>Ready for your next step</small></article>
          </div>

          <section className="dashboard-feature">
            <div className="feature-copy"><span className="feature-kicker"><i /> FLOWFORGE STUDIO</span><h2>Turn your ideas<br />into <em>automated work.</em></h2><p>Connect the tools you use, design the steps visually, and let FlowForge take care of the busywork.</p><a href="/workflows" className="feature-link">Open workflow studio <span>→</span></a><div className="feature-footnote"><span>✦</span> Built for focused, reliable automation</div></div>
            <div className="feature-visual" aria-label="Illustration of a workflow automation">
              <div className="visual-orbit orbit-one" /><div className="visual-orbit orbit-two" />
              <div className="visual-node visual-trigger"><span>◉</span><div><b>When this happens</b><small>Trigger event</small></div><i>01</i></div>
              <div className="visual-line line-one" />
              <div className="visual-node visual-action"><span>✳</span><div><b>Do the work</b><small>Run an action</small></div><i>02</i></div>
              <div className="visual-line line-two" />
              <div className="visual-node visual-success"><span>✓</span><div><b>Keep things moving</b><small>Workflow complete</small></div><i>03</i></div>
              <div className="visual-floating float-top">LIVE AUTOMATION <b>●</b></div><div className="visual-floating float-bottom">3 STEPS <b>↗</b></div>
            </div>
          </section>

          <section className="recent-section">
            <div className="section-heading"><div><h2>Recently updated</h2><p>Your latest workflow activity</p></div><a href="/workflows">View all workflows <span>→</span></a></div>
            {switching ? <div className="recent-empty">Switching workspace…</div> : recentWorkflows.length ? <div className="recent-list">{recentWorkflows.map((workflow) => <a className="recent-item" href={'/workflows/' + workflow.id} key={workflow.id}><span className="recent-flow-icon">⌘</span><span className="recent-flow-copy"><b>{workflow.name}</b><small>{workflow.description || 'No description added'}</small></span><span className={'workflow-pill ' + workflow.status.toLowerCase()}>{workflow.status.toLowerCase()}</span><time>{dateLabel(workflow.updatedAt)}</time><span className="recent-arrow">↗</span></a>)}</div> : <div className="recent-empty"><span className="empty-icon">⌘</span><b>Your next great workflow starts here.</b><p>Create your first automation and it will show up here when you save it.</p><a href="/workflows">Create your first workflow <span>→</span></a></div>}
          </section>
          <footer className="dashboard-footer"><span>FlowForge · Make work flow.</span><span>{selectedWorkspace?.role ? selectedWorkspace.role.toLowerCase().replace('_', ' ') + ' access' : 'Workspace'} <i /> Secure workspace</span></footer>
        </div>
      </section>
    </main>
  );
}
