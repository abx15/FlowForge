'use client';

import { useEffect, useState } from 'react';

type State = 'checking' | 'signin' | 'ready' | 'accepting' | 'done' | 'missing';

export default function AcceptInvitationPage() {
  const [state, setState] = useState<State>('checking');
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [email, setEmail] = useState('');

  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get('token') ?? '';
    if (!value) { setState('missing'); return; }
    setToken(value);
    (async () => {
      try {
        const response = await fetch('/api/proxy/auth/me', { cache: 'no-store' });
        if (response.status === 401) { setState('signin'); return; }
        const me = await response.json();
        setEmail(me.email ?? '');
        setState('ready');
      } catch {
        setError('Could not reach FlowForge. Please try again in a moment.');
        setState('ready');
      }
    })();
  }, []);

  async function accept() {
    setState('accepting'); setError('');
    try {
      const response = await fetch('/api/proxy/workspaces/invitations/accept', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message ?? 'Could not accept this invitation.');
      setState('done');
      setTimeout(() => window.location.assign('/dashboard'), 1200);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not accept this invitation.');
      setState('ready');
    }
  }

  return (
    <main className="workflow-page credential-page">
      <header><a className="auth-brand" href="/"><img className="brand-img" src="/icon.png" alt="" /> FlowForge</a></header>
      <section>
        <p className="eyebrow">WORKSPACE INVITATION</p>
        <h1>Join a workspace</h1>
        {state === 'checking' && <p className="auth-muted">Checking your invitation…</p>}
        {state === 'missing' && <p className="auth-error">This invitation link is incomplete. Open the link from your invitation email again.</p>}
        {state === 'signin' && (
          <>
            <p className="auth-muted">Sign in with the email address that received this invitation, then open the invitation link again.</p>
            <div className="credential-actions"><a href="/login"><button type="button">Sign in</button></a><a href="/login?mode=register"><button type="button">Create account</button></a></div>
          </>
        )}
        {(state === 'ready' || state === 'accepting') && (
          <>
            <p className="auth-muted">{email ? <>You are signed in as <b>{email}</b>.</> : 'You are signed in.'} Accepting adds you to the workspace with the role you were invited as.</p>
            {error && <p className="auth-error">{error}</p>}
            <div className="credential-actions"><button onClick={accept} disabled={state === 'accepting'}>{state === 'accepting' ? 'Joining…' : 'Accept invitation'}</button><a href="/dashboard"><button type="button">Not now</button></a></div>
          </>
        )}
        {state === 'done' && <p className="auth-muted">You have joined the workspace. Redirecting to your dashboard…</p>}
      </section>
    </main>
  );
}
