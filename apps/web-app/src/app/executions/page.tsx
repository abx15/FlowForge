'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

type Execution = {
  id: string;
  status: string;
  createdAt: string;
  startedAt?: string | null;
  finishedAt?: string | null;
  workflowVersion: { version: number; workflow: { id: string; name: string } };
};
type Workspace = { id: string; name: string };

export default function ExecutionsPage() {
  const router = useRouter();
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [items, setItems] = useState<Execution[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (workspaceId: string) => {
    setError('');
    const response = await fetch('/api/proxy/executions?take=50', { headers: { 'x-workspace-id': workspaceId }, cache: 'no-store' });
    if (response.status === 401) { router.push('/login'); return; }
    const data = await response.json();
    if (!response.ok) throw new Error(data.message ?? 'Could not load execution history.');
    setItems(data.items ?? []);
  }, [router]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const response = await fetch('/api/proxy/workspaces', { cache: 'no-store' });
        if (response.status === 401) { router.push('/login'); return; }
        const workspaces: Workspace[] = await response.json();
        if (!workspaces[0]) throw new Error('No workspace is assigned to this account.');
        if (!alive) return;
        setWorkspace(workspaces[0]);
        await load(workspaces[0].id);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : 'Unable to load executions.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [load, router]);

  return (
    <main className="workflow-page">
      <header><a className="auth-brand" href="/dashboard"><img className="brand-img" src="/icon.png" alt="" /> FlowForge</a><a href="/dashboard">Overview</a></header>
      <section>
        <p className="eyebrow">OBSERVABILITY</p>
        <h1>Execution history</h1>
        <p className="auth-muted">Runs in {workspace?.name ?? 'your workspace'} with status and version details.</p>
        <div className="execution-toolbar"><button onClick={() => workspace && load(workspace.id)}>Refresh</button><a href="/workflows">Manage workflows</a></div>
        {error && <p className="auth-error">{error}</p>}
        {loading ? <p className="auth-muted">Loading execution history…</p> : (
          <div className="execution-list">
            {items.map((item) => <a className="execution-row" href={`/executions/${item.id}`} key={item.id}>
              <span><b>{item.workflowVersion.workflow.name}</b><small>Version {item.workflowVersion.version} · {new Date(item.createdAt).toLocaleString()}</small></span>
              <span className={`execution-status ${item.status.toLowerCase()}`}>{item.status}</span>
              <span className="execution-open">Details →</span>
            </a>)}
            {!items.length && <p className="auth-muted">No executions yet. Run a workflow to see its history here.</p>}
          </div>
        )}
      </section>
    </main>
  );
}
