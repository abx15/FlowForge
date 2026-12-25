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
  const [newEmail, setNewEmail] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [emailChangeSent, setEmailChangeSent] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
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

  const requestEmailChange = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run(async () => {
      await api('auth/change-email/request', { method: 'POST', body: JSON.stringify({ email: newEmail }) });
      setEmailChangeSent(true);
    }, `Verification code sent to ${newEmail}.`);
  };

  const resendEmailCode = () => void run(async () => {
    await api('auth/change-email/request', { method: 'POST', body: JSON.stringify({ email: newEmail }) });
  }, `Verification code re-sent to ${newEmail}.`);

  const confirmEmailChange = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run(async () => {
      const result = await api('auth/change-email/confirm', { method: 'POST', body: JSON.stringify({ email: newEmail, code: emailCode }) });
      setProfile((p) => (p ? { ...p, email: result.email } : p));
      setNewEmail(''); setEmailCode(''); setEmailChangeSent(false);
    }, 'Email address updated.');
  };

  const exportData = () => run(async () => {
    const data = await api('auth/me/export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `flowforge-data-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    URL.revokeObjectURL(url);
  }, 'Your data export has been downloaded.');

  const deleteAccount = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!window.confirm('Permanently delete your account? This cannot be undone.')) return;
    void run(async () => {
      await api('auth/me', { method: 'DELETE', body: JSON.stringify({ password: deletePassword }) });
      await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
      window.location.assign('/');
    }, 'Account deleted.');
  };

  async function signOut(everywhere: boolean) {
    setBusy(true);
    try { if (everywhere) await api('auth/logout-all', { method: 'POST' }); } catch { /* sign out locally anyway */ }
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    window.location.assign('/login');
  }

  return (
    <main className="workflow-page credential-page">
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

            <form className="credential-form" onSubmit={requestEmailChange}>
              <h2>Change email</h2>
              <label>New email<input type="email" value={newEmail} onChange={(e) => { setNewEmail(e.target.value); setEmailChangeSent(false); }} required /></label>
              {!emailChangeSent
                ? <div className="credential-actions"><button disabled={busy || !newEmail}>Send verification code</button></div>
                : (
                  <>
                    <label>Verification code<input value={emailCode} onChange={(e) => setEmailCode(e.target.value)} inputMode="numeric" minLength={6} maxLength={6} required /></label>
                    <div className="credential-actions">
                      <button disabled={busy || emailCode.length !== 6}>Confirm new email</button>
                      <button type="button" disabled={busy} onClick={resendEmailCode}>Resend code</button>
                    </div>
                  </>
                )}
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

            <div className="credential-actions">
              <button type="button" disabled={busy} onClick={exportData}>Download my data</button>
            </div>

            <h2 className="execution-section-title">Danger zone</h2>
            <form className="credential-form" onSubmit={deleteAccount}>
              <h2>Delete account</h2>
              <p className="auth-muted">Permanently deletes your account, sessions and any workspaces you solely own. Workspaces with other members must be handed over first.</p>
              <label>Password<input type="password" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} autoComplete="current-password" required /></label>
              <div className="credential-actions"><button disabled={busy || !deletePassword}>Delete my account</button></div>
            </form>
          </>
        )}
      </section>
    </main>
  );
}
