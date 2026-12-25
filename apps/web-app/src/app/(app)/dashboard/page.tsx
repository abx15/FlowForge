'use client';
import { useEffect, useMemo, useState } from 'react';
import { useWorkspace } from '../../../lib/workspace-context';
import { CountUp, ExecutionActivityChart, Sparkline, SuccessGauge, type DayBucket } from '../../../components/dashboard-widgets';

type Workflow = { id: string; name: string; description?: string | null; status: string; updatedAt: string };
type Execution = {
  id: string; status: string; createdAt: string; startedAt?: string | null; finishedAt?: string | null;
  workflowVersion: { version: number; workflow: { id: string; name: string } };
};
type Member = { id: string; role: string; user: { id: string; name?: string | null; email: string } };
type AiUsage = { usedTokens: number; monthlyTokenLimit: number; remainingTokens: number | null; unlimited: boolean };

const initials = (s: string) => s.trim().split(/\s+/).slice(0, 2).map((x) => x[0]?.toUpperCase() ?? '').join('') || 'FF';
const dateLabel = (s: string) => {
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? 'Recently' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};
const timeLabel = (s: string) => {
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return '';
  const diff = Date.now() - d.getTime();
  if (diff < 60_000) return 'just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};
const fmtTokens = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}K` : String(n));
const EXEC_STATUSES = ['SUCCEEDED', 'FAILED', 'RUNNING', 'QUEUED', 'CANCELLED'] as const;
const execTone = (s: string) =>
  s === 'SUCCEEDED' ? 'green' : s === 'FAILED' ? 'red' : s === 'RUNNING' ? 'blue' : s === 'QUEUED' ? 'amber' : 'gray';

export default function HomePage() {
  const { user, workspaces, workspace, workspaceId, loading: shellLoading, selectWorkspace } = useWorkspace();
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [executions, setExecutions] = useState<Execution[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [aiUsage, setAiUsage] = useState<AiUsage | null>(null);
  const [loading, setLoading] = useState(true);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState('');
  const [execFilter, setExecFilter] = useState<string>('ALL');

  async function json(response: Response) {
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error((data as { message?: string }).message ?? 'Unable to load your workspace.');
    return data;
  }
  async function loadWorkspaceData(id: string) {
    const role = workspaces.find((w) => w.id === id)?.role ?? '';
    const canAdmin = role === 'OWNER' || role === 'ADMIN';
    const [wfRes, exRes, memRes, usageRes] = await Promise.all([
      fetch('/api/proxy/workflows', { headers: { 'x-workspace-id': id }, cache: 'no-store' }),
      fetch('/api/proxy/executions?take=60', { headers: { 'x-workspace-id': id }, cache: 'no-store' }),
      canAdmin
        ? fetch(`/api/proxy/workspaces/${id}/members`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : []))
        : Promise.resolve([]),
      canAdmin
        ? fetch(`/api/proxy/workspaces/${id}/ai-usage`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null))
        : Promise.resolve(null),
    ]);
    const wfData = await json(wfRes);
    setWorkflows(Array.isArray(wfData) ? wfData : []);
    const exData = await json(exRes);
    setExecutions(Array.isArray(exData?.items) ? exData.items : []);
    setMembers(Array.isArray(memRes) ? memRes : []);
    setAiUsage(usageRes);
  }

  async function loadDashboard() {
    setError('');
    if (!workspaceId) {
      setWorkflows([]); setExecutions([]); setMembers([]); setAiUsage(null);
      setError('This account does not have a workspace yet. Contact your workspace administrator.');
      setLoading(false);
      return;
    }
    try {
      await loadWorkspaceData(workspaceId);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load your workspace.');
    } finally {
      setLoading(false); setSwitching(false);
    }
  }
  useEffect(() => {
    if (shellLoading) return;
    setLoading(true);
    void loadDashboard();
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [workspaceId, shellLoading]);

  const selected = workspace;
  const wsRole = selected?.role ?? '';
  const canWrite = wsRole === 'OWNER' || wsRole === 'ADMIN' || wsRole === 'MEMBER';
  const canAdmin = wsRole === 'OWNER' || wsRole === 'ADMIN';
  const isViewer = wsRole === 'VIEWER';
  const platformRole = user?.platformRole ?? 'USER';
  const isPlatformStaff = platformRole !== 'USER';
  const adminUrl = process.env.NEXT_PUBLIC_ADMIN_URL ?? 'http://localhost:3001';

  function switchWorkspace(id: string) {
    if (!id || id === workspaceId) return;
    setSwitching(true);
    selectWorkspace(id);
  }
  async function logout() { await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined); window.location.assign('/login'); }

  // ---- derived stats ----
  const active = workflows.filter((x) => x.status === 'ACTIVE').length;
  const drafts = workflows.filter((x) => x.status === 'DRAFT' || x.status === 'PAUSED').length;
  const recent = [...workflows].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()).slice(0, 5);
  const execCounts = EXEC_STATUSES.reduce<Record<string, number>>((acc, s) => {
    acc[s] = executions.filter((e) => e.status === s).length; return acc;
  }, {});
  const settled = (execCounts.SUCCEEDED ?? 0) + (execCounts.FAILED ?? 0);
  const successRate = settled ? Math.round(((execCounts.SUCCEEDED ?? 0) / settled) * 100) : null;
  const filteredExecs = execFilter === 'ALL' ? executions : executions.filter((e) => e.status === execFilter);
  const recentExecs = filteredExecs.slice(0, 6);
  const roleCounts = members.reduce<Record<string, number>>((acc, m) => { acc[m.role] = (acc[m.role] ?? 0) + 1; return acc; }, {});
  const usagePct = aiUsage && !aiUsage.unlimited && aiUsage.monthlyTokenLimit > 0
    ? Math.min(100, Math.round((aiUsage.usedTokens / aiUsage.monthlyTokenLimit) * 100)) : null;

  // Last 14 days of execution activity for the chart.
  const activityBuckets = useMemo<DayBucket[]>(() => {
    const days: DayBucket[] = [];
    const now = new Date();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      days.push({ label: d.toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' }), total: 0, succeeded: 0, failed: 0, other: 0 });
    }
    const index = new Map(days.map((d, i) => [d.label, i]));
    for (const e of executions) {
      const d = new Date(e.createdAt);
      if (Number.isNaN(d.getTime())) continue;
      const key = d.toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' });
      const b = days[index.get(key) ?? -1];
      if (!b) continue;
      b.total++;
      if (e.status === 'SUCCEEDED') b.succeeded++;
      else if (e.status === 'FAILED' || e.status === 'CANCELLED') b.failed++;
      else b.other++;
    }
    return days;
  }, [executions]);

  const execSpark = useMemo(() => activityBuckets.map((b) => b.total), [activityBuckets]);
  const totalRuns14d = activityBuckets.reduce((a, b) => a + b.total, 0);

  if (loading) return <div className="dashboard-loading"><img className="brand-img" src="/icon.png" alt="FlowForge" /><p>Preparing your workspace…</p></div>;
  const name = user?.name?.trim() || user?.email?.split('@')[0] || 'there';
  const eyebrow = isViewer ? 'READ-ONLY ACCESS' : wsRole === 'OWNER' ? 'OWNER CONSOLE' : wsRole === 'ADMIN' ? 'WORKSPACE ADMIN' : wsRole === 'MEMBER' ? 'TEAM WORKSPACE' : 'YOUR AUTOMATION HQ';
  const roleAccent = { OWNER: 'owner', ADMIN: 'admin', MEMBER: 'member', VIEWER: 'viewer' }[wsRole] ?? 'member';

  const quickActions = isViewer
    ? [
        { href: '/workflows', label: 'Browse workflows', sub: 'Explore published automations', icon: '⌘' },
        { href: '/executions', label: 'Execution history', sub: 'See what ran and when', icon: '↗' },
        { href: '/templates', label: 'Templates', sub: 'Starter blueprints', icon: '▦' },
      ]
    : [
        { href: '/workflows', label: 'Create workflow', sub: 'Design a new automation', icon: '＋' },
        { href: '/executions', label: 'Executions', sub: 'Runs, logs and retries', icon: '↗' },
        { href: '/templates', label: 'Templates', sub: 'Launch from a blueprint', icon: '▦' },
        ...(canAdmin ? [{ href: '/settings/team', label: 'Invite teammate', sub: 'Manage workspace access', icon: '☰' }] : []),
      ];

  return (
    <div className={`dashboard-content dash-role-${roleAccent.toLowerCase()}`}>
        <div className="dashboard-heading"><div><p className="dashboard-eyebrow">{eyebrow}</p><h1>Good {new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 18 ? 'afternoon' : 'evening'}, {name.split(' ')[0]}.</h1><p>{isViewer ? `You're exploring ${selected?.name ?? 'your workspace'} with view-only access.` : `Here's what's happening across ${selected?.name ?? 'your workspace'}.`}</p></div>{canWrite ? <a className="dashboard-primary" href="/workflows"><span>＋</span> Create workflow</a> : <a className="dashboard-primary dashboard-primary-ghost" href="/workflows">Browse workflows <span>→</span></a>}</div>
        {error && <div className="dashboard-error" role="alert"><span>{error}</span><button onClick={() => { setLoading(true); void loadDashboard(); }}>Try again</button></div>}

        {/* Role-aware quick actions */}
        <section className="quick-actions">
          <p className="sidebar-label">QUICK ACTIONS</p>
          <div className="quick-grid">
            {quickActions.map((a) => (
              <a key={a.href + a.label} className="quick-card" href={a.href}>
                <span className="quick-icon">{a.icon}</span>
                <span className="quick-copy"><b>{a.label}</b><small>{a.sub}</small></span>
                <span className="quick-arrow">↗</span>
              </a>
            ))}
          </div>
        </section>

        {/* Metrics */}
        <div className="dashboard-metrics">
          <article className="metric-card"><div className="metric-top"><span className="metric-icon mint">⌘</span><span className="metric-caption">WORKSPACE</span></div><strong><CountUp value={workflows.length} /></strong><p>Total workflows</p><small>Across this workspace</small></article>
          <article className="metric-card"><div className="metric-top"><span className="metric-icon green">↗</span><span className="metric-caption">PUBLISHED</span></div><strong><CountUp value={active} /></strong><p>Active workflows</p><small>Published and enabled</small></article>
          <article className="metric-card"><div className="metric-top"><span className="metric-icon amber">◷</span><span className="metric-caption">IN PROGRESS</span></div><strong><CountUp value={drafts} /></strong><p>Drafts & paused</p><small>Ready for your next step</small></article>
          <article className="metric-card metric-card-health"><div className="metric-top"><span className="metric-icon blue">✓</span><span className="metric-caption">HEALTH</span></div><div className="metric-health-row"><strong>{successRate === null ? '—' : successRate + '%'}</strong><SuccessGauge pct={successRate} size={54} /></div><p>Run success rate</p><small>{executions.length ? `Last ${executions.length} runs` : 'No runs yet'}</small></article>
          <article className="metric-card metric-card-wide"><div className="metric-top"><span className="metric-icon mint">↗</span><span className="metric-caption">ACTIVITY · 14 DAYS</span><Sparkline points={execSpark} color="#18765e" /></div><strong><CountUp value={totalRuns14d} /></strong><p>Workflow runs</p><small>Daily execution volume</small></article>
        </div>

        {/* Execution activity chart */}
        <section className="dash-panel exec-activity-panel">
          <div className="section-heading"><div><h2>Execution activity</h2><p>Runs per day over the last 14 days</p></div><a href="/executions">View all <span>→</span></a></div>
          {executions.length === 0 ? (
            <div className="panel-empty"><span className="empty-icon">↗</span><b>No executions yet</b><p>Run a workflow and your activity chart will come alive here.</p></div>
          ) : (
            <ExecutionActivityChart buckets={activityBuckets} />
          )}
        </section>

        {/* Execution health + recent executions */}
        <div className="dash-grid-2">
          <section className="dash-panel">
            <div className="section-heading"><div><h2>Execution health</h2><p>Status of recent runs</p></div><a href="/executions">View all <span>→</span></a></div>
            {executions.length === 0 ? (
              <div className="panel-empty"><span className="empty-icon">↗</span><b>No executions yet</b><p>Run a workflow and results will appear here.</p></div>
            ) : (
              <div className="exec-health">
                {EXEC_STATUSES.map((s) => {
                  const count = execCounts[s] ?? 0;
                  const pct = executions.length ? Math.round((count / executions.length) * 100) : 0;
                  return (
                    <div key={s} className="exec-health-row">
                      <span className={`exec-dot ${execTone(s)}`} /><b>{s.toLowerCase()}</b>
                      <span className="exec-bar"><i style={{ width: `${pct}%` }} className={execTone(s)} /></span>
                      <span className="exec-count">{count}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="dash-panel">
            <div className="section-heading"><div><h2>Recent executions</h2><p>Latest automation runs</p></div><a href="/executions">History <span>→</span></a></div>
            {executions.length > 0 && (
              <div className="exec-filter-chips" role="tablist" aria-label="Filter executions by status">
                {(['ALL', ...EXEC_STATUSES] as const).map((s) => {
                  const count = s === 'ALL' ? executions.length : execCounts[s] ?? 0;
                  if (s !== 'ALL' && count === 0) return null;
                  return (
                    <button key={s} role="tab" aria-selected={execFilter === s} className={`exec-chip ${execFilter === s ? 'active' : ''} ${s === 'ALL' ? '' : execTone(s)}`}
                      onClick={() => setExecFilter(s)}>
                      {s === 'ALL' ? 'All' : s.toLowerCase()} <b>{count}</b>
                    </button>
                  );
                })}
              </div>
            )}
            {recentExecs.length === 0 ? (
              <div className="panel-empty"><span className="empty-icon">↗</span><b>{execFilter === 'ALL' ? 'Nothing has run yet' : `No ${execFilter.toLowerCase()} runs`}</b><p>{execFilter === 'ALL' ? 'Publish a workflow and trigger it to see live activity.' : 'Try a different status filter.'}</p></div>
            ) : (
              <div className="exec-mini-list">
                {recentExecs.map((e) => (
                  <a key={e.id} className="exec-mini-item" href={`/executions/${e.id}`}>
                    <span className="recent-flow-icon">⌘</span>
                    <span className="recent-flow-copy"><b>{e.workflowVersion.workflow.name}</b><small>v{e.workflowVersion.version} · {timeLabel(e.createdAt)}</small></span>
                    <span className={`exec-pill ${execTone(e.status)}`}>{e.status.toLowerCase()}</span>
                  </a>
                ))}
              </div>
            )}
          </section>
        </div>

        {isViewer && <div className="viewer-banner"><span className="viewer-banner-icon">◉</span><div><b>View-only access</b><p>You can explore workflows and executions, but only workspace admins can make changes. Contact an admin if you need edit access.</p></div></div>}

        {/* Admin-only panels: team snapshot + AI usage */}
        {canAdmin && (
          <div className="dash-grid-2">
            <section className="dash-panel">
              <div className="section-heading"><div><h2>Team snapshot</h2><p>{members.length} member{members.length === 1 ? '' : 's'} in this workspace</p></div><a href="/settings/team">Manage <span>→</span></a></div>
              {members.length === 0 ? <div className="panel-empty"><span className="empty-icon">☰</span><b>No members found</b></div> : (
                <div className="team-snapshot">
                  {(['OWNER', 'ADMIN', 'MEMBER', 'VIEWER'] as const).map((r) => (
                    <div key={r} className="team-role-row">
                      <span className={`role-pill ${r.toLowerCase()}`}>{r.toLowerCase()}</span>
                      <b>{roleCounts[r] ?? 0}</b>
                    </div>
                  ))}
                  <div className="team-avatars">
                    {members.slice(0, 6).map((m) => <span key={m.id} className="team-avatar" title={`${m.user.name ?? m.user.email} · ${m.role.toLowerCase()}`}>{initials(m.user.name ?? m.user.email)}</span>)}
                    {members.length > 6 && <span className="team-avatar more">+{members.length - 6}</span>}
                  </div>
                </div>
              )}
            </section>
            <section className="dash-panel">
              <div className="section-heading"><div><h2>AI usage</h2><p>This month's token consumption</p></div><a href="/settings/usage">Details <span>→</span></a></div>
              {!aiUsage ? <div className="panel-empty"><span className="empty-icon">✳</span><b>Usage unavailable</b></div> : (
                <div className="usage-panel">
                  <div className="usage-nums"><strong>{fmtTokens(aiUsage.usedTokens)}</strong><span>{aiUsage.unlimited ? 'Unlimited plan' : `${fmtTokens(aiUsage.monthlyTokenLimit)} monthly limit`}</span></div>
                  {usagePct !== null && <div className="usage-bar"><i style={{ width: `${usagePct}%` }} className={usagePct > 85 ? 'red' : usagePct > 60 ? 'amber' : 'green'} /></div>}
                  <small>{aiUsage.unlimited ? 'No token cap configured for this workspace.' : `${fmtTokens(aiUsage.remainingTokens ?? 0)} tokens remaining`}</small>
                </div>
              )}
            </section>
          </div>
        )}

        {isPlatformStaff && <a className="platform-card" href={adminUrl}><span className="platform-card-icon">⌘</span><span className="platform-card-copy"><b>FlowForge Control Room</b><small>Platform {platformRole.toLowerCase().replace('_', ' ')} access — manage tenants, users and queues.</small></span><span className="platform-card-arrow">↗</span></a>}

        {canAdmin && <section className="admin-strip"><div className="admin-strip-head"><div><p className="dashboard-eyebrow">ADMINISTRATION</p><h2>Workspace controls</h2></div><span className="admin-strip-role">{wsRole === 'OWNER' ? 'Owner' : 'Admin'} access</span></div><div className="admin-strip-grid">
          <a className="admin-tile" href="/settings/team"><span className="admin-tile-icon">☰</span><b>Team & members</b><small>Roles, invitations and access</small></a>
          <a className="admin-tile" href="/settings/credentials"><span className="admin-tile-icon">◇</span><b>Credentials</b><small>Encrypted API keys & secrets</small></a>
          <a className="admin-tile" href="/settings/usage"><span className="admin-tile-icon">✳</span><b>AI usage</b><small>Token limits and spend</small></a>
          <a className="admin-tile" href="/executions"><span className="admin-tile-icon">↗</span><b>Executions</b><small>Run history and failures</small></a>
        </div></section>}

        <section className="dashboard-feature"><div className="feature-copy"><span className="feature-kicker"><i /> FLOWFORGE STUDIO</span><h2>Turn your ideas<br />into <em>automated work.</em></h2><p>Connect the tools you use, design the steps visually, and let FlowForge take care of the busywork.</p><a href="/workflows" className="feature-link">{isViewer ? 'Explore workflow studio' : 'Open workflow studio'} <span>→</span></a><div className="feature-footnote"><span>✦</span> Built for focused, reliable automation</div></div><div className="feature-visual" aria-label="Illustration of a workflow automation"><div className="visual-orbit orbit-one" /><div className="visual-orbit orbit-two" /><div className="visual-node visual-trigger"><span>◉</span><div><b>When this happens</b><small>Trigger event</small></div><i>01</i></div><div className="visual-line line-one" /><div className="visual-node visual-action"><span>✳</span><div><b>Do the work</b><small>Run an action</small></div><i>02</i></div><div className="visual-line line-two" /><div className="visual-node visual-success"><span>✓</span><div><b>Keep things moving</b><small>Workflow complete</small></div><i>03</i></div><div className="visual-floating float-top">LIVE AUTOMATION <b>●</b></div><div className="visual-floating float-bottom">3 STEPS <b>↗</b></div></div></section>

        <section className="recent-section"><div className="section-heading"><div><h2>Recently updated</h2><p>Your latest workflow activity</p></div><a href="/workflows">View all workflows <span>→</span></a></div>
          {switching ? <div className="recent-empty">Switching workspace…</div> : recent.length ? <div className="recent-list">{recent.map((w) => <a className="recent-item" href={'/workflows/' + w.id} key={w.id}><span className="recent-flow-icon">⌘</span><span className="recent-flow-copy"><b>{w.name}</b><small>{w.description || 'No description added'}</small></span><span className={'workflow-pill ' + w.status.toLowerCase()}>{w.status.toLowerCase()}</span><time>{dateLabel(w.updatedAt)}</time><span className="recent-arrow">↗</span></a>)}</div> : <div className="recent-empty"><span className="empty-icon">⌘</span><b>Your next great workflow starts here.</b><p>Create your first automation and it will show up here when you save it.</p><a href="/workflows">Create your first workflow <span>→</span></a></div>}
        </section>
        <footer className="dashboard-footer"><span>FlowForge · Make work flow.</span><span>{selected?.role ? selected.role.toLowerCase().replace('_', ' ') + ' access' : 'Workspace'} <i /> Secure workspace</span></footer>
    </div>
  );
}
