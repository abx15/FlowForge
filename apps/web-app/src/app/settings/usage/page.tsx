'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

type Workspace = { id: string; name: string; role: string };
type Usage = { monthStart: string; usedTokens: number; inputTokens: number; outputTokens: number; monthlyTokenLimit: number; remainingTokens: number | null; unlimited: boolean };

export default function UsageSettingsPage() {
  const router = useRouter();
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [limit, setLimit] = useState('0');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadUsage = useCallback(async (workspaceId: string) => {
    const response = await fetch('/api/proxy/workspaces/' + workspaceId + '/ai-usage', { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message ?? 'Could not load AI usage.');
    setUsage(data);
    setLimit(String(data.monthlyTokenLimit));
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const response = await fetch('/api/proxy/workspaces', { cache: 'no-store' });
        if (response.status === 401) { router.push('/login'); return; }
        const workspaces: Workspace[] = await response.json();
        if (!workspaces[0]) throw new Error('No workspace found.');
        if (!alive) return;
        setWorkspace(workspaces[0]);
        await loadUsage(workspaces[0].id);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : 'Could not load usage.');
      }
    })();
    return () => { alive = false; };
  }, [loadUsage, router]);

  async function saveLimit() {
    if (!workspace) return;
    const value = Number(limit);
    if (!Number.isInteger(value) || value < 0 || value > 10_000_000) { setError('Enter a whole number from 0 to 10,000,000.'); return; }
    setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch('/api/proxy/workspaces/' + workspace.id + '/ai-usage-limit', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ monthlyTokenLimit: value }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not save usage limit.');
      await loadUsage(workspace.id);
      setMessage('Monthly AI token budget updated.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update usage limit.');
    } finally { setBusy(false); }
  }

  const canManage = workspace?.role === 'OWNER' || workspace?.role === 'ADMIN';
  return (
    <main className="workflow-page credential-page">
      <header><a className="auth-brand" href="/dashboard"><img className="brand-img" src="/icon.png" alt="" /> FlowForge</a><a href="/dashboard">Overview</a></header>
      <section>
        <p className="eyebrow">WORKSPACE SETTINGS</p>
        <h1>AI usage & limits</h1>
        <p className="auth-muted">Monthly usage is calculated in UTC and aggregated from successful provider responses.</p>
        {error && <p className="auth-error">{error}</p>}
        {message && <p className="auth-muted">{message}</p>}
        {usage && <div className="usage-grid">
          <article><small>Tokens used this month</small><strong>{usage.usedTokens.toLocaleString()}</strong></article>
          <article><small>Input tokens</small><strong>{usage.inputTokens.toLocaleString()}</strong></article>
          <article><small>Output tokens</small><strong>{usage.outputTokens.toLocaleString()}</strong></article>
          <article><small>Remaining budget</small><strong>{usage.unlimited ? 'Unlimited' : usage.remainingTokens?.toLocaleString()}</strong></article>
        </div>}
        {canManage ? <div className="credential-form">
          <h2>Monthly workspace token limit</h2>
          <p className="auth-muted">Set 0 for unlimited. The worker blocks new AI requests when the estimated request would exceed the remaining budget.</p>
          <label>Monthly token limit<input type="number" min="0" max="10000000" step="1" value={limit} onChange={(e) => setLimit(e.target.value)} /></label>
          <button onClick={saveLimit} disabled={busy}>{busy ? 'Saving…' : 'Save token limit'}</button>
        </div> : <p className="auth-muted">Only workspace owners and admins can change the AI usage limit.</p>}
      </section>
    </main>
  );
}
