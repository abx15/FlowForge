'use client';
import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';

export default function ResetPasswordPage() {
  const [mode, setMode] = useState<'token' | 'code' | 'invalid'>('invalid');
  const [token, setToken] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const linkToken = params.get('token');
    const linkEmail = params.get('email');
    const linkCode = params.get('code');
    if (linkToken) { setMode('token'); setToken(linkToken); return; }
    if (linkEmail && linkCode) { setMode('code'); setEmail(linkEmail); setCode(linkCode); }
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password') ?? '');
    const confirm = String(form.get('confirmPassword') ?? '');
    if (password !== confirm) { setError('Passwords do not match.'); setBusy(false); return; }
    try {
      const endpoint = mode === 'code' ? '/api/auth/reset-password/code' : '/api/auth/reset-password';
      const body = mode === 'code'
        ? { email, code, password }
        : { token, password };
      const response = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not reset password.');
      setMessage(data.message ?? 'Password updated. You can sign in now.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong.'); }
    finally { setBusy(false); }
  }

  return <main className="auth-shell"><section className="auth-card"><a className="auth-brand" href="/"><img className="brand-img" src="/icon.png" alt="" /> FlowForge</a><p className="auth-eyebrow">ACCOUNT RECOVERY</p><h1>Choose a new password.</h1><p className="auth-muted">Use at least 10 characters.</p>
    {mode === 'invalid' ? (
      <p className="auth-error">Reset link is missing or invalid. <Link href="/forgot-password">Request a new code</Link>.</p>
    ) : (
      <form onSubmit={submit}>
        {mode === 'code' && <label>Reset code<input value={code} readOnly /></label>}
        <label>New password<input type="password" name="password" minLength={10} maxLength={128} required autoComplete="new-password" /></label>
        <label>Confirm password<input type="password" name="confirmPassword" minLength={10} maxLength={128} required autoComplete="new-password" /></label>
        {error && <p className="auth-error">{error}</p>}{message && <p className="auth-muted">{message}</p>}
        <button disabled={busy}>{busy ? 'Updating…' : 'Update password'}</button>
      </form>
    )}
    <p className="auth-switch"><Link href="/login">Back to sign in</Link></p></section></main>;
}
