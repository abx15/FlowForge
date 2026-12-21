'use client';
import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';

export default function VerifyEmailPage() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [autoChecked, setAutoChecked] = useState(false);

  async function submitCode(targetEmail: string, targetCode: string) {
    setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch('/api/auth/verify-email/code', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: targetEmail, code: targetCode }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Verification failed.');
      setMessage('Your email has been verified. You can sign in now.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Verification failed.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token');
    const linkEmail = params.get('email') ?? '';
    const linkCode = params.get('code') ?? '';
    if (token) {
      fetch('/api/auth/verify-email', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) })
        .then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.message ?? 'Verification failed.'); setMessage('Your email has been verified.'); })
        .catch(e => { setError(e instanceof Error ? e.message : 'Verification failed.'); });
      return;
    }
    if (linkEmail && linkCode) {
      setEmail(linkEmail); setCode(linkCode); setAutoChecked(true);
      void submitCode(linkEmail, linkCode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitCode(email, code);
  }

  return <main className="auth-shell"><section className="auth-card"><a className="auth-brand" href="/"><img className="brand-img" src="/icon.png" alt="" /> FlowForge</a><p className="eyebrow">EMAIL VERIFICATION</p><h1>{error ? 'Verification failed.' : 'Confirm your email.'}</h1>
    {message && <p className="auth-muted">{message}</p>}
    {error && <p className="auth-error">{error}</p>}
    {!message && !autoChecked && (
      <form onSubmit={submit}>
        <label>Email address<input type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" /></label>
        <label>Verification code<input inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} required placeholder="6-digit code" /></label>
        {error && <p className="auth-error">{error}</p>}
        <button disabled={busy || code.length !== 6}>{busy ? 'Verifying…' : 'Verify email'}</button>
      </form>
    )}
    {!message && <p className="auth-switch">Didn't get a code? <Link href="/login">Sign in to resend</Link> or check your spam folder.</p>}
    <Link className="primary-link" href="/login">Continue to sign in</Link></section></main>;
}
