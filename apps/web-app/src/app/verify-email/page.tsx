'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';

export default function VerifyEmailPage() {
  const [message, setMessage] = useState('Verifying your email…');
  const [error, setError] = useState('');
  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('token');
    if (!token) { setError('Verification token is missing.'); setMessage(''); return; }
    fetch('/api/auth/verify-email', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) })
      .then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.message ?? 'Verification failed.'); setMessage('Your email has been verified.'); })
      .catch(e => { setError(e instanceof Error ? e.message : 'Verification failed.'); setMessage(''); });
  }, []);
  return <main className="auth-shell"><section className="auth-card"><a className="auth-brand" href="/"><img className="brand-img" src="/icon.png" alt="" /> FlowForge</a><p className="eyebrow">EMAIL VERIFICATION</p><h1>{error?'Link unavailable.':'Confirming your email.'}</h1>{message&&<p className="auth-muted">{message}</p>}{error&&<p className="auth-error">{error}</p>}<Link className="primary-link" href="/login">Continue to sign in</Link></section></main>;
}
