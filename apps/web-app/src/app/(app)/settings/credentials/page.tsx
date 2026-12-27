'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useWorkspace } from '../../../../lib/workspace-context';

type Credential = { id: string; name: string; provider: string; createdAt: string; updatedAt: string };

export default function CredentialsPage() {
  const router = useRouter();
  const { workspace, workspaceId, loading: shellLoading } = useWorkspace();
  const [items, setItems] = useState<Credential[]>([]);
  const [name, setName] = useState('');
  const [provider, setProvider] = useState('openai');
  const [secret, setSecret] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async (workspaceId: string) => {
    const response = await fetch('/api/proxy/credentials', { headers: { 'x-workspace-id': workspaceId }, cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message ?? 'Could not load credentials.');
    setItems(data);
  }, []);

  useEffect(() => {
    if (shellLoading) return;
    let alive = true;
    (async () => {
      setLoading(true);
      try {
        if (!workspaceId) throw new Error('No workspace found.');
        await load(workspaceId);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : 'Unable to load credentials.');
      } finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, [load, router, workspaceId, shellLoading]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspace) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch(editing ? '/api/proxy/credentials/' + editing : '/api/proxy/credentials', {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'content-type': 'application/json', 'x-workspace-id': workspace.id },
        body: JSON.stringify({ name, provider, ...(secret ? { secret } : {}) }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not save credential.');
      await load(workspace.id);
      setName(''); setSecret(''); setEditing(null);
      setMessage(editing ? 'Credential updated.' : 'Credential stored securely.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save credential.');
    } finally { setBusy(false); }
  }

  function beginRotate(item: Credential) {
    setEditing(item.id); setName(item.name); setProvider(item.provider); setSecret('');
    setMessage('Enter a new secret to rotate this credential. Leave it blank to keep the current secret.');
  }

  async function remove(id: string) {
    if (!workspace) return;
    setError(''); setMessage('');
    try {
      const response = await fetch('/api/proxy/credentials/' + id, { method: 'DELETE', headers: { 'x-workspace-id': workspace.id } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not delete credential.');
      setItems((current) => current.filter((item) => item.id !== id));
      setMessage('Credential deleted.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete credential.');
    }
  }

  const canManage = workspace?.role === 'OWNER' || workspace?.role === 'ADMIN';
  return (
    <main className="workflow-page credential-page">
      <section>
        <p className="eyebrow">WORKSPACE SETTINGS</p>
        <h1>Credential vault</h1>
        <p className="auth-muted">Encrypted API credentials for AI providers and connected services.</p>
        <div className="credential-warning">Secrets are encrypted at rest and never returned by the API. Only workspace owners and admins can manage them. Rotating replaces the stored secret.</div>
        {error && <p className="auth-error">{error}</p>}
        {message && <p className="auth-muted">{message}</p>}
        {loading ? <p className="auth-muted">Loading credentials…</p> : !canManage ? <p className="auth-error">Only workspace owners and admins can manage credentials.</p> : (
          <>
            <form className="credential-form" onSubmit={submit}>
              <h2>{editing ? 'Rotate credential' : 'Add credential'}</h2>
              <label>Name<input value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={80} required placeholder="Production OpenAI" /></label>
              <label>Provider<select value={provider} onChange={(e) => setProvider(e.target.value)}><option value="openai">OpenAI</option><option value="gemini">Google Gemini</option><option value="anthropic">Anthropic</option><option value="slack">Slack Bot Token</option><option value="github">GitHub Fine-grained Token</option><option value="google_service_account">Google Service Account JSON</option><option value="gmail_oauth">Gmail OAuth JSON</option><option value="custom">Custom</option></select></label>
              {['google_service_account', 'gmail_oauth'].includes(provider) ? (
                <label>{provider === 'gmail_oauth' ? 'Gmail OAuth JSON' : 'Service account JSON'}<textarea value={secret} onChange={(e) => setSecret(e.target.value)} maxLength={10000} required={!editing} rows={8} placeholder={editing ? 'Paste replacement service-account JSON, or leave blank to keep current secret' : 'Paste the complete Google service-account JSON key'} /></label>
              ) : (
                <label>Secret<input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} minLength={editing ? 0 : 8} maxLength={10000} required={!editing} autoComplete="new-password" placeholder={editing ? 'Leave blank to keep existing secret' : 'Paste API key or secret'} /></label>
              )}
              <div className="credential-actions"><button disabled={busy}>{busy ? 'Saving…' : editing ? 'Update credential' : 'Save credential'}</button>{editing && <button type="button" onClick={() => { setEditing(null); setName(''); setSecret(''); }}>Cancel</button>}</div>
            </form>
            <h2 className="execution-section-title">Stored credentials</h2>
            <div className="credential-list">
              {items.map((item) => <article className="credential-row" key={item.id}>
                <span><b>{item.name}</b><small>{item.provider} · Updated {new Date(item.updatedAt).toLocaleString()}</small></span>
                <div><button onClick={() => beginRotate(item)}>Rotate</button><button onClick={() => remove(item.id)}>Delete</button></div>
              </article>)}
              {!items.length && <p className="auth-muted">No credentials stored yet.</p>}
            </div>
          </>
        )}
      </section>
    </main>
  );
}
