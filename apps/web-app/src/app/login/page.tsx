'use client';
import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    const form = new FormData(event.currentTarget);
    const payload = mode === 'login'
      ? { email: form.get('email'), password: form.get('password') }
      : { email: form.get('email'), password: form.get('password'), name: form.get('name'), workspaceName: form.get('workspaceName') };
    try {
      const response = await fetch(`/api/auth/${mode}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Unable to sign in.');
      if (mode === 'register' && data.verificationRequired) {
        setNotice('Account created. Check your inbox and verify your email before signing in.');
        setMode('login');
        return;
      }
      router.push('/'); router.refresh();
    } catch (err) { setError(err instanceof Error ? err.message : 'Something went wrong.'); }
    finally { setBusy(false); }
  }
  return <main className="auth-shell"><section className="auth-card"><a className="auth-brand" href="/"> <span>F</span> FlowForge</a><p className="eyebrow">YOUR AUTOMATION WORKSPACE</p><h1>{mode === 'login' ? 'Welcome back.' : 'Create your workspace.'}</h1><p className="auth-muted">{mode === 'login' ? 'Sign in to pick up where you left off.' : 'One account. One place to make work flow.'}</p><form onSubmit={submit}>{mode === 'register' && <><label>Your name<input name="name" minLength={2} maxLength={80} required placeholder="Arun Kumar"/></label><label>Workspace name<input name="workspaceName" minLength={2} maxLength={80} required placeholder="My team"/></label></>}<label>Email address<input type="email" name="email" required placeholder="you@company.com" autoComplete="email"/></label><label>Password<input type="password" name="password" minLength={mode === 'register' ? 10 : 1} maxLength={128} required placeholder="At least 10 characters" autoComplete={mode === 'register' ? 'new-password' : 'current-password'}/></label>{error && <p className="auth-error">{error}</p>}{notice && <p className="auth-muted">{notice}</p>}<button disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}</button></form>{mode === 'login' && <p className="auth-switch"><a href="/forgot-password">Forgot password?</a></p>}<p className="auth-switch">{mode === 'login' ? 'New to FlowForge?' : 'Already have an account?'} <button type="button" onClick={()=>{setMode(mode === 'login' ? 'register' : 'login');setError('')}}>{mode === 'login' ? 'Create account' : 'Sign in'}</button></p></section></main>;
}
