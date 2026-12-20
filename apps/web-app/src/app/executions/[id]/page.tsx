'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';

type Step = {
  id: string; nodeId: string; nodeType: string; stepOrder: number; attempt: number; status: string;
  input?: unknown; output?: unknown; error?: unknown; startedAt?: string | null; finishedAt?: string | null;
};
type Execution = {
  id: string; status: string; attemptCount: number; createdAt: string; startedAt?: string | null;
  finishedAt?: string | null; input?: unknown; output?: unknown; error?: unknown;
  workflowVersion: { version: number; workflow: { id: string; name: string } };
  steps: Step[];
};

export default function ExecutionDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [workspaceId, setWorkspaceId] = useState('');
  const [execution, setExecution] = useState<Execution | null>(null);
  const [error, setError] = useState('');
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    let alive = true;
    let poller: ReturnType<typeof setInterval> | undefined;
    (async () => {
      try {
        const ws = await fetch('/api/proxy/workspaces', { cache: 'no-store' });
        if (ws.status === 401) { router.push('/login'); return; }
        const workspaces = await ws.json();
        if (!workspaces[0]) throw new Error('No workspace found.');
        const wid = workspaces[0].id;
        if (!alive) return;
        setWorkspaceId(wid);
        const loadExecution = async () => {
          const response = await fetch('/api/proxy/executions/' + params.id, { headers: { 'x-workspace-id': wid }, cache: 'no-store' });
          const data = await response.json();
          if (!response.ok) throw new Error(data.message ?? 'Execution not found.');
          if (!alive) return;
          setExecution(data);
          if (!['QUEUED', 'RUNNING'].includes(data.status) && poller) clearInterval(poller);
        };
        await loadExecution();
        poller = setInterval(() => { void loadExecution().catch((e) => setError(e instanceof Error ? e.message : 'Unable to refresh execution.')); }, 2000);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : 'Unable to load execution.');
      }
    })();
    return () => { alive = false; if (poller) clearInterval(poller); };
  }, [params.id, router]);

  async function cancel() {
    if (!workspaceId || !execution) return;
    setCancelling(true); setError('');
    try {
      const response = await fetch('/api/proxy/executions/' + execution.id + '/cancel', { method: 'POST', headers: { 'x-workspace-id': workspaceId } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not cancel execution.');
      setExecution((current) => current ? { ...current, status: data.status === 'CANCELLED' ? 'CANCELLED' : current.status } : current);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to cancel execution.');
    } finally { setCancelling(false); }
  }

  return (
    <main className="workflow-page">
      <header><a className="auth-brand" href="/dashboard"><img className="brand-img" src="/icon.png" alt="" /> FlowForge</a><a href="/executions">All executions</a></header>
      <section>
        <p className="eyebrow">EXECUTION DETAILS</p>
        <h1>{execution?.workflowVersion.workflow.name ?? 'Execution'}</h1>
        {execution && <p className="auth-muted">Version {execution.workflowVersion.version} · Started {execution.startedAt ? new Date(execution.startedAt).toLocaleString() : '—'} · Attempt {execution.attemptCount}</p>}
        {error && <p className="auth-error">{error}</p>}
        {execution && <div className="execution-toolbar">
          <span className={`execution-status ${execution.status.toLowerCase()}`}>{execution.status}</span>
          {['QUEUED', 'RUNNING'].includes(execution.status) && <button onClick={cancel} disabled={cancelling}>{cancelling ? 'Cancelling…' : 'Cancel execution'}</button>}
        </div>}
        <h2 className="execution-section-title">Step timeline</h2>
        <div className="step-list">
          {execution?.steps.map((step) => <article className="step-card" key={step.id}>
            <div className="step-heading"><b>{step.stepOrder + 1}. {step.nodeType}</b><span className={`execution-status ${step.status.toLowerCase()}`}>{step.status}</span></div>
            <small>Node {step.nodeId} · Attempt {step.attempt}</small>
            {step.output !== undefined && step.output !== null && <pre>{JSON.stringify(step.output, null, 2)}</pre>}
            {step.error !== undefined && step.error !== null && <pre className="execution-error">{JSON.stringify(step.error, null, 2)}</pre>}
          </article>)}
          {execution && !execution.steps.length && <p className="auth-muted">No steps recorded yet.</p>}
        </div>
        {execution?.error !== undefined && execution.error !== null && <><h2 className="execution-section-title">Execution error</h2><pre className="execution-error">{JSON.stringify(execution.error, null, 2)}</pre></>}
        {execution?.output !== undefined && execution.output !== null && <><h2 className="execution-section-title">Final output</h2><pre>{JSON.stringify(execution.output, null, 2)}</pre></>}
      </section>
    </main>
  );
}
