'use client';
import { FormEvent, useState } from 'react';
import Link from 'next/link';

export default function ForgotPasswordPage() {
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch('/api/auth/forgot-password', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: form.get('email') }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not request a reset link.');
      setMessage(data.message ?? 'If the account exists, a reset link will be sent.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong.'); }
    finally { setBusy(false); }
  }
  return <main className="auth-shell"><section className="auth-card"><a className="auth-brand" href="/"><img className="brand-img" src="/icon.png" alt="" /> FlowForge</a><p className="eyebrow">ACCOUNT RECOVERY</p><h1>Reset your password.</h1><p className="auth-muted">Enter your account email and we’ll send a secure reset link if it exists.</p><form onSubmit={submit}><label>Email address<input type="email" name="email" autoComplete="email" required placeholder="you@company.com"/></label>{error&&<p className="auth-error">{error}</p>}{message&&<p className="auth-muted">{message}</p>}<button disabled={busy}>{busy?'Sending…':'Send reset link'}</button></form><p className="auth-switch"><Link href="/login">Back to sign in</Link></p></section></main>;
}
