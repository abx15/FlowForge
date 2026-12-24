'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useWorkspace } from '../../../lib/workspace-context';

type Template = { id: string; name: string; description: string; category: string; requiresCredential?: boolean };
type Credential = { id: string; name: string; provider: string };

export default function TemplatesPage() {
  const router = useRouter();
  const { workspace, workspaceId, loading: shellLoading } = useWorkspace();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [credentials, setCredentials] = useState<Credential[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [credentialIds, setCredentialIds] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (shellLoading) return;
    let alive = true;
    (async () => {
      try {
        if (!workspaceId) throw new Error('No workspace found.');
        const [templateResponse, credentialResponse] = await Promise.all([
          fetch('/api/proxy/workflow-templates', { headers: { 'x-workspace-id': workspaceId } }),
          fetch('/api/proxy/credentials', { headers: { 'x-workspace-id': workspaceId } }),
        ]);
        const templateData = await templateResponse.json();
        if (!templateResponse.ok) throw new Error(templateData.message ?? 'Could not load templates.');
        setTemplates(templateData);
        if (credentialResponse.ok) {
          const credentialData: Credential[] = await credentialResponse.json();
          const openai = credentialData.filter((item) => item.provider === 'openai');
          const firstOpenAI = openai[0];
          setCredentials(openai);
          if (firstOpenAI) setCredentialIds(Object.fromEntries(templateData.map((item: Template) => [item.id, firstOpenAI.id])));
        }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : 'Could not load templates.');
      }
    })();
    return () => { alive = false; };
  }, [router, workspaceId, shellLoading]);

  async function create(template: Template) {
    if (!workspace) return;
    setBusyId(template.id); setError('');
    try {
      const response = await fetch('/api/proxy/workflow-templates/' + template.id + '/create', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-workspace-id': workspace.id },
        body: JSON.stringify({
          name: names[template.id]?.trim() || template.name,
          ...(template.requiresCredential ? { credentialId: credentialIds[template.id] } : {}),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not create workflow from template.');
      router.push('/workflows/' + data.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create workflow.');
    } finally { setBusyId(''); }
  }

  return (
    <main className="workflow-page">
      <section>
        <p className="eyebrow">STARTER LIBRARY</p>
        <h1>Workflow templates</h1>
        <p className="auth-muted">Start with a validated graph and customize it in the visual editor.</p>
        {error && <p className="auth-error">{error}</p>}
        <div className="template-grid">
          {templates.map((template) => <article className="template-card" key={template.id}>
            <small>{template.category}</small>
            <h2>{template.name}</h2>
            <p>{template.description}</p>
            <label>Workflow name<input value={names[template.id] ?? template.name} onChange={(e) => setNames((current) => ({ ...current, [template.id]: e.target.value }))} maxLength={100} /></label>
            {template.requiresCredential && <label>OpenAI credential<select value={credentialIds[template.id] ?? ''} onChange={(e) => setCredentialIds((current) => ({ ...current, [template.id]: e.target.value }))}><option value="">Choose credential</option>{credentials.map((credential) => <option value={credential.id} key={credential.id}>{credential.name}</option>)}</select></label>}
            <button onClick={() => create(template)} disabled={busyId === template.id || (template.requiresCredential && !credentialIds[template.id])}>{busyId === template.id ? 'Creating…' : 'Use template →'}</button>
          </article>)}
        </div>
      </section>
    </main>
  );
}
