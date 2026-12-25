'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

type Ticket = {
  id: string; ticketRef: string; subject: string; description: string; category: string;
  priority: string; status: string; createdAt: string; updatedAt: string;
  assignee?: { name: string | null; email: string } | null;
  _count?: { messages: number };
};
type Message = { id: string; body: string; isInternal: boolean; createdAt: string; author?: { id: string; name: string | null; email: string; platformRole: string } | null };
type TicketDetail = Ticket & { messages: Message[] };

const STATUS_LABEL: Record<string, string> = {
  OPEN: 'Open', ASSIGNED: 'Assigned', IN_PROGRESS: 'In progress',
  WAITING_FOR_CUSTOMER: 'Waiting for you', ESCALATED: 'Escalated', RESOLVED: 'Resolved', CLOSED: 'Closed',
};
const CLOSED = ['RESOLVED', 'CLOSED'];

export default function SupportPage() {
  const router = useRouter();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [detail, setDetail] = useState<TicketDetail | null>(null);
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('GENERAL');
  const [reply, setReply] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const api = useCallback(async (path: string, init: RequestInit = {}) => {
    const response = await fetch('/api/proxy/' + path, {
      cache: 'no-store', ...init,
      headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) { router.push('/login'); throw new Error('Please sign in again.'); }
    if (!response.ok) throw new Error(data.message ?? 'Request failed.');
    return data;
  }, [router]);

  const load = useCallback(async () => {
    const data = await api('tickets');
    setTickets(data.items ?? []);
  }, [api]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try { await load(); } catch (e) { if (alive) setError(e instanceof Error ? e.message : 'Unable to load tickets.'); }
      finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, [load]);

  async function run(action: () => Promise<void>, success: string) {
    setBusy(true); setError(''); setMessage('');
    try { await action(); setMessage(success); } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong.'); } finally { setBusy(false); }
  }

  const create = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run(async () => {
      await api('tickets', { method: 'POST', body: JSON.stringify({ subject, description, category }) });
      setSubject(''); setDescription(''); setCategory('GENERAL');
      await load();
    }, 'Ticket created. Our team will get back to you soon.');
  };

  const open = (ticket: Ticket) => void run(async () => { setDetail(await api(`tickets/${ticket.id}`)); }, '');

  const sendReply = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!detail) return;
    void run(async () => {
      await api(`tickets/${detail.id}/messages`, { method: 'POST', body: JSON.stringify({ body: reply }) });
      setReply('');
      setDetail(await api(`tickets/${detail.id}`));
      await load();
    }, 'Reply sent.');
  };

  return (
    <main className="workflow-page credential-page">
      <section>
        <p className="eyebrow">SUPPORT</p>
        <h1>Help &amp; tickets</h1>
        <p className="auth-muted">Create a ticket and our team will help you out.</p>
        {error && <p className="auth-error">{error}</p>}
        {message && <p className="auth-muted">{message}</p>}

        <form className="credential-form" onSubmit={create}>
          <h2>New ticket</h2>
          <label>Subject<input value={subject} onChange={(e) => setSubject(e.target.value)} minLength={3} maxLength={200} required placeholder="Short summary" /></label>
          <label>Category<select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="GENERAL">General</option>
            <option value="BUG">Bug report</option>
            <option value="BILLING">Billing</option>
            <option value="ACCOUNT">Account</option>
            <option value="FEATURE_REQUEST">Feature request</option>
          </select></label>
          <label>Description<textarea value={description} onChange={(e) => setDescription(e.target.value)} minLength={10} maxLength={10000} required rows={4} placeholder="What happened? What did you expect?" /></label>
          <div className="credential-actions"><button disabled={busy}>{busy ? 'Sending…' : 'Create ticket'}</button></div>
        </form>

        {detail ? (
          <div className="credential-form">
            <h2>{detail.ticketRef} — {detail.subject}</h2>
            <p className="auth-muted">
              {STATUS_LABEL[detail.status] ?? detail.status} · {detail.category.toLowerCase()}
              {detail.assignee ? ` · handled by ${detail.assignee.name || detail.assignee.email}` : ''}
            </p>
            <div className="credential-list">
              {detail.messages.map((m) => (
                <article className="credential-row" key={m.id}>
                  <span>
                    <b>{m.author?.platformRole && m.author.platformRole !== 'USER' ? 'Support' : (m.author?.name || m.author?.email || 'You')}</b>
                    <small>{new Date(m.createdAt).toLocaleString()}</small>
                    <p style={{ whiteSpace: 'pre-wrap', marginTop: 6 }}>{m.body}</p>
                  </span>
                </article>
              ))}
            </div>
            {!CLOSED.includes(detail.status) && (
              <form onSubmit={sendReply} style={{ display: 'grid', gap: 12, marginTop: 14 }}>
                <label>Your reply<textarea value={reply} onChange={(e) => setReply(e.target.value)} minLength={1} maxLength={10000} required rows={3} /></label>
                <div className="credential-actions">
                  <button disabled={busy || !reply.trim()}>{busy ? 'Sending…' : 'Send reply'}</button>
                  <button type="button" disabled={busy} onClick={() => { setDetail(null); void load(); }}>Back to tickets</button>
                </div>
              </form>
            )}
            {CLOSED.includes(detail.status) && (
              <div className="credential-actions"><button type="button" disabled={busy} onClick={() => { setDetail(null); void load(); }}>Back to tickets</button></div>
            )}
          </div>
        ) : (
          <>
            <h2 className="execution-section-title">Your tickets ({tickets.length})</h2>
            <div className="credential-list">
              {tickets.map((ticket) => (
                <article className="credential-row" key={ticket.id}>
                  <span>
                    <b>{ticket.ticketRef} — {ticket.subject}</b>
                    <small>{STATUS_LABEL[ticket.status] ?? ticket.status} · {ticket.category.toLowerCase()} · {new Date(ticket.createdAt).toLocaleDateString()}</small>
                  </span>
                  <div><button disabled={busy} onClick={() => open(ticket)}>Open</button></div>
                </article>
              ))}
              {!loading && !tickets.length && <p className="auth-muted">No tickets yet.</p>}
            </div>
          </>
        )}
      </section>
    </main>
  );
}
