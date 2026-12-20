'use client';
import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';

export default function ResetPasswordPage() {
  const [token, setToken] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setToken(new URLSearchParams(window.location.search).get('token') ?? ''); }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password') ?? '');
    const confirm = String(form.get('confirmPassword') ?? '');
    if (password !== confirm) { setError('Passwords do not match.'); setBusy(false); return; }
    try {
      const response = await fetch('/api/auth/reset-password', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, password }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not reset password.');
      setMessage(data.message ?? 'Password updated. You can sign in now.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong.'); }
    finally { setBusy(false); }
  }
  return <main className="auth-shell"><section className="auth-card"><a className="auth-brand" href="/"><img className="brand-img" src="/icon.png" alt="" /> FlowForge</a><p className="eyebrow">ACCOUNT RECOVERY</p><h1>Choose a new password.</h1><p className="auth-muted">Use at least 10 characters.</p><form onSubmit={submit}><label>New password<input type="password" name="password" minLength={10} maxLength={128} required autoComplete="new-password"/></label><label>Confirm password<input type="password" name="confirmPassword" minLength={10} maxLength={128} required autoComplete="new-password"/></label>{error&&<p className="auth-error">{error}</p>}{message&&<p className="auth-muted">{message}</p>}<button disabled={busy||!token}>{busy?'Updating…':'Update password'}</button></form><p className="auth-switch"><Link href="/login">Back to sign in</Link></p></section></main>;
}
