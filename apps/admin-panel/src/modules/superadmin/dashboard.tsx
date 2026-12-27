'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, qs, type Page } from '../../lib/api';
import { Badge, Card, DataTable, EmptyState, ErrorState, Field, fmtDate, fmtMs, fmtNum, Pager, Select, Skeleton, Stat, statusTone, Toolbar } from '../../components/ui';
import { DonutChart } from '../../components/charts';
import { RoleHero } from '../../components/hero';
import { useResource } from '../../components/shell';
import { NewTicketForm, TicketDetailPanel, TicketTable, type Ticket } from '../../components/tickets';

type Overview = {
  users: { total: number; active: number; unverified: number; suspended: number };
  organizations: { total: number; newLast7Days: number };
  workflows: { total: number; byStatus: Record<string, number> };
  executions: { total: number; today: number; byStatus: Record<string, number>; queue: { queued: number; running: number; failed: number } };
  aiTokensThisMonth: number;
  tickets: { total: number; byStatus: Record<string, number> };
  system: { uptimeSeconds: number; database: string; worker: { queued: number; running: number; failed: number }; generatedAt: string };
  recent: {
    executions: { id: string; status: string; createdAt: string; workflowVersion: { workflow: { name: string; workspace: { name: string } } } }[];
    users: { id: string; email: string; name?: string | null; platformRole: string; createdAt: string }[];
    workspaces: { id: string; name: string; slug: string; createdAt: string; owner: { email: string } }[];
    audit: { id: string; action: string; entityType: string; createdAt: string; actor: { email: string } | null }[];
  };
};

type AdminUser = { id: string; email: string; name?: string | null; platformRole: string; emailVerifiedAt?: string | null; suspendedAt?: string | null; createdAt: string; status?: string; _count?: { memberships: number } };
type Workspace = { id: string; name: string; slug: string; createdAt: string; owner: { email: string; name?: string | null }; _count: { memberships: number; workflows: number }; executionsLast7Days?: number };
type Workflow = { id: string; name: string; status: string; updatedAt: string; workspace: { name: string }; _count: { versions: number; executions: number } };
type Execution = { id: string; status: string; createdAt: string; startedAt?: string | null; finishedAt?: string | null; workflowVersion: { version: number; workflow: { name: string; workspace: { name: string } } }; _count?: { steps: number } };
type Audit = { id: string; action: string; entityType: string; entityId: string; createdAt: string; actor: { email: string; name?: string | null } | null };
type Health = { status: string; uptimeSeconds: number; checks: { api: string; database: { status: string; latencyMs: number }; queue: { queued: number; running: number; failed: number; redis?: string; worker?: string; counts?: { waiting: number; active: number; failed: number; delayed: number } | null; workerHeartbeatAt?: string | null }; schedules: { failedLast24h: number } }; timestamp: string };

const TABS = ['overview', 'users', 'roles', 'organizations', 'workflows', 'executions', 'dead-letters', 'analytics', 'system', 'tickets', 'contact-inquiries', 'audit', 'settings'] as const;

export default function SuperAdminDashboard() {
  const params = useSearchParams();
  const tab = TABS.includes(params.get('tab') as (typeof TABS)[number]) ? (params.get('tab') as string) : 'overview';
  return (
    <>
      {tab === 'overview' && <OverviewTab />}
      {tab === 'users' && <UsersTab />}
      {tab === 'roles' && <RolesTab />}
      {tab === 'organizations' && <OrgsTab />}
      {tab === 'workflows' && <WorkflowsTab />}
      {tab === 'executions' && <ExecutionsTab />}
      {tab === 'dead-letters' && <DeadLettersTab />}
      {tab === 'analytics' && <AnalyticsTab />}
      {tab === 'system' && <SystemTab />}
      {tab === 'tickets' && <TicketsTab />}\n      {tab === 'contact-inquiries' && <ContactInquiriesTab />}
      {tab === 'audit' && <AuditTab />}
      {tab === 'settings' && <SettingsTab />}
    </>
  );
}

function usePaged<T>(path: string, deps: unknown[] = []) {
  const [data, setData] = useState<Page<T> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async (p = 1) => {
    setLoading(true); setError('');
    try {
      const sep = path.includes('?') ? '&' : '?';
      setData(await api<Page<T>>(`${path}${sep}page=${p}`));
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed to load.'); }
    finally { setLoading(false); }
  }, [path]);
  useEffect(() => { void load(); }, [load, ...deps]);
  return { data, loading, error, reload: load };
}

function OverviewTab() {
  const { data, loading, error, reload } = useResource<Overview>('platform/admin/overview', 30000);
  if (loading) return <Skeleton rows={8} />;
  if (error || !data) return <ErrorState message={error} onRetry={reload} />;
  const uptime = `${Math.floor(data.system.uptimeSeconds / 3600)}h ${Math.floor((data.system.uptimeSeconds % 3600) / 60)}m`;
  return (
    <>
      <RoleHero
        tone="superadmin"
        kicker="SUPERADMIN · MISSION CONTROL"
        title="Platform command center"
        subtitle={`Live view of ${fmtNum(data.users.total)} users, ${fmtNum(data.organizations.total)} organizations and the execution fleet. Auto-refreshes every 30s.`}
        stats={[
          { label: 'Users', value: fmtNum(data.users.total) },
          { label: 'Executions today', value: fmtNum(data.executions.today), tone: data.executions.today ? 'good' : undefined },
          { label: 'Queue depth', value: `${data.executions.queue.queued}q / ${data.executions.queue.running}r`, tone: data.executions.queue.failed > 10 ? 'bad' : undefined },
          { label: 'Uptime', value: uptime, tone: data.system.database === 'ok' ? 'good' : 'bad' },
        ]}
      />
      <div className="ff-stats">
        <Stat label="Total users" value={fmtNum(data.users.total)} hint={`${data.users.active} active · ${data.users.unverified} pending · ${data.users.suspended} suspended`} />
        <Stat label="Organizations" value={fmtNum(data.organizations.total)} hint={`${data.organizations.newLast7Days} new this week`} />
        <Stat label="Workflows" value={fmtNum(data.workflows.total)} hint={`${data.executions.total} total executions`} />
        <Stat label="Executions today" value={fmtNum(data.executions.today)} hint={`${data.executions.byStatus.FAILED ?? 0} failed`} tone="amber" />
        <Stat label="Queue" value={`${data.executions.queue.queued}q / ${data.executions.queue.running}r`} hint={`${data.executions.queue.failed} failed`} />
        <Stat label="AI tokens (month)" value={fmtNum(data.aiTokensThisMonth)} />
        <Stat label="Uptime" value={uptime} hint={`DB: ${data.system.database}`} tone={data.system.database === 'ok' ? 'green' : 'red'} />
        <Stat label="Support tickets" value={fmtNum(data.tickets.total)} hint={`${data.tickets.byStatus.OPEN ?? 0} open · ${data.tickets.byStatus.ESCALATED ?? 0} escalated`} />
      </div>

      <div className="ff-grid-2">
        <Card title="Execution queue">
          <div className="ff-queue">
            <article><small>QUEUED</small><b>{data.executions.queue.queued}</b></article>
            <article><small>RUNNING</small><b>{data.executions.queue.running}</b></article>
            <article><small>FAILED</small><b>{data.executions.queue.failed}</b></article>
          </div>
          <DonutChart data={Object.entries(data.executions.byStatus).map(([k, v]) => ({ label: k, value: v }))} size={170} />
        </Card>
        <Card title="Recent platform activity">
          {data.recent.audit.length === 0 && <EmptyState title="No activity yet" />}
          {data.recent.audit.map((a) => (
            <div className="ff-activity" key={a.id}>
              <Badge tone="blue">{a.action.replace(/_/g, ' ')}</Badge>
              <span>{a.actor?.email ?? 'system'} · {a.entityType}</span>
              <time>{fmtDate(a.createdAt)}</time>
            </div>
          ))}
        </Card>
      </div>

      <Card title="Latest executions">
        <DataTable head={['Workflow', 'Workspace', 'Status', 'Created']} empty={data.recent.executions.length === 0}>
          {data.recent.executions.map((e) => (
            <tr key={e.id}>
              <td><b>{e.workflowVersion.workflow.name}</b></td>
              <td>{e.workflowVersion.workflow.workspace.name}</td>
              <td><Badge tone={statusTone(e.status)}>{e.status}</Badge></td>
              <td>{fmtDate(e.createdAt)}</td>
            </tr>
          ))}
        </DataTable>
      </Card>
    </>
  );
}

function UsersTab() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [role, setRole] = useState('');
  const [page, setPage] = useState(1);
  const path = `platform/admin/users${qs({ search, status, role, pageSize: 15 })}`;
  const { data, loading, error, reload } = usePaged<AdminUser>(path, [search, status, role]);
  const [busyId, setBusyId] = useState('');

  async function changeRole(u: AdminUser, newRole: string) {
    if (!confirm(`Change ${u.email} role to ${newRole}?`)) return;
    setBusyId(u.id);
    try {
      await api(`platform/admin/users/${u.id}/platform-role`, { method: 'PATCH', body: JSON.stringify({ role: newRole }) });
      await reload();
    } catch (e) { alert(e instanceof Error ? e.message : 'Failed.'); }
    finally { setBusyId(''); }
  }

  async function toggleSuspend(u: AdminUser) {
    const suspend = !u.suspendedAt;
    if (!confirm(`${suspend ? 'Suspend' : 'Reinstate'} ${u.email}?${suspend ? ' They will be signed out immediately.' : ''}`)) return;
    setBusyId(u.id);
    try {
      await api(`platform/admin/users/${u.id}/suspension`, { method: 'PATCH', body: JSON.stringify({ suspend }) });
      await reload();
    } catch (e) { alert(e instanceof Error ? e.message : 'Failed.'); }
    finally { setBusyId(''); }
  }

  async function grantPlan(u: AdminUser) {
    const tier = prompt('Plan tier: PRO or PREMIUM', 'PRO')?.trim().toUpperCase();
    if (!tier) return;
    if (!['PRO', 'PREMIUM'].includes(tier)) { alert('Choose PRO or PREMIUM.'); return; }
    const reason = prompt('Reason for this manual grant (required):')?.trim();
    if (!reason) return;
    const expiryInput = prompt('Expiry date/time in ISO format, or leave blank for permanent access:', '');
    if (expiryInput === null) return;
    const expiresAt = expiryInput.trim();
    if (expiresAt && !Number.isFinite(Date.parse(expiresAt))) { alert('Enter a valid ISO date/time or leave it blank.'); return; }
    if (!confirm(`Grant ${tier} to ${u.email} ${expiresAt ? `until ${expiresAt}` : 'permanently'}?`)) return;
    setBusyId(u.id);
    try {
      await api(`platform/admin/users/${u.id}/plan-grants`, {
        method: 'POST',
        body: JSON.stringify({ tier, reason, ...(expiresAt ? { expiresAt: new Date(expiresAt).toISOString() } : {}) }),
      });
      alert(`${tier} access granted to ${u.email}.`);
    } catch (e) { alert(e instanceof Error ? e.message : 'Plan grant failed.'); }
    finally { setBusyId(''); }
  }

  return (
    <Card title="User management" action={<Pager data={data} onPage={(p) => { setPage(p); void reload(p); }} />}>
      <Toolbar>
        <input placeholder="Search email or name…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <Select value={status} onChange={(v) => { setStatus(v); setPage(1); }}>
          <option value="">All statuses</option><option value="active">Active</option><option value="unverified">Pending verification</option><option value="suspended">Suspended</option>
        </Select>
        <Select value={role} onChange={(v) => { setRole(v); setPage(1); }}>
          <option value="">All roles</option>
          {['USER', 'SUPERADMIN', 'PLATFORM_ADMIN', 'ANALYST', 'SUPPORT_AGENT'].map((r) => <option key={r}>{r}</option>)}
        </Select>
      </Toolbar>
      {loading ? <Skeleton rows={8} /> : error ? <ErrorState message={error} onRetry={() => reload()} /> : (
        <DataTable head={['User', 'Role', 'Status', 'Workspaces', 'Joined', 'Actions']} empty={!data?.items.length}>
          {data?.items.map((u) => (
            <tr key={u.id}>
              <td><b>{u.name || '—'}</b><small>{u.email}</small></td>
              <td>
                <select value={u.platformRole} disabled={busyId === u.id} onChange={(e) => changeRole(u, e.target.value)}>
                  {['USER', 'SUPERADMIN', 'PLATFORM_ADMIN', 'ANALYST', 'SUPPORT_AGENT'].map((r) => <option key={r}>{r}</option>)}
                </select>
              </td>
              <td><Badge tone={statusTone(u.status ?? (u.suspendedAt ? 'SUSPENDED' : u.emailVerifiedAt ? 'ACTIVE' : 'PENDING'))}>{u.status ?? (u.suspendedAt ? 'SUSPENDED' : u.emailVerifiedAt ? 'ACTIVE' : 'PENDING')}</Badge></td>
              <td>{u._count?.memberships ?? 0}</td>
              <td>{fmtDate(u.createdAt)}</td>
              <td>
                <button className="ff-link" disabled={busyId === u.id} onClick={() => grantPlan(u)}>Grant Pro/Premium</button>
                <button className="ff-link" disabled={busyId === u.id} onClick={() => toggleSuspend(u)}>
                  {u.suspendedAt ? 'Reinstate' : 'Suspend'}
                </button>
              </td>
            </tr>
          ))}
        </DataTable>
      )}
    </Card>
  );
}

const ROLE_MATRIX: { role: string; permissions: string[]; restrictions: string[] }[] = [
  { role: 'SUPERADMIN', permissions: ['Full CRUD on all platform resources', 'Assign/revoke all roles', 'Manage configurations, integrations, feature flags', 'Access all analytics, audit logs and support tickets'], restrictions: ['Actions are audit-logged', 'Last SUPERADMIN cannot be demoted or suspended'] },
  { role: 'PLATFORM_ADMIN', permissions: ['Manage users and organizations within authority', 'Approve/reject registrations', 'Suspend standard USER accounts', 'Workflow oversight and operational reports', 'Manage announcements'], restrictions: ['Cannot modify SUPERADMIN accounts or permissions', 'Cannot access critical security configuration', 'Cannot access financial data'] },
  { role: 'ANALYST', permissions: ['Read analytical data and BI dashboards', 'Create and export authorized reports', 'Analyze workflow performance and anomalies'], restrictions: ['No user or role management', 'No platform configuration', 'No workflow execution modification'] },
  { role: 'SUPPORT_AGENT', permissions: ['View and manage authorized tickets', 'Reply, add internal notes, escalate', 'Access knowledge base and customer history'], restrictions: ['No user/role management', 'No platform configuration', 'No financial data access'] },
];

function RolesTab() {
  return (
    <Card title="Role & permission matrix">
      <p className="ff-hint">Backend enforcement: every API route requires both a platform role and an explicit permission resolved server-side from the database.</p>
      <div className="ff-role-matrix">
        {ROLE_MATRIX.map((r) => (
          <article key={r.role} className="ff-card ff-role-card">
            <h3>{r.role.replace(/_/g, ' ')}</h3>
            <ul>{r.permissions.map((p) => <li key={p}>✓ {p}</li>)}</ul>
            <h4>Restrictions</h4>
            <ul className="muted">{r.restrictions.map((p) => <li key={p}>— {p}</li>)}</ul>
          </article>
        ))}
      </div>
    </Card>
  );
}

function OrgsTab() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const path = `platform/admin/organizations${qs({ search, pageSize: 15 })}`;
  const { data, loading, error, reload } = usePaged<Workspace>(path, [search]);
  return (
    <Card title="Organization management" action={<Pager data={data} onPage={(p) => { setPage(p); void reload(p); }} />}>
      <Toolbar><input placeholder="Search organizations…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></Toolbar>
      {loading ? <Skeleton rows={8} /> : error ? <ErrorState message={error} onRetry={() => reload()} /> : (
        <DataTable head={['Organization', 'Owner', 'Members', 'Workflows', 'Execs (7d)', 'Created']} empty={!data?.items.length}>
          {data?.items.map((w) => (
            <tr key={w.id}>
              <td><b>{w.name}</b><small>{w.slug}</small></td>
              <td>{w.owner.email}</td>
              <td>{w._count.memberships}</td>
              <td>{w._count.workflows}</td>
              <td>{w.executionsLast7Days ?? 0}</td>
              <td>{fmtDate(w.createdAt)}</td>
            </tr>
          ))}
        </DataTable>
      )}
    </Card>
  );
}

function WorkflowsTab() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const path = `platform/admin/workflows${qs({ search, status, pageSize: 15 })}`;
  const { data, loading, error, reload } = usePaged<Workflow>(path, [search, status]);
  return (
    <Card title="Workflow management" action={<Pager data={data} onPage={(p) => { setPage(p); void reload(p); }} />}>
      <Toolbar>
        <input placeholder="Search workflows…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <Select value={status} onChange={(v) => { setStatus(v); setPage(1); }}>
          <option value="">All statuses</option>
          {['DRAFT', 'ACTIVE', 'PAUSED', 'ARCHIVED'].map((s) => <option key={s}>{s}</option>)}
        </Select>
      </Toolbar>
      {loading ? <Skeleton rows={8} /> : error ? <ErrorState message={error} onRetry={() => reload()} /> : (
        <DataTable head={['Workflow', 'Workspace', 'Status', 'Versions', 'Execs (7d)', 'Updated']} empty={!data?.items.length}>
          {data?.items.map((w) => (
            <tr key={w.id}>
              <td><b>{w.name}</b></td>
              <td>{w.workspace.name}</td>
              <td><Badge tone={statusTone(w.status)}>{w.status}</Badge></td>
              <td>{w._count.versions}</td>
              <td>{w._count.executions}</td>
              <td>{fmtDate(w.updatedAt)}</td>
            </tr>
          ))}
        </DataTable>
      )}
    </Card>
  );
}

function ExecutionsTab() {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [traceId, setTraceId] = useState('');
  const path = `platform/admin/executions${qs({ status, pageSize: 15 })}`;
  const { data, loading, error, reload } = usePaged<Execution>(path, [status]);
  if (traceId) return <ExecutionTracePanel executionId={traceId} onClose={() => setTraceId('')} />;
  return (
    <Card title="Execution monitoring" action={<Pager data={data} onPage={(p) => { setPage(p); void reload(p); }} />}>
      <Toolbar>
        <Select value={status} onChange={(v) => { setStatus(v); setPage(1); }}>
          <option value="">All statuses</option>
          {['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELLED'].map((s) => <option key={s}>{s}</option>)}
        </Select>
      </Toolbar>
      {loading ? <Skeleton rows={8} /> : error ? <ErrorState message={error} onRetry={() => reload()} /> : (
        <DataTable head={['Workflow', 'Workspace', 'Status', 'Duration', 'Steps', 'Created', 'Trace']} empty={!data?.items.length}>
          {data?.items.map((e) => (
            <tr key={e.id}>
              <td><b>{e.workflowVersion.workflow.name}</b><small>v{e.workflowVersion.version}</small></td>
              <td>{e.workflowVersion.workflow.workspace.name}</td>
              <td><Badge tone={statusTone(e.status)}>{e.status}</Badge></td>
              <td>{fmtMs(e.startedAt && e.finishedAt ? new Date(e.finishedAt).getTime() - new Date(e.startedAt).getTime() : null)}</td>
              <td>{e._count?.steps ?? '—'}</td>
              <td>{fmtDate(e.createdAt)}</td>
              <td><button className="ff-link" onClick={() => setTraceId(e.id)}>View trace</button></td>
            </tr>
          ))}
        </DataTable>
      )}
    </Card>
  );
}

type ExecutionTrace = {
  id: string; status: string; createdAt: string; startedAt?: string | null; finishedAt?: string | null;
  error?: unknown;
  workflowVersion: { version: number; workflow: { name: string; workspace: { name: string } } };
  steps: { id: string; nodeId: string; nodeType: string; stepOrder: number; attempt: number; status: string; startedAt?: string | null; finishedAt?: string | null; input?: unknown; output?: unknown; error?: unknown }[];
};

function traceValue(value: unknown) {
  if (value == null) return '—';
  try { return JSON.stringify(value, null, 2); } catch { return String(value); }
}

function ExecutionTracePanel({ executionId, onClose }: { executionId: string; onClose: () => void }) {
  const { data, loading, error, reload } = useResource<ExecutionTrace>(`platform/admin/executions/${executionId}/trace`, 5000);
  if (loading && !data) return <Card title="Execution trace"><Skeleton rows={8} /><button className="ff-link" onClick={onClose}>Back to executions</button></Card>;
  if (error && !data) return <Card title="Execution trace"><ErrorState message={error} onRetry={reload} /><button className="ff-link" onClick={onClose}>Back to executions</button></Card>;
  if (!data) return null;
  return (
    <>
      <Card title="Execution trace" action={<button className="ff-link" onClick={onClose}>← Back to executions</button>}>
        <div className="ff-activity">
          <b>{data.workflowVersion.workflow.name} · v{data.workflowVersion.version}</b>
          <span>{data.workflowVersion.workflow.workspace.name}</span>
          <Badge tone={statusTone(data.status)}>{data.status}</Badge>
          <span>{data.steps.length} step records</span>
        </div>
        <p className="ff-hint">Trace refreshes every 5 seconds while open. Credential-like fields are redacted by the API before data is returned.</p>
        {data.error != null && <pre className="ff-trace-json">{traceValue(data.error)}</pre>}
      </Card>
      <div className="ff-trace-list">
        {data.steps.map((step) => (
          <Card key={step.id} title={`#${step.stepOrder + 1} · ${step.nodeType}`} action={<Badge tone={statusTone(step.status)}>{step.status}</Badge>}>
            <div className="ff-activity"><span>Node: {step.nodeId}</span><span>Attempt: {step.attempt}</span><span>Started: {fmtDate(step.startedAt)}</span><span>Duration: {fmtMs(step.startedAt && step.finishedAt ? new Date(step.finishedAt).getTime() - new Date(step.startedAt).getTime() : null)}</span></div>
            {step.error != null && <><b>Error</b><pre className="ff-trace-json">{traceValue(step.error)}</pre></>}
            {step.output != null && <><b>Output</b><pre className="ff-trace-json">{traceValue(step.output)}</pre></>}
          </Card>
        ))}
        {!data.steps.length && <EmptyState title="No step records yet" hint="Step details will appear as the worker processes the execution." />}
      </div>
    </>
  );
}

function AnalyticsTab() {
  const { data, loading, error, reload } = useResource<{ executionsByStatus: Record<string, number> }>('platform/admin/analytics/overview');
  if (loading) return <Skeleton rows={6} />;
  if (error || !data) return <ErrorState message={error} onRetry={reload} />;
  return (
    <Card title="Platform analytics">
      <p className="ff-hint">For the full business-intelligence experience (filters, trends, exports), use the dedicated Analyst console.</p>
      <DonutChart data={Object.entries(data.executionsByStatus).map(([k, v]) => ({ label: k, value: v }))} />
    </Card>
  );
}

function SystemTab() {
  const { data, loading, error, reload } = useResource<Health>('platform/admin/system/health');
  if (loading) return <Skeleton rows={6} />;
  if (error || !data) return <ErrorState message={error} onRetry={reload} />;
  return (
    <div className="ff-grid-2">
      <Card title="System health">
        <div className="ff-health">
          <div className="ff-activity"><Badge tone={data.status === 'ok' ? 'green' : 'red'}>{data.status.toUpperCase()}</Badge><span>API service</span></div>
          <div className="ff-activity"><Badge tone={data.checks.database.status === 'ok' ? 'green' : 'red'}>{data.checks.database.status.toUpperCase()}</Badge><span>PostgreSQL · {data.checks.database.latencyMs}ms</span></div>
          <div className="ff-activity"><Badge tone="blue">{data.checks.queue.queued} QUEUED</Badge><span>Execution queue</span></div>
          <div className="ff-activity"><Badge tone="amber">{data.checks.queue.running} RUNNING</Badge><span>Active executions</span></div>
          <div className="ff-activity"><Badge tone={data.checks.queue.failed ? 'red' : 'green'}>{data.checks.queue.failed} FAILED</Badge><span>Failed executions</span></div>
          <div className="ff-activity"><Badge tone={data.checks.queue.redis === 'ok' ? 'green' : 'red'}>{(data.checks.queue.redis ?? 'unknown').toUpperCase()}</Badge><span>Redis connection</span></div>
          <div className="ff-activity"><Badge tone={data.checks.queue.worker === 'ok' ? 'green' : 'amber'}>{(data.checks.queue.worker ?? 'unknown').toUpperCase()}</Badge><span>Worker heartbeat · {fmtDate(data.checks.queue.workerHeartbeatAt)}</span></div>
          {data.checks.queue.counts && <div className="ff-activity"><span>Queue counts</span><span>{data.checks.queue.counts.waiting} waiting · {data.checks.queue.counts.active} active · {data.checks.queue.counts.delayed} delayed · {data.checks.queue.counts.failed} failed</span></div>}
          <div className="ff-activity"><Badge tone={data.checks.schedules.failedLast24h ? 'amber' : 'green'}>{data.checks.schedules.failedLast24h} FAILED</Badge><span>Schedule runs (24h)</span></div>
        </div>
        <p className="ff-hint">Uptime: {Math.floor(data.uptimeSeconds / 3600)}h {Math.floor((data.uptimeSeconds % 3600) / 60)}m · Checked {fmtDate(data.timestamp)}</p>
      </Card>
      <Card title="Platform configuration">
        <dl className="ff-kv">
          <div><dt>API prefix</dt><dd>/api/v1</dd></div>
          <div><dt>Auth</dt><dd>JWT access (15m) + rotating refresh sessions</dd></div>
          <div><dt>Rate limit</dt><dd>120 req/min per client</dd></div>
          <div><dt>Roles</dt><dd>USER · SUPERADMIN · PLATFORM_ADMIN · ANALYST · SUPPORT_AGENT</dd></div>
        </dl>
        <p className="ff-hint">Critical security settings are managed via environment configuration and are not editable from the console.</p>
      </Card>
    </div>
  );
}

function TicketsTab() {
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [openTicket, setOpenTicket] = useState<Ticket | null>(null);
  const [agents, setAgents] = useState<{ id: string; email: string; name?: string | null }[]>([]);
  const path = `platform/admin/tickets${qs({ status, priority, search, pageSize: 15 })}`;
  const { data, loading, error, reload } = usePaged<Ticket>(path, [status, priority, search]);
  useEffect(() => { api<{ id: string; email: string; name?: string | null }[]>('platform/admin/tickets/agents').then(setAgents).catch(() => undefined); }, []);
  const refresh = () => { setOpenTicket(null); void reload(); };
  if (openTicket) return <TicketDetailPanel ticketId={openTicket.id} canManage={false} agents={agents} onClose={() => setOpenTicket(null)} onChanged={refresh} />;
  return (
    <>
      <NewTicketForm onCreated={() => void reload()} />
      <Card title="Support tickets" action={<Pager data={data} onPage={(p) => { setPage(p); void reload(p); }} />}>
        <TicketFiltersLocal status={status} priority={priority} search={search} onChange={(p) => { Object.assign(p, {}); setStatus(p.status ?? ''); setPriority(p.priority ?? ''); setSearch(p.search ?? ''); setPage(1); }} />
        {loading ? <Skeleton rows={6} /> : error ? <ErrorState message={error} onRetry={() => reload()} /> : (
          <TicketTable tickets={data?.items ?? []} onOpen={setOpenTicket} />
        )}
      </Card>
    </>
  );
}

function TicketFiltersLocal({ status, priority, search, onChange }: { status: string; priority: string; search: string; onChange: (p: { status?: string; priority?: string; search?: string }) => void }) {
  return (
    <Toolbar>
      <input placeholder="Search…" value={search} onChange={(e) => onChange({ search: e.target.value })} />
      <Select value={status} onChange={(v) => onChange({ status: v })}>
        <option value="">All statuses</option>
        {['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_FOR_CUSTOMER', 'ESCALATED', 'RESOLVED', 'CLOSED'].map((s) => <option key={s}>{s.replace(/_/g, ' ')}</option>)}
      </Select>
      <Select value={priority} onChange={(v) => onChange({ priority: v })}>
        <option value="">All priorities</option>
        {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((p) => <option key={p}>{p}</option>)}
      </Select>
    </Toolbar>
  );
}

function AuditTab() {
  const [page, setPage] = useState(1);
  const { data, loading, error, reload } = usePaged<Audit>('platform/admin/audit-logs?pageSize=20', []);
  return (
    <Card title="Audit logs" action={<Pager data={data} onPage={(p) => { setPage(p); void reload(p); }} />}>
      {loading ? <Skeleton rows={8} /> : error ? <ErrorState message={error} onRetry={() => reload()} /> : (
        <DataTable head={['Time', 'Actor', 'Action', 'Entity', 'ID']} empty={!data?.items.length}>
          {data?.items.map((a) => (
            <tr key={a.id}>
              <td>{fmtDate(a.createdAt)}</td>
              <td>{a.actor?.email ?? 'system'}</td>
              <td><Badge tone="blue">{a.action.replace(/_/g, ' ')}</Badge></td>
              <td>{a.entityType}</td>
              <td><small>{a.entityId.slice(0, 12)}…</small></td>
            </tr>
          ))}
        </DataTable>
      )}
    </Card>
  );
}

function SettingsTab() {
  return (
    <Card title="Platform settings">
      <dl className="ff-kv">
        <div><dt>Console</dt><dd>FlowForge Enterprise Console</dd></div>
        <div><dt>Environment</dt><dd>{process.env.NODE_ENV ?? 'development'}</dd></div>
        <div><dt>Session</dt><dd>HttpOnly cookies · 15-minute access tokens · 30-day rotating refresh</dd></div>
        <div><dt>Audit</dt><dd>Sensitive actions (role changes, suspensions, ticket updates) are recorded in Audit Logs.</dd></div>
      </dl>
      <p className="ff-hint">Feature flags and integration credentials are managed through environment configuration and the workspace credentials API — never exposed to the browser.</p>
    </Card>
  );
}


type DeadLetter = {
  id: string;
  executionId: string;
  attempts: number;
  lastError?: string | null;
  createdAt: string;
  execution: {
    id: string;
    status: string;
    error?: { code?: string; message?: string } | null;
    createdAt: string;
    finishedAt?: string | null;
    workflowVersion: {
      version: number;
      workflow: { id: string; name: string; workspace: { id: string; name: string } };
    };
  };
};
type DeadLetterResponse = { items: DeadLetter[]; total: number; limit: number };

function DeadLettersTab() {
  const { data, loading, error, reload } = useResource<DeadLetterResponse>('platform/admin/executions/dead-letter?pageSize=50', 30000);
  const [busyId, setBusyId] = useState('');
  async function replay(item: DeadLetter) {
    if (!confirm(`Replay execution for "${item.execution.workflowVersion.workflow.name}"? This will queue the workflow again.`)) return;
    setBusyId(item.id);
    try {
      await api(`platform/admin/executions/dead-letter/${item.id}/replay`, { method: 'POST' });
      await reload();
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Replay failed.');
    } finally {
      setBusyId('');
    }
  }
  if (loading && !data) return <Skeleton rows={8} />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  return (
    <Card title={`Dead-letter queue · ${data?.total ?? 0}`} action={<button className="ff-link" onClick={() => void reload()}>Refresh</button>}>
      <p className="ff-hint">These executions exhausted automatic queue-delivery retries. Replay is restricted to SUPERADMIN and is recorded in the audit log.</p>
      {error && <ErrorState message={error} onRetry={reload} />}
      <DataTable head={['Workflow', 'Workspace', 'Execution', 'Attempts', 'Last error', 'Created', 'Action']}>
        {data?.items.map((item) => (
          <tr key={item.id}>
            <td><b>{item.execution.workflowVersion.workflow.name}</b><small>Version {item.execution.workflowVersion.version}</small></td>
            <td>{item.execution.workflowVersion.workflow.workspace.name}</td>
            <td><code>{item.executionId}</code><small><Badge tone={statusTone(item.execution.status)}>{item.execution.status}</Badge></small></td>
            <td>{item.attempts}</td>
            <td className="ff-cell-wrap">{item.lastError || item.execution.error?.message || '—'}</td>
            <td>{fmtDate(item.createdAt)}</td>
            <td><button className="ff-link" disabled={busyId === item.id} onClick={() => void replay(item)}>{busyId === item.id ? 'Replaying…' : 'Replay'}</button></td>
          </tr>
        ))}
      </DataTable>
      {!data?.items.length && <EmptyState title="No dead-letter executions" hint="Queue delivery failures will appear here after the automatic retry limit is reached." />}
    </Card>
  );
}


type ContactInquiry = {
  id: string; name: string; email: string; subject: string; category: string;
  message: string; status: string; priority: string; createdAt: string;
};

function ContactInquiriesTab() {
  const [status, setStatus] = useState('');
  const path = `platform/admin/contact-inquiries${qs({ status, pageSize: 25 })}`;
  const { data, loading, error, reload } = usePaged<ContactInquiry>(path, [status]);

  async function update(id: string, field: 'status' | 'priority', value: string) {
    try {
      await api(`platform/admin/contact-inquiries/${id}`, {
        method: 'PATCH', body: JSON.stringify({ [field]: value }),
      });
      await reload();
    } catch (e) { alert(e instanceof Error ? e.message : 'Unable to update inquiry.'); }
  }

  return (
    <Card title="Contact inquiries" action={<Pager data={data} onPage={(p) => { void reload(p); }} />}>
      <Toolbar>
        <Select value={status} onChange={setStatus}>
          <option value="">All statuses</option>
          {['NEW', 'OPEN', 'IN_PROGRESS', 'WAITING_FOR_USER', 'RESOLVED', 'CLOSED'].map((s) => <option key={s}>{s}</option>)}
        </Select>
      </Toolbar>
      {loading ? <Skeleton rows={8} /> : error ? <ErrorState message={error} onRetry={() => reload()} /> : (
        <DataTable head={['Contact', 'Subject', 'Category', 'Message', 'Status', 'Priority', 'Received']} empty={!data?.items.length}>
          {data?.items.map((item) => (
            <tr key={item.id}>
              <td><b>{item.name}</b><small>{item.email}</small></td>
              <td>{item.subject}</td>
              <td>{item.category.replace(/_/g, ' ')}</td>
              <td><details><summary>Read message</summary><p style={{ whiteSpace: 'pre-wrap', maxWidth: 320 }}>{item.message}</p></details></td>
              <td><select value={item.status} onChange={(e) => update(item.id, 'status', e.target.value)}>
                {['NEW', 'OPEN', 'IN_PROGRESS', 'WAITING_FOR_USER', 'RESOLVED', 'CLOSED'].map((s) => <option key={s}>{s}</option>)}
              </select></td>
              <td><select value={item.priority} onChange={(e) => update(item.id, 'priority', e.target.value)}>
                {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((s) => <option key={s}>{s}</option>)}
              </select></td>
              <td>{fmtDate(item.createdAt)}</td>
            </tr>
          ))}
        </DataTable>
      )}
    </Card>
  );
}
