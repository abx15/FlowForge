'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

type AuthMode = 'login' | 'register';

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>('login');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [apiStatus, setApiStatus] = useState<'connecting' | 'ready' | 'waking'>('connecting');
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => { if (new URLSearchParams(window.location.search).get('mode') === 'register') setMode('register'); }, []);
  useEffect(() => {
    let active = true;
    fetch('/api/warmup', { cache: 'no-store' })
      .then((response) => { if (active) setApiStatus(response.ok ? 'ready' : 'waking'); })
      .catch(() => { if (active) setApiStatus('waking'); });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    const form = new FormData(event.currentTarget);
    const payload = mode === 'login'
      ? { email: form.get('email'), password: form.get('password') }
      : { email: form.get('email'), password: form.get('password'), name: form.get('name'), workspaceName: form.get('workspaceName') };

    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message ?? 'We couldn’t complete that request. Please try again.');

      if (mode === 'register' && data.verificationRequired) {
        setNotice('Your account is created. Check your email for the 6-digit verification code before signing in.');
        setMode('login');
        router.replace('/login');
        return;
      }
      router.replace('/dashboard');
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  function changeMode(next: AuthMode) {
    setMode(next);
    setError('');
    setNotice('');
    setShowPassword(false);
    router.replace(next === 'register' ? '/login?mode=register' : '/login');
  }

  return (
    <main className="auth-experience">
      <section className="auth-story">
        <a className="auth-story-brand" href="/"><img className="brand-logo" src="/logo.png" alt="FlowForge" /></a>
        <div className="auth-story-content">
          <p className="auth-story-kicker"><i /> THE WORKFLOW PLATFORM</p>
          <h1>Less busywork.<br /><em>More momentum.</em></h1>
          <p className="auth-story-description">Bring your tools, teams, and everyday processes together. Build workflows that move work forward while you focus on what matters.</p>
          <div className="auth-story-points"><span><b>01</b> Design visually</span><span><b>02</b> Automate confidently</span><span><b>03</b> See every step</span></div>
          <div className="auth-story-art"><div className="auth-art-glow" /><div className="auth-art-line" /><div className="auth-art-node auth-art-one"><span>◉</span><div><b>New event</b><small>Trigger</small></div><i>01</i></div><div className="auth-art-node auth-art-two"><span>✳</span><div><b>Process data</b><small>Action</small></div><i>02</i></div><div className="auth-art-node auth-art-three"><span>✓</span><div><b>Work completed</b><small>Success</small></div><i>03</i></div><div className="auth-art-chip">FLOW IN PROGRESS <b>●</b></div></div>
        </div>
        <div className="auth-story-footer"><span>FlowForge © 2026</span><span>Thoughtful automation, built for teams.</span></div>
      </section>

      <section className="auth-panel">
        <div className="auth-panel-top"><span>Already have a workspace?</span><button type="button" onClick={() => changeMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? 'Create account' : 'Sign in'} <span>↗</span></button></div>
        <div className="auth-form-wrap">
          <div className="auth-mobile-brand"><img className="brand-img" src="/icon.png" alt="" /> FlowForge</div>
          <p className="auth-eyebrow">{mode === 'login' ? 'WELCOME BACK' : 'GET STARTED'}</p>
          <h2>{mode === 'login' ? 'Sign in to FlowForge' : 'Create your workspace'}</h2>
          <p className="auth-subtitle">{mode === 'login' ? 'Pick up where you left off. Your workflows are waiting.' : 'Set up your account and bring your first workflow to life.'}</p>
          <p className="auth-legal" role="status" aria-live="polite">{apiStatus === 'connecting' ? 'Connecting to FlowForge services…' : apiStatus === 'ready' ? 'Services are ready.' : 'The server is waking up. You can still sign in; this may take a little longer.'}</p>

          <form className="auth-form" onSubmit={submit}>
            {mode === 'register' && <><label>Your name<input name="name" minLength={2} maxLength={80} required placeholder="Arun Kumar" autoComplete="name" /></label><label>Workspace name<input name="workspaceName" minLength={2} maxLength={80} required placeholder="Your team or company" autoComplete="organization" /></label></>}
            <label>Email address<input type="email" name="email" required placeholder="you@company.com" autoComplete="email" /></label>
            <label>Password<span className="password-field"><input type={showPassword ? 'text' : 'password'} name="password" minLength={mode === 'register' ? 10 : 1} maxLength={128} required placeholder={mode === 'register' ? 'At least 10 characters' : 'Enter your password'} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} /><button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? 'Hide' : 'Show'}</button></span></label>
            {mode === 'login' && <div className="auth-forgot"><a href="/forgot-password">Forgot password?</a></div>}
            {error && <p className="auth-message auth-message-error" role="alert">{error}</p>}
            {notice && <p className="auth-message auth-message-success" role="status">{notice}</p>}
            <button className="auth-submit" disabled={busy}>{busy ? <><span className="auth-spinner" /> Please wait…</> : mode === 'login' ? 'Sign in securely' : 'Create your account'} <span>→</span></button>
          </form>
          <div className="auth-divider"><span>OR</span></div>
          <p className="auth-switch">{mode === 'login' ? 'New to FlowForge?' : 'Already have an account?'} <button type="button" onClick={() => changeMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? 'Create an account' : 'Sign in instead'}</button></p>
          <p className="auth-legal">By continuing, you agree to use FlowForge responsibly and keep your account credentials secure.</p>
        </div>
        <div className="auth-panel-footer"><span>Secure access</span><span>·</span><span>Private by design</span><span>·</span><span>Built for better work</span></div>
      </section>
    </main>
  );
}
