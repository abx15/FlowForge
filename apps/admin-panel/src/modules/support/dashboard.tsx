'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, qs, type Page } from '../../lib/api';
import { Badge, Card, DataTable, EmptyState, ErrorState, fmtDate, fmtNum, Pager, Select, Skeleton, Stat, statusTone, Toolbar } from '../../components/ui';
import { NewTicketForm, TicketDetailPanel, TicketFilters, TicketTable, type Ticket } from '../../components/tickets';
import { useResource } from '../../components/shell';
import { RoleHero } from '../../components/hero';

type Stats = {
  total: number; open: number; pending: number; inProgress: number; resolved: number;
  escalated: number; closed: number; overdue: number;
  avgFirstResponseMinutes: number | null; avgResolutionHours: number | null; myOpenTickets: number;
};

type Customer = { id: string; email: string; name?: string | null; platformRole: string; createdAt: string; status?: string; suspendedAt?: string | null; emailVerifiedAt?: string | null; _count?: { reportedTickets: number } };
type Agent = { id: string; email: string; name?: string | null; platformRole: string };

const TABS = ['overview', 'mine', 'all', 'open', 'escalated', 'customers', 'knowledge', 'settings'] as const;

const FAQS = [
  { q: 'How do I run a workflow manually?', a: 'Open the workflow in the web app, click "Run", provide input JSON if required, and monitor progress on the Executions page.' },
  { q: 'Why is my execution stuck in QUEUED?', a: 'The worker may be busy or the queue backlogged. Check System Health in the admin console; queued executions dispatch automatically when a worker is free.' },
  { q: 'How do webhook signatures work?', a: 'Each webhook endpoint has a signing secret. Payloads must include the X-FlowForge-Signature header (HMAC-SHA256 of the raw body). Deliveries failing signature checks are marked FAILED.' },
  { q: 'Where do I see AI token usage?', a: 'Workspace owners can review AIUsageRecord totals per execution; platform Analysts see aggregated token analytics in the BI console.' },
  { q: 'A member cannot see a shared workflow', a: 'Verify the user has a Membership with at least MEMBER role in that workspace. VIEWER can see but not execute workflows.' },
  { q: 'How are tickets prioritized?', a: 'CRITICAL > HIGH > MEDIUM > LOW. SLA targets: first response under 4h for HIGH/CRITICAL, resolution under 3 business days.' },
];

export default function SupportDashboard() {
  const params = useSearchParams();
  const tab = TABS.includes(params.get('tab') as (typeof TABS)[number]) ? (params.get('tab') as string) : 'overview';
  return (
    <>
      {tab === 'overview' && <OverviewTab />}
      {tab === 'mine' && <TicketListTab preset={{ assigneeId: 'me' }} title="My assigned tickets" />}
      {tab === 'all' && <TicketListTab title="All authorized tickets" />}
      {tab === 'open' && <TicketListTab preset={{ status: 'OPEN' }} title="Open tickets" />}
      {tab === 'escalated' && <TicketListTab preset={{ status: 'ESCALATED' }} title="Escalated tickets" />}
      {tab === 'customers' && <CustomersTab />}
      {tab === 'knowledge' && <KnowledgeTab />}
      {tab === 'settings' && <SettingsTab />}
    </>
  );
}

function OverviewTab() {
  const stats = useResource<Stats>('platform/admin/tickets/stats', 30000);
  const recent = useResource<Page<Ticket>>('platform/admin/tickets?pageSize=8', 30000);
  const [openTicket, setOpenTicket] = useState<Ticket | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [tick, setTick] = useState(0);
  useEffect(() => { api<Agent[]>('platform/admin/tickets/agents').then(setAgents).catch(() => undefined); }, []);
  const s = stats.data;
  if (openTicket) return <TicketDetailPanel ticketId={openTicket.id} canManage agents={agents} onClose={() => setOpenTicket(null)} onChanged={() => { setOpenTicket(null); setTick((t) => t + 1); recent.reload(); stats.reload(); }} />;
  return (
    <>
      <NewTicketForm onCreated={() => { recent.reload(); stats.reload(); }} />
      {stats.loading ? <Skeleton rows={4} /> : stats.error ? <ErrorState message={stats.error} onRetry={stats.reload} /> : s && (
        <>
        <RoleHero
          tone="support"
          kicker="SUPPORT · HELP DESK"
          title="Ticket command center"
          subtitle={`Your queue, team workload and SLA pulse. Auto-refreshes every 30s.`}
          stats={[
            { label: 'My open tickets', value: fmtNum(s.myOpenTickets), tone: s.myOpenTickets ? 'warn' : 'good' },
            { label: 'Escalated', value: fmtNum(s.escalated), tone: s.escalated ? 'bad' : 'good' },
            { label: 'Overdue', value: fmtNum(s.overdue), tone: s.overdue ? 'bad' : 'good' },
            { label: 'Avg first response', value: s.avgFirstResponseMinutes != null ? `${s.avgFirstResponseMinutes}m` : '—' },
          ]}
        />
        <div className="ff-stats">
          <Stat label="My open tickets" value={fmtNum(s.myOpenTickets)} tone={s.myOpenTickets ? 'amber' : 'green'} />
          <Stat label="Open" value={s.open} />
          <Stat label="Pending assignment" value={s.pending} />
          <Stat label="In progress" value={s.inProgress} />
          <Stat label="Escalated" value={s.escalated} tone={s.escalated ? 'red' : ''} />
          <Stat label="Overdue (>24h)" value={s.overdue} tone={s.overdue ? 'red' : ''} />
          <Stat label="Avg first response" value={s.avgFirstResponseMinutes != null ? `${s.avgFirstResponseMinutes}m` : '—'} />
          <Stat label="Avg resolution" value={s.avgResolutionHours != null ? `${s.avgResolutionHours}h` : '—'} />
        </div>
        </>
      )}
      <Card title="Recent tickets" action={<a className="ff-link" href="/dashboard/support?tab=all">View all →</a>}>
        {recent.loading ? <Skeleton rows={5} /> : recent.error ? <ErrorState message={recent.error} onRetry={recent.reload} /> : (
          <TicketTable tickets={recent.data?.items ?? []} onOpen={setOpenTicket} />
        )}
      </Card>
      <p className="ff-hint">Key {tick /* re-mount trigger */}</p>
    </>
  );
}

function TicketListTab({ preset = {}, title }: { preset?: { status?: string; assigneeId?: string }; title: string }) {
  const [status, setStatus] = useState(preset.status ?? '');
  const [priority, setPriority] = useState('');
  const [assignee, setAssignee] = useState(preset.assigneeId ?? '');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [openTicket, setOpenTicket] = useState<Ticket | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);
  const path = `platform/admin/tickets${qs({ status, priority, assigneeId: assignee, search, pageSize: 15, page })}`;
  const { data, loading, error, reload } = usePaged<Ticket>(path, [status, priority, assignee, search, page]);
  useEffect(() => { api<Agent[]>('platform/admin/tickets/agents').then(setAgents).catch(() => undefined); }, []);

  if (openTicket) return <TicketDetailPanel ticketId={openTicket.id} canManage agents={agents} onClose={() => setOpenTicket(null)} onChanged={() => { setOpenTicket(null); void reload(); }} />;
  return (
    <Card title={title} action={<Pager data={data} onPage={setPage} />}>
      <TicketFilters status={status} priority={priority} assignee={assignee} search={search}
        onChange={(p) => { if (p.status !== undefined) setStatus(p.status); if (p.priority !== undefined) setPriority(p.priority); if (p.assignee !== undefined) setAssignee(p.assignee); if (p.search !== undefined) setSearch(p.search); setPage(1); }} />
      {loading ? <Skeleton rows={6} /> : error ? <ErrorState message={error} onRetry={() => reload()} /> : (
        <TicketTable tickets={data?.items ?? []} onOpen={setOpenTicket} />
      )}
    </Card>
  );
}

function CustomersTab() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const path = `platform/admin/users${qs({ search, pageSize: 15, page })}`;
  const { data, loading, error, reload } = usePaged<Customer>(path, [search, page]);
  const [ticketCustomer, setTicketCustomer] = useState<Customer | null>(null);
  if (ticketCustomer) {
    return <NewTicketForCustomer customer={ticketCustomer} onClose={() => { setTicketCustomer(null); void reload(); }} />;
  }
  return (
    <Card title="Customer directory" action={<Pager data={data} onPage={setPage} />}>
      <Toolbar><input placeholder="Search customers…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></Toolbar>
      {loading ? <Skeleton rows={8} /> : error ? <ErrorState message={error} onRetry={() => reload()} /> : (
        <DataTable head={['Customer', 'Role', 'Status', 'Joined', '']} empty={!data?.items.length}>
          {data?.items.map((u) => (
            <tr key={u.id}>
              <td><b>{u.name || '—'}</b><small>{u.email}</small></td>
              <td><Badge tone={u.platformRole === 'USER' ? 'neutral' : 'purple'}>{u.platformRole.replace(/_/g, ' ')}</Badge></td>
              <td><Badge tone={statusTone(u.status ?? 'ACTIVE')}>{u.status ?? 'ACTIVE'}</Badge></td>
              <td>{fmtDate(u.createdAt)}</td>
              <td><button className="ff-link" onClick={() => setTicketCustomer(u)}>+ Ticket</button></td>
            </tr>
          ))}
        </DataTable>
      )}
    </Card>
  );
}

function NewTicketForCustomer({ customer, onClose }: { customer: Customer; onClose: () => void }) {
  const [form, setForm] = useState({ subject: '', description: '', category: 'GENERAL', priority: 'MEDIUM' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit() {
    setBusy(true); setError('');
    try {
      await api('platform/admin/tickets', { method: 'POST', body: JSON.stringify({ ...form, customerId: customer.id }) });
      onClose();
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed.'); }
    finally { setBusy(false); }
  }
  return (
    <Card title={`New ticket for ${customer.name || customer.email}`} action={<button className="ff-link" onClick={onClose}>Cancel</button>}>
      {error && <ErrorState message={error} />}
      <div className="ff-form-grid">
        <label className="ff-field"><span>Subject</span><input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} /></label>
        <label className="ff-field"><span>Category</span>
          <Select value={form.category} onChange={(v) => setForm({ ...form, category: v })}>
            {['GENERAL', 'EXECUTION', 'WORKFLOW', 'CREDENTIALS', 'WEBHOOK', 'AI', 'ACCOUNT', 'BILLING', 'PERMISSIONS', 'FEATURE_REQUEST', 'HOW_TO'].map((c) => <option key={c}>{c.replace(/_/g, ' ')}</option>)}
          </Select>
        </label>
        <label className="ff-field"><span>Priority</span>
          <Select value={form.priority} onChange={(v) => setForm({ ...form, priority: v })}>
            {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((p) => <option key={p}>{p}</option>)}
          </Select>
        </label>
        <label className="ff-field"><span>Description</span><textarea rows={4} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
      </div>
      <button className="ff-btn primary" disabled={busy || form.subject.trim().length < 3 || form.description.trim().length < 10} onClick={submit}>Create ticket</button>
    </Card>
  );
}

function KnowledgeTab() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <Card title="Knowledge base & FAQs">
      {FAQS.map((f, i) => (
        <div key={i} className="ff-faq">
          <button className="ff-faq-q" onClick={() => setOpen(open === i ? null : i)}>
            {f.q} <span>{open === i ? '−' : '+'}</span>
          </button>
          {open === i && <p className="ff-faq-a">{f.a}</p>}
        </div>
      ))}
    </Card>
  );
}

function SettingsTab() {
  return (
    <Card title="Support agent settings">
      <dl className="ff-kv">
        <div><dt>Role</dt><dd>SUPPORT_AGENT — helpdesk operations only</dd></div>
        <div><dt>SLA</dt><dd>First response &lt; 4h (HIGH/CRITICAL) · Resolution &lt; 3 business days</dd></div>
        <div><dt>Restrictions</dt><dd>No user/role management, no platform configuration, no financial data.</dd></div>
        <div><dt>Internal notes</dt><dd>Notes marked "internal" are never shown to customers.</dd></div>
      </dl>
    </Card>
  );
}

function usePaged<T>(path: string, deps: unknown[] = []) {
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
