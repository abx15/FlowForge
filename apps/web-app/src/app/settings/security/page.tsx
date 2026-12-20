'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

type Profile = { id: string; email: string; name: string | null; emailVerified: boolean };
type Session = { id: string; userAgent?: string | null; ipAddress?: string | null; createdAt: string; expiresAt: string; current: boolean };

function describeDevice(userAgent?: string | null) {
  if (!userAgent) return 'Unknown device';
  const browser = /Edg\//.test(userAgent) ? 'Edge' : /Chrome\//.test(userAgent) ? 'Chrome' : /Firefox\//.test(userAgent) ? 'Firefox' : /Safari\//.test(userAgent) ? 'Safari' : 'Browser';
  const os = /Windows/.test(userAgent) ? 'Windows' : /Android/.test(userAgent) ? 'Android' : /iPhone|iPad/.test(userAgent) ? 'iOS' : /Mac OS/.test(userAgent) ? 'macOS' : /Linux/.test(userAgent) ? 'Linux' : '';
  return os ? `${browser} on ${os}` : browser;
}

export default function SecurityPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [name, setName] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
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
    if (response.status === 401 && path !== 'auth/change-password') { router.push('/login'); throw new Error('Please sign in again.'); }
    if (!response.ok) throw new Error(data.message ?? 'Request failed.');
    return data;
  }, [router]);

  const loadSessions = useCallback(async () => setSessions(await api('auth/sessions')), [api]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const me: Profile = await api('auth/me');
        if (!alive) return;
        setProfile(me); setName(me.name ?? '');
        await loadSessions();
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : 'Unable to load your account.');
      } finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, [api, loadSessions]);

  async function run(action: () => Promise<void>, success: string) {
    setBusy(true); setError(''); setMessage('');
    try { await action(); setMessage(success); } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong.'); } finally { setBusy(false); }
  }

  const saveProfile = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run(async () => { setProfile(await api('auth/me', { method: 'PATCH', body: JSON.stringify({ name }) })); }, 'Profile updated.');
  };

  const changePassword = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (newPassword !== confirmPassword) { setError('The new passwords do not match.'); setMessage(''); return; }
    void run(async () => {
      await api('auth/change-password', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) });
      setCurrentPassword(''); setNewPassword(''); setConfirmPassword('');
      await loadSessions();
    }, 'Password changed. Your other devices have been signed out.');
  };

  const revoke = (session: Session) => run(async () => {
    await api('auth/sessions/' + session.id, { method: 'DELETE' });
    await loadSessions();
  }, 'Session signed out.');

  const resendVerification = () => profile && run(async () => {
    await api('auth/resend-verification', { method: 'POST', body: JSON.stringify({ email: profile.email }) });
  }, 'If your email still needs verification, a new link is on its way.');

  async function signOut(everywhere: boolean) {
    setBusy(true);
    try { if (everywhere) await api('auth/logout-all', { method: 'POST' }); } catch { /* sign out locally anyway */ }
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    window.location.assign('/login');
  }

  return (
    <main className="workflow-page credential-page">
      <header><a className="auth-brand" href="/dashboard"><img className="brand-img" src="/icon.png" alt="" /> FlowForge</a><a href="/dashboard">Overview</a></header>
      <section>
        <p className="eyebrow">ACCOUNT</p>
        <h1>Profile &amp; security</h1>
        <p className="auth-muted">Manage your profile, password and the devices that are signed in to FlowForge.</p>
        {error && <p className="auth-error">{error}</p>}
        {message && <p className="auth-muted">{message}</p>}
        {loading ? <p className="auth-muted">Loading your account…</p> : !profile ? null : (
          <>
            <form className="credential-form" onSubmit={saveProfile}>
              <h2>Profile</h2>
              <label>Email<input value={profile.email} disabled readOnly /></label>
              <label>Name<input value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={80} required /></label>
              {!profile.emailVerified && <p className="auth-muted">Your email is not verified yet. <button type="button" disabled={busy} onClick={resendVerification}>Resend verification email</button></p>}
              <div className="credential-actions"><button disabled={busy || name.trim() === (profile.name ?? '')}>Save profile</button></div>
            </form>

            <form className="credential-form" onSubmit={changePassword}>
              <h2>Change password</h2>
              <label>Current password<input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} autoComplete="current-password" required /></label>
              <label>New password (min 10 characters)<input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} minLength={10} maxLength={128} autoComplete="new-password" required /></label>
              <label>Confirm new password<input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} minLength={10} maxLength={128} autoComplete="new-password" required /></label>
              <div className="credential-actions"><button disabled={busy}>{busy ? 'Saving…' : 'Update password'}</button></div>
            </form>

            <h2 className="execution-section-title">Active sessions ({sessions.length})</h2>
            <div className="credential-list">
              {sessions.map((session) => (
                <article className="credential-row" key={session.id}>
                  <span><b>{describeDevice(session.userAgent)}{session.current ? ' · this device' : ''}</b><small>{session.ipAddress ?? 'Unknown IP'} · signed in {new Date(session.createdAt).toLocaleString()}</small></span>
                  <div>{!session.current && <button disabled={busy} onClick={() => revoke(session)}>Sign out</button>}</div>
                </article>
              ))}
              {!sessions.length && <p className="auth-muted">No active sessions.</p>}
            </div>

            <div className="credential-actions">
              <button disabled={busy} onClick={() => signOut(false)}>Sign out</button>
              <button disabled={busy} onClick={() => window.confirm('Sign out of FlowForge on every device?') && signOut(true)}>Sign out everywhere</button>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
