'use client';

import { FormEvent, useState } from 'react';

const categories = [
  ['GENERAL_INQUIRY', 'General Inquiry'],
  ['TECHNICAL_SUPPORT', 'Technical Support'],
  ['INTEGRATION_REQUEST', 'Integration Request'],
  ['BUG_REPORT', 'Bug Report'],
  ['FEATURE_REQUEST', 'Feature Request'],
  ['BILLING_INQUIRY', 'Billing Inquiry'],
  ['PARTNERSHIP', 'Partnership'],
  ['OTHER', 'Other'],
];

export default function ContactPage() {
  const [form, setForm] = useState({ name: '', email: '', subject: '', category: 'GENERAL_INQUIRY', message: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reference, setReference] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(''); setReference('');
    try {
      const response = await fetch('/api/proxy/contact', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message ?? 'Unable to send your message.');
      setReference(data.reference ?? 'Received');
      setForm({ name: '', email: '', subject: '', category: 'GENERAL_INQUIRY', message: '' });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to send your message.');
    } finally { setBusy(false); }
  }

  return (
    <main className="auth-page">
      <section className="auth-card" style={{ width: 'min(100%, 680px)' }}>
        <p className="eyebrow">CONTACT FLOWFORGE</p>
        <h1>Let’s connect.</h1>
        <p className="auth-muted">Tell us what you need. Our team will review your message.</p>
        {error && <p className="auth-error">{error}</p>}
        {reference && <p className="auth-muted" role="status">Message received. Reference: {reference}</p>}
        <form className="credential-form" onSubmit={submit}>
          <label>Name<input required minLength={2} maxLength={100} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
          <label>Email<input type="email" required maxLength={254} value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></label>
          <label>Category<select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>{categories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label>Subject<input required minLength={3} maxLength={200} value={form.subject} onChange={e => setForm({ ...form, subject: e.target.value })} /></label>
          <label>Message<textarea required minLength={10} maxLength={10000} rows={6} value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} /></label>
          <div className="credential-actions"><button disabled={busy}>{busy ? 'Sending…' : 'Send message'}</button></div>
        </form>
      </section>
    </main>
  );
}
