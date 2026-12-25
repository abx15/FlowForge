'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, qs, type Page } from '../../lib/api';
import { Badge, Card, DataTable, EmptyState, ErrorState, fmtDate, Pager, Select, Skeleton, Stat, statusTone, Toolbar } from '../../components/ui';
import { useResource } from '../../components/shell';
import { RoleHero } from '../../components/hero';
import { TicketDetailPanel, TicketTable, type Ticket } from '../../components/tickets';

type Ops = {
  users: { managed: number; active: number; pendingVerification: number; suspended: number };
  organizations: { total: number };
  workflowActivity: { executionsLast7Days: number; executionsLast24h: number; failedLast24h: number };
  operations: { queuedBacklog: number; failedSchedulesLast24h: number };
  alerts: { severity: 'warning' | 'critical'; message: string }[];
  recentActivity: { id: string; action: string; entityType: string; createdAt: string; actor: { email: string } | null }[];
  generatedAt: string;
};

type AdminUser = { id: string; email: string; name?: string | null; platformRole: string; emailVerifiedAt?: string | null; suspendedAt?: string | null; createdAt: string; status?: string; _count?: { memberships: number } };
type Workspace = { id: string; name: string; slug: string; createdAt: string; owner: { email: string }; _count: { memberships: number; workflows: number }; executionsLast7Days?: number };
type Workflow = { id: string; name: string; status: string; updatedAt: string; workspace: { name: string }; _count: { versions: number; executions: number } };
type Execution = { id: string; status: string; createdAt: string; workflowVersion: { version: number; workflow: { name: string; workspace: { name: string } } } };
type Audit = { id: string; action: string; entityType: string; entityId: string; createdAt: string; actor: { email: string; name?: string | null } | null };

const TABS = ['overview', 'users', 'organizations', 'workflows', 'executions', 'tickets', 'activity', 'settings'] as const;

export default function PlatformAdminDashboard() {
  const params = useSearchParams();
  const tab = TABS.includes(params.get('tab') as (typeof TABS)[number]) ? (params.get('tab') as string) : 'overview';
  return (
    <>
      {tab === 'overview' && <OverviewTab />}
      {tab === 'users' && <UsersTab />}
      {tab === 'organizations' && <OrgsTab />}
      {tab === 'workflows' && <WorkflowsTab />}
      {tab === 'executions' && <ExecutionsTab />}
      {tab === 'tickets' && <TicketsTab />}
      {tab === 'activity' && <ActivityTab />}
      {tab === 'settings' && <SettingsTab />}
    </>
  );
}

function OverviewTab() {
  const { data, loading, error, reload } = useResource<Ops>('platform/admin/operations/overview', 30000);
  if (loading) return <Skeleton rows={8} />;
  if (error || !data) return <ErrorState message={error} onRetry={reload} />;
  return (
    <>
      <RoleHero
        tone="platform"
        kicker="PLATFORM ADMIN · OPERATIONS"
        title="Operations overview"
        subtitle={`User, organization and queue health across the platform. Auto-refreshes every 30s.`}
        stats={[
          { label: 'Managed users', value: String(data.users.managed) },
          { label: 'Executions (24h)', value: String(data.workflowActivity.executionsLast24h), tone: data.workflowActivity.executionsLast24h ? 'good' : undefined },
          { label: 'Failed (24h)', value: String(data.workflowActivity.failedLast24h), tone: data.workflowActivity.failedLast24h ? 'bad' : 'good' },
          { label: 'Queue backlog', value: String(data.operations.queuedBacklog), tone: data.operations.queuedBacklog > 25 ? 'bad' : undefined },
        ]}
      />
      {data.alerts.length > 0 && (
        <Card title="Operational alerts">
          {data.alerts.map((a, i) => <div className="ff-activity" key={i}><Badge tone={a.severity === 'critical' ? 'red' : 'amber'}>{a.severity.toUpperCase()}</Badge><span>{a.message}</span></div>)}
        </Card>
      )}
      <div className="ff-stats">
        <Stat label="Managed users" value={data.users.managed} hint={`${data.users.active} active`} />
        <Stat label="Pending verification" value={data.users.pendingVerification} hint="Awaiting email verification" tone={data.users.pendingVerification ? 'amber' : ''} />
        <Stat label="Suspended" value={data.users.suspended} />
        <Stat label="Active organizations" value={data.organizations.total} />
        <Stat label="Executions (24h)" value={data.workflowActivity.executionsLast24h} hint={`${data.workflowActivity.executionsLast7Days} this week`} />
        <Stat label="Failed (24h)" value={data.workflowActivity.failedLast24h} tone={data.workflowActivity.failedLast24h ? 'red' : ''} />
        <Stat label="Queue backlog" value={data.operations.queuedBacklog} tone={data.operations.queuedBacklog > 25 ? 'red' : ''} />
        <Stat label="Failed schedules (24h)" value={data.operations.failedSchedulesLast24h} />
      </div>
      <Card title="Pending administrative tasks">
        {data.alerts.length === 0 ? <EmptyState title="All clear" hint="No pending administrative tasks right now." /> : (
          data.alerts.map((a, i) => <div className="ff-activity" key={i}><Badge tone={a.severity === 'critical' ? 'red' : 'amber'}>{a.severity.toUpperCase()}</Badge><span>{a.message}</span></div>)
        )}
      </Card>
      <Card title="Recent administrative activity">
        {data.recentActivity.length === 0 && <EmptyState title="No activity yet" />}
        {data.recentActivity.map((a) => (
          <div className="ff-activity" key={a.id}>
            <Badge tone="blue">{a.action.replace(/_/g, ' ')}</Badge>
            <span>{a.actor?.email ?? 'system'} · {a.entityType}</span>
            <time>{fmtDate(a.createdAt)}</time>
          </div>
        ))}
      </Card>
    </>
  );
}

function UsersTab() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const path = `platform/admin/users${qs({ search, status, pageSize: 15, page })}`;
  const { data, loading, error, reload } = useLocalPaged<AdminUser>(path, [search, status, page]);

  async function toggleSuspend(u: AdminUser) {
    const suspend = !u.suspendedAt;
    if (!confirm(`${suspend ? 'Suspend' : 'Reinstate'} ${u.email}?`)) return;
    try {
      await api(`platform/admin/users/${u.id}/suspension`, { method: 'PATCH', body: JSON.stringify({ suspend }) });
      await reload();
    } catch (e) { alert(e instanceof Error ? e.message : 'Failed.'); }
  }

  return (
    <Card title="User management" action={<Pager data={data} onPage={(p) => { setPage(p); }} />}>
      <Toolbar>
        <input placeholder="Search email or name…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Select value={status} onChange={setStatus}>
          <option value="">All statuses</option><option value="active">Active</option><option value="unverified">Pending verification</option><option value="suspended">Suspended</option>
        </Select>
      </Toolbar>
      {loading ? <Skeleton rows={8} /> : error ? <ErrorState message={error} onRetry={() => reload()} /> : (
        <DataTable head={['User', 'Role', 'Status', 'Workspaces', 'Joined', 'Actions']} empty={!data?.items.length}>
          {data?.items.map((u) => (
            <tr key={u.id}>
              <td><b>{u.name || '—'}</b><small>{u.email}</small></td>
              <td><Badge tone={u.platformRole === 'USER' ? 'neutral' : 'purple'}>{u.platformRole.replace(/_/g, ' ')}</Badge></td>
              <td><Badge tone={statusTone(u.status ?? (u.suspendedAt ? 'SUSPENDED' : u.emailVerifiedAt ? 'ACTIVE' : 'PENDING'))}>{u.suspendedAt ? 'SUSPENDED' : u.emailVerifiedAt ? 'ACTIVE' : 'PENDING'}</Badge></td>
              <td>{u._count?.memberships ?? 0}</td>
              <td>{fmtDate(u.createdAt)}</td>
              <td>{u.platformRole === 'USER' && <button className="ff-link" onClick={() => toggleSuspend(u)}>{u.suspendedAt ? 'Reinstate' : 'Suspend'}</button>}</td>
            </tr>
          ))}
        </DataTable>
      )}
      <p className="ff-hint">Platform Admins can only suspend standard USER accounts. Role assignment and privileged accounts are managed by SUPERADMIN.</p>
    </Card>
  );
}

function OrgsTab() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const path = `platform/admin/organizations${qs({ search, pageSize: 15, page })}`;
  const { data, loading, error, reload } = useLocalPaged<Workspace>(path, [search, page]);
  return (
    <Card title="Organization management" action={<Pager data={data} onPage={(p) => setPage(p)} />}>
      <Toolbar><input placeholder="Search organizations…" value={search} onChange={(e) => setSearch(e.target.value)} /></Toolbar>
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
  const path = `platform/admin/workflows${qs({ search, status, pageSize: 15, page })}`;
  const { data, loading, error, reload } = useLocalPaged<Workflow>(path, [search, status, page]);
  return (
    <Card title="Workflow oversight" action={<Pager data={data} onPage={(p) => setPage(p)} />}>
      <Toolbar>
        <input placeholder="Search workflows…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Select value={status} onChange={setStatus}>
          <option value="">All statuses</option>
          {['DRAFT', 'ACTIVE', 'PAUSED', 'ARCHIVED'].map((s) => <option key={s}>{s}</option>)}
        </Select>
      </Toolbar>
      {loading ? <Skeleton rows={8} /> : error ? <ErrorState message={error} onRetry={() => reload()} /> : (
        <DataTable head={['Workflow', 'Workspace', 'Status', 'Execs (7d)', 'Updated']} empty={!data?.items.length}>
          {data?.items.map((w) => (
            <tr key={w.id}>
              <td><b>{w.name}</b></td>
              <td>{w.workspace.name}</td>
              <td><Badge tone={statusTone(w.status)}>{w.status}</Badge></td>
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
  const path = `platform/admin/executions${qs({ status, pageSize: 15, page })}`;
  const { data, loading, error, reload } = useLocalPaged<Execution>(path, [status, page]);
  return (
    <Card title="Execution monitor" action={<Pager data={data} onPage={(p) => setPage(p)} />}>
      <Toolbar>
        <Select value={status} onChange={setStatus}>
          <option value="">All statuses</option>
          {['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELLED'].map((s) => <option key={s}>{s}</option>)}
        </Select>
      </Toolbar>
      {loading ? <Skeleton rows={8} /> : error ? <ErrorState message={error} onRetry={() => reload()} /> : (
        <DataTable head={['Workflow', 'Workspace', 'Status', 'Created']} empty={!data?.items.length}>
          {data?.items.map((e) => (
            <tr key={e.id}>
              <td><b>{e.workflowVersion.workflow.name}</b><small>v{e.workflowVersion.version}</small></td>
              <td>{e.workflowVersion.workflow.workspace.name}</td>
              <td><Badge tone={statusTone(e.status)}>{e.status}</Badge></td>
              <td>{fmtDate(e.createdAt)}</td>
            </tr>
          ))}
        </DataTable>
      )}
    </Card>
  );
}

function TicketsTab() {
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [openTicket, setOpenTicket] = useState<Ticket | null>(null);
  const [agents, setAgents] = useState<{ id: string; email: string; name?: string | null }[]>([]);
  const path = `platform/admin/tickets${qs({ status, priority, search, pageSize: 15, page })}`;
  const { data, loading, error, reload } = useLocalPaged<Ticket>(path, [status, priority, search, page]);
  useEffectOnce(() => { api<{ id: string; email: string; name?: string | null }[]>('platform/admin/tickets/agents').then(setAgents).catch(() => undefined); });
  if (openTicket) return <TicketDetailPanel ticketId={openTicket.id} canManage={false} agents={agents} onClose={() => setOpenTicket(null)} onChanged={() => { setOpenTicket(null); void reload(); }} />;
  return (
    <Card title="Support tickets (read-only)" action={<Pager data={data} onPage={(p) => setPage(p)} />}>
      <Toolbar>
        <input placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Select value={status} onChange={setStatus}>
          <option value="">All statuses</option>
          {['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_FOR_CUSTOMER', 'ESCALATED', 'RESOLVED', 'CLOSED'].map((s) => <option key={s}>{s.replace(/_/g, ' ')}</option>)}
        </Select>
        <Select value={priority} onChange={setPriority}>
          <option value="">All priorities</option>
          {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((p) => <option key={p}>{p}</option>)}
        </Select>
      </Toolbar>
      {loading ? <Skeleton rows={6} /> : error ? <ErrorState message={error} onRetry={() => reload()} /> : (
        <TicketTable tickets={data?.items ?? []} onOpen={setOpenTicket} />
      )}
      <p className="ff-hint">Ticket replies and status changes are handled by Support Agents. Platform Admins have read-only access for oversight.</p>
    </Card>
  );
}

function ActivityTab() {
  const [page, setPage] = useState(1);
  const path = `platform/admin/audit-logs${qs({ pageSize: 20, page })}`;
  const { data, loading, error, reload } = useLocalPaged<Audit>(path, [page]);
  return (
    <Card title="Activity logs" action={<Pager data={data} onPage={(p) => setPage(p)} />}>
      {loading ? <Skeleton rows={8} /> : error ? <ErrorState message={error} onRetry={() => reload()} /> : (
        <DataTable head={['Time', 'Actor', 'Action', 'Entity']} empty={!data?.items.length}>
          {data?.items.map((a) => (
            <tr key={a.id}>
              <td>{fmtDate(a.createdAt)}</td>
              <td>{a.actor?.email ?? 'system'}</td>
              <td><Badge tone="blue">{a.action.replace(/_/g, ' ')}</Badge></td>
              <td>{a.entityType}</td>
            </tr>
          ))}
        </DataTable>
      )}
    </Card>
  );
}

function SettingsTab() {
  return (
    <Card title="Platform Admin settings">
      <dl className="ff-kv">
        <div><dt>Scope</dt><dd>User, organization and workflow administration within assigned authority.</dd></div>
        <div><dt>Restrictions</dt><dd>No access to SUPERADMIN accounts, critical security settings, or financial data.</dd></div>
        <div><dt>Audit</dt><dd>Suspensions and administrative actions are recorded in Activity Logs.</dd></div>
      </dl>
    </Card>
  );
}

// Local paged fetch helper — keeps page state explicit via the `page` param in the path.
function useLocalPaged<T>(path: string, deps: unknown[] = []) {
  const [data, setData] = useState<Page<T> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setData(await api<Page<T>>(path)); }
    catch (e) { setError(e instanceof Error ? e.message : 'Failed to load.'); }
    finally { setLoading(false); }
  }, [path]);
  useEffect(() => { void load(); }, [load, ...deps]);
  return { data, loading, error, reload: load };
}
function useEffectOnce(fn: () => void) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(fn, []);
}
