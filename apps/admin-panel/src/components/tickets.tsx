'use client';

import { useEffect, useState } from 'react';
import { api, type Page } from '../lib/api';
import { Badge, Card, DataTable, EmptyState, ErrorState, Field, fmtDate, Pager, Select, Skeleton, statusTone, Toolbar } from './ui';

export type Ticket = {
  id: string;
  ticketNumber: number;
  ticketRef?: string;
  subject: string;
  description: string;
  category: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  status: string;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string | null;
  customer?: { id: string; email: string; name?: string | null };
  assignee?: { id: string; email: string; name?: string | null } | null;
  _count?: { messages: number };
};

export type TicketDetail = Ticket & {
  messages: { id: string; body: string; isInternal: boolean; createdAt: string; author?: { id: string; email: string; name?: string | null; platformRole: string } | null }[];
};

const STATUSES = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_FOR_CUSTOMER', 'ESCALATED', 'RESOLVED', 'CLOSED'];
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

export function TicketTable({ tickets, onOpen, showCustomer = true }: { tickets: Ticket[]; onOpen: (t: Ticket) => void; showCustomer?: boolean }) {
  return (
    <DataTable
      head={['Ticket', 'Subject', 'Customer', 'Priority', 'Status', 'Assignee', 'Updated', '']}
      empty={tickets.length === 0}
    >
      {tickets.map((t) => (
        <tr key={t.id}>
          <td><b>{t.ticketRef ?? `FF-${String(t.ticketNumber).padStart(5, '0')}`}</b></td>
          <td><b>{t.subject}</b><small>{t.category} · {t._count?.messages ?? 0} messages</small></td>
          {showCustomer && <td>{t.customer?.name || t.customer?.email || '—'}</td>}
          <td><Badge tone={t.priority === 'CRITICAL' ? 'red' : t.priority === 'HIGH' ? 'amber' : 'neutral'}>{t.priority}</Badge></td>
          <td><Badge tone={statusTone(t.status)}>{t.status.replace(/_/g, ' ')}</Badge></td>
          <td>{t.assignee?.name || t.assignee?.email || 'Unassigned'}</td>
          <td>{fmtDate(t.updatedAt)}</td>
          <td><button className="ff-link" onClick={() => onOpen(t)}>Open →</button></td>
        </tr>
      ))}
    </DataTable>
  );
}

export function TicketFilters({ status, priority, assignee, search, onChange }: {
  status: string; priority: string; assignee: string; search: string;
  onChange: (patch: Partial<{ status: string; priority: string; assignee: string; search: string }>) => void;
}) {
  return (
    <Toolbar>
      <input placeholder="Search subject or description…" value={search} onChange={(e) => onChange({ search: e.target.value })} />
      <Select value={status} onChange={(v) => onChange({ status: v })}>
        <option value="">All statuses</option>
        {STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
      </Select>
      <Select value={priority} onChange={(v) => onChange({ priority: v })}>
        <option value="">All priorities</option>
        {PRIORITIES.map((p) => <option key={p}>{p}</option>)}
      </Select>
      <Select value={assignee} onChange={(v) => onChange({ assignee: v })}>
        <option value="">Any assignee</option>
        <option value="me">Assigned to me</option>
        <option value="unassigned">Unassigned</option>
      </Select>
    </Toolbar>
  );
}

export function TicketDetailPanel({ ticketId, canManage, agents, onClose, onChanged }: {
  ticketId: string;
  canManage: boolean;
  agents: { id: string; email: string; name?: string | null }[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const [detail, setDetail] = useState<TicketDetail | null>(null);
  const [error, setError] = useState('');
  const [reply, setReply] = useState('');
  const [internal, setInternal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [assignee, setAssignee] = useState('');

  async function load() {
    setError('');
    try {
      const data = await api<TicketDetail>(`platform/admin/tickets/${ticketId}`);
      setDetail(data);
      setStatus(data.status);
      setPriority(data.priority);
      setAssignee(data.assignee?.id ?? '');
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed to load ticket.'); }
  }
  useEffect(() => { void load(); }, [ticketId]);

  async function sendReply() {
    if (!reply.trim()) return;
    setBusy(true); setError('');
    try {
      await api(`platform/admin/tickets/${ticketId}/messages`, { method: 'POST', body: JSON.stringify({ body: reply, isInternal: internal }) });
      setReply(''); setInternal(false);
      await load(); onChanged();
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed to send.'); }
    finally { setBusy(false); }
  }

  async function saveChanges() {
    setBusy(true); setError('');
    try {
      const patch: Record<string, unknown> = {};
      if (status && status !== detail?.status) patch.status = status;
      if (priority && priority !== detail?.priority) patch.priority = priority;
      if (assignee !== (detail?.assignee?.id ?? '')) patch.assigneeId = assignee || null;
      if (Object.keys(patch).length) {
        await api(`platform/admin/tickets/${ticketId}`, { method: 'PATCH', body: JSON.stringify(patch) });
        await load(); onChanged();
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed to update.'); }
    finally { setBusy(false); }
  }

  if (!detail) return <Card title="Ticket"><Skeleton rows={5} />{error && <ErrorState message={error} onRetry={load} />}</Card>;
  const closed = ['RESOLVED', 'CLOSED'].includes(detail.status);

  return (
    <Card title={`${detail.ticketRef ?? `FF-${String(detail.ticketNumber).padStart(5, '0')}`} — ${detail.subject}`}
      action={<button className="ff-link" onClick={onClose}>← Back to list</button>}>
      {error && <ErrorState message={error} onRetry={load} />}
      <div className="ff-ticket-meta">
        <Badge tone={statusTone(detail.status)}>{detail.status.replace(/_/g, ' ')}</Badge>
        <Badge tone={detail.priority === 'CRITICAL' ? 'red' : detail.priority === 'HIGH' ? 'amber' : 'neutral'}>{detail.priority}</Badge>
        <span>{detail.category}</span>
        <span>Customer: <b>{detail.customer?.name || detail.customer?.email}</b></span>
        <span>Assignee: <b>{detail.assignee?.name || detail.assignee?.email || 'Unassigned'}</b></span>
        <span>Created {fmtDate(detail.createdAt)}</span>
      </div>
      <p className="ff-ticket-desc">{detail.description}</p>

      {canManage && (
        <Toolbar>
          <Select value={status} onChange={setStatus}>
            {STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
          </Select>
          <Select value={priority} onChange={setPriority}>
            {PRIORITIES.map((p) => <option key={p}>{p}</option>)}
          </Select>
          <Select value={assignee} onChange={setAssignee}>
            <option value="">Unassigned</option>
            {agents.map((a) => <option key={a.id} value={a.id}>{a.name || a.email}</option>)}
          </Select>
          <button className="ff-btn" disabled={busy} onClick={saveChanges}>Save changes</button>
        </Toolbar>
      )}

      <div className="ff-thread">
        {detail.messages.map((m) => (
          <div key={m.id} className={`ff-msg ${m.isInternal ? 'internal' : ''}`}>
            <header>
              <b>{m.author?.name || m.author?.email || 'System'}</b>
              <span>{m.author?.platformRole}</span>
              <time>{fmtDate(m.createdAt)}</time>
              {m.isInternal && <Badge tone="purple">INTERNAL NOTE</Badge>}
            </header>
            <p>{m.body}</p>
          </div>
        ))}
      </div>

      {canManage && !closed && (
        <div className="ff-reply">
          <textarea value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Write a reply to the customer…" rows={3} />
          <div className="ff-reply-bar">
            <label className="ff-check"><input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} /> Internal note (hidden from customer)</label>
            <button className="ff-btn primary" disabled={busy || !reply.trim()} onClick={sendReply}>{busy ? 'Sending…' : internal ? 'Add note' : 'Send reply'}</button>
          </div>
        </div>
      )}
      {closed && <EmptyState title="This ticket is closed" hint="Resolved and closed tickets are read-only." />}
    </Card>
  );
}

export function NewTicketForm({ onCreated }: { onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ subject: '', description: '', category: 'GENERAL', priority: 'MEDIUM' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    setBusy(true); setError('');
    try {
      await api('platform/admin/tickets', { method: 'POST', body: JSON.stringify(form) });
      setOpen(false); setForm({ subject: '', description: '', category: 'GENERAL', priority: 'MEDIUM' });
      onCreated();
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed to create ticket.'); }
    finally { setBusy(false); }
  }

  if (!open) return <button className="ff-btn primary" onClick={() => setOpen(true)}>+ New ticket</button>;
  return (
    <Card title="New support ticket" action={<button className="ff-link" onClick={() => setOpen(false)}>Cancel</button>}>
      {error && <ErrorState message={error} />}
      <div className="ff-form-grid">
        <Field label="Subject"><input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} /></Field>
        <Field label="Category">
          <Select value={form.category} onChange={(v) => setForm({ ...form, category: v })}>
            {['GENERAL', 'EXECUTION', 'WORKFLOW', 'CREDENTIALS', 'WEBHOOK', 'AI', 'ACCOUNT', 'BILLING', 'PERMISSIONS', 'FEATURE_REQUEST', 'HOW_TO'].map((c) => <option key={c}>{c.replace(/_/g, ' ')}</option>)}
          </Select>
        </Field>
        <Field label="Priority">
          <Select value={form.priority} onChange={(v) => setForm({ ...form, priority: v })}>
            {PRIORITIES.map((p) => <option key={p}>{p}</option>)}
          </Select>
        </Field>
        <Field label="Description"><textarea rows={4} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
      </div>
      <button className="ff-btn primary" disabled={busy || form.subject.trim().length < 3 || form.description.trim().length < 10} onClick={submit}>
        {busy ? 'Creating…' : 'Create ticket'}
      </button>
    </Card>
  );
}


