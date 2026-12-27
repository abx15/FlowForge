'use client';

import { useEffect, useMemo, useState } from 'react';
import { useWorkspace } from '../../../../lib/workspace-context';

type Credential = { id: string; name: string; provider: string; updatedAt: string };

const integrations = [
  { id: 'slack', provider: 'slack', name: 'Slack', category: 'Messaging', node: 'Send Slack message', description: 'Send channel messages from workflow executions using a Slack bot token.', setup: 'Create a Slack app with chat:write, install it in your workspace, and invite it to the destination channel.' },
  { id: 'github', provider: 'github', name: 'GitHub', category: 'Developer tools', node: 'Repository dispatch', description: 'Trigger GitHub Actions workflows in repositories with structured event payloads.', setup: 'Create a fine-grained token scoped to the repository with Contents: Read and write.' },
  { id: 'google-sheets', provider: 'google_service_account', name: 'Google Sheets', category: 'Productivity', node: 'Append rows', description: 'Append validated rows to a spreadsheet through a Google service account.', setup: 'Enable Sheets API, create a service account, and share the spreadsheet with its email address.' },
  { id: 'gmail', provider: 'gmail_oauth', name: 'Gmail', category: 'Email', node: 'Send email', description: 'Send plain-text email using an OAuth refresh token with the gmail.send scope.', setup: 'Configure a Google OAuth client and authorize offline access with the gmail.send scope.' },
  { id: 'openai', provider: 'openai', name: 'OpenAI', category: 'AI', node: 'AI generate', description: 'Generate text with OpenAI models using encrypted workspace API credentials.', setup: 'Create an OpenAI API key and store it as an OpenAI credential.' },
] as const;

export default function IntegrationsPage() {
  const { workspace, workspaceId, loading: workspaceLoading } = useWorkspace();
  const [credentials, setCredentials] = useState<Credential[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (workspaceLoading || !workspaceId) return;
    let alive = true;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const response = await fetch('/api/proxy/credentials', {
          headers: { 'x-workspace-id': workspaceId },
          cache: 'no-store',
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message ?? 'Could not load connected integrations.');
        if (alive) setCredentials(data);
      } catch (cause) {
        if (alive) setError(cause instanceof Error ? cause.message : 'Could not load connected integrations.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [workspaceId, workspaceLoading]);

  const connected = useMemo(() => new Set(credentials.map((item) => item.provider)), [credentials]);
  const canManage = workspace?.role === 'OWNER' || workspace?.role === 'ADMIN';

  return (
    <main className="integration-page">
      <header className="integration-heading">
        <div><p className="eyebrow">WORKSPACE AUTOMATION</p><h1>Integrations</h1><p className="auth-muted">Connect the tools your workflows can use. Credentials are encrypted and never returned to the browser.</p></div>
        {canManage && <a className="dashboard-primary" href="/settings/credentials">Manage credentials</a>}
      </header>
      {error && <p className="auth-error">{error}</p>}
      <div className="integration-summary">
        <b>{loading ? 'Checking connections…' : `${integrations.filter((item) => connected.has(item.provider)).length} of ${integrations.length} connected`}</b>
        <span>{workspace?.name ?? 'Workspace'} · credentials are scoped to this workspace</span>
      </div>
      <section className="integration-grid">
        {integrations.map((item) => {
          const isConnected = connected.has(item.provider);
          const matches = credentials.filter((credential) => credential.provider === item.provider);
          return (
            <article className="integration-card" key={item.id}>
              <div className="integration-card-top">
                <div className="integration-mark">{item.name.slice(0, 1)}</div>
                <span className={isConnected ? 'integration-status connected' : 'integration-status'}>{loading ? 'Checking' : isConnected ? 'Connected' : 'Not connected'}</span>
              </div>
              <p className="integration-category">{item.category}</p>
              <h2>{item.name}</h2>
              <p>{item.description}</p>
              <div className="integration-node"><small>WORKFLOW NODE</small><b>{item.node}</b></div>
              <div className="integration-setup"><small>SETUP</small><span>{item.setup}</span></div>
              {matches.length > 0 && <div className="integration-credentials">{matches.map((credential) => <span key={credential.id}>{credential.name}</span>)}</div>}
              {canManage && <a href="/settings/credentials" className="integration-action">{isConnected ? 'Manage credentials' : 'Add credential'} <span>→</span></a>}
            </article>
          );
        })}
      </section>
      <p className="integration-footnote">A connected credential means the workspace has stored a credential for that provider. Provider permissions, token validity, and destination access are verified when a workflow runs.</p>
    </main>
  );
}
