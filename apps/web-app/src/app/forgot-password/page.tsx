'use client';
import { FormEvent, useState } from 'react';
import Link from 'next/link';

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<'email' | 'reset'>('email');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function sendCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    const formEmail = String(new FormData(event.currentTarget).get('email') ?? '');
    setEmail(formEmail);
    try {
      const response = await fetch('/api/auth/forgot-password', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: formEmail }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not send a reset code.');
      setMessage(data.message ?? 'If the account exists, a reset code will be sent.');
      setStep('reset');
    } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong.'); }
    finally { setBusy(false); }
  }

  async function resetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    const form = new FormData(event.currentTarget);
    const code = String(form.get('code') ?? '');
    const password = String(form.get('password') ?? '');
    const confirm = String(form.get('confirmPassword') ?? '');
    if (password !== confirm) { setError('Passwords do not match.'); setBusy(false); return; }
    try {
      const response = await fetch('/api/auth/reset-password/code', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, code, password }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not reset password.');
      setMessage(data.message ?? 'Password updated. You can sign in now.');
      setStep('email');
    } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong.'); }
    finally { setBusy(false); }
  }

  if (step === 'reset') {
    return <main className="auth-shell"><section className="auth-card"><a className="auth-brand" href="/"><img className="brand-img" src="/icon.png" alt="" /> FlowForge</a><p className="auth-eyebrow">ACCOUNT RECOVERY</p><h1>Enter your reset code.</h1><p className="auth-muted">We sent a 6-digit code to <strong>{email}</strong>. It expires in 10 minutes.</p><form onSubmit={resetPassword}><label>Reset code<input inputMode="numeric" pattern="[0-9]{6}" maxLength={6} name="code" required placeholder="6-digit code" /></label><label>New password<input type="password" name="password" minLength={10} maxLength={128} required autoComplete="new-password" /></label><label>Confirm password<input type="password" name="confirmPassword" minLength={10} maxLength={128} required autoComplete="new-password" /></label>{error && <p className="auth-error">{error}</p>}{message && <p className="auth-muted">{message}</p>}<button disabled={busy}>{busy ? 'Updating…' : 'Update password'}</button></form><p className="auth-switch"><button type="button" onClick={() => { setStep('email'); setMessage(''); setError(''); }}>Use a different email</button></p><p className="auth-switch"><Link href="/login">Back to sign in</Link></p></section></main>;
  }

  return <main className="auth-shell"><section className="auth-card"><a className="auth-brand" href="/"><img className="brand-img" src="/icon.png" alt="" /> FlowForge</a><p className="auth-eyebrow">ACCOUNT RECOVERY</p><h1>Reset your password.</h1><p className="auth-muted">Enter your account email and we'll send a 6-digit reset code if it exists.</p><form onSubmit={sendCode}><label>Email address<input type="email" name="email" autoComplete="email" required placeholder="you@company.com" /></label>{error && <p className="auth-error">{error}</p>}{message && <p className="auth-muted">{message}</p>}<button disabled={busy}>{busy ? 'Sending…' : 'Send reset code'}</button></form><p className="auth-switch"><Link href="/login">Back to sign in</Link></p></section></main>;
}
