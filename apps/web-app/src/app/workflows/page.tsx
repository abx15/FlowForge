'use client';

import { useEffect, useMemo, useState } from 'react';

type Workflow = { id: string; name: string; description?: string | null; status: 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'ARCHIVED' | string; updatedAt: string };
type Workspace = { id: string; name: string; role: string };

export default function WorkflowsPage() {
  const [items, setItems] = useState<Workflow[]>([]);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState('');

  const canEdit = workspace?.role !== 'VIEWER';
  const canDelete = workspace?.role === 'OWNER' || workspace?.role === 'ADMIN';

  async function loadWorkflows(workspaceId: string) {
    const response = await fetch('/api/proxy/workflows', { headers: { 'x-workspace-id': workspaceId }, cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message ?? 'Could not load workflows.');
    setItems(data);
  }

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetch('/api/proxy/workspaces');
        if (response.status === 401) { location.href = '/login'; return; }
        const workspaces: Workspace[] = await response.json();
        const firstWorkspace = workspaces[0];
        if (!firstWorkspace) throw new Error('No workspace is assigned to this account.');
        if (!active) return;
        setWorkspace(firstWorkspace);
        await loadWorkflows(firstWorkspace.id);
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'Unable to load workflows.');
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, []);

  const filteredItems = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return items.filter((item) => (statusFilter === 'ALL' || item.status === statusFilter) && (!normalized || item.name.toLowerCase().includes(normalized) || (item.description ?? '').toLowerCase().includes(normalized)));
  }, [items, query, statusFilter]);

  async function create() {
    if (!workspace || name.trim().length < 2) return;
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/proxy/workflows', { method: 'POST', headers: { 'content-type': 'application/json', 'x-workspace-id': workspace.id }, body: JSON.stringify({ name: name.trim() }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not create workflow.');
      setItems((current) => [data, ...current]); setName('');
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not create workflow.'); }
    finally { setBusy(false); }
  }

  async function lifecycleAction(item: Workflow, action: 'pause' | 'publish' | 'archive') {
    if (!workspace) return;
    const label = action === 'publish' ? 'resume' : action;
    if (!window.confirm('Are you sure you want to ' + label + ' “' + item.name + '”?')) return;
    setActionId(item.id); setError('');
    try {
      const response = await fetch('/api/proxy/workflows/' + item.id + '/' + action, { method: 'POST', headers: { 'x-workspace-id': workspace.id } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not ' + action + ' workflow.');
      const status = action === 'pause' ? 'PAUSED' : action === 'publish' ? 'ACTIVE' : 'ARCHIVED';
      setItems((current) => current.map((workflow) => workflow.id === item.id ? { ...workflow, status } : workflow));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not ' + action + ' workflow.'); }
    finally { setActionId(''); }
  }

  async function duplicate(item: Workflow) {
    if (!workspace) return;
    setActionId(item.id); setError('');
    try {
      const response = await fetch('/api/proxy/workflows/' + item.id + '/duplicate', { method: 'POST', headers: { 'x-workspace-id': workspace.id } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not duplicate workflow.');
      setItems((current) => [data, ...current]);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not duplicate workflow.'); }
    finally { setActionId(''); }
  }

  async function deletePermanently(item: Workflow) {
    if (!workspace) return;
    if (!window.confirm('Permanently delete “' + item.name + '” and its run history? This cannot be undone.')) return;
    setActionId(item.id); setError('');
    try {
      const response = await fetch('/api/proxy/workflows/' + item.id, { method: 'DELETE', headers: { 'x-workspace-id': workspace.id } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not delete workflow.');
      setItems((current) => current.filter((workflow) => workflow.id !== item.id));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not delete workflow.'); }
    finally { setActionId(''); }
  }

  return (
    <main className="workflow-page">
      <header><a className="auth-brand" href="/dashboard"><img className="brand-img" src="/icon.png" alt="" /> FlowForge</a><a href="/dashboard">Overview</a></header>
      <section>
        <p className="eyebrow">AUTOMATION</p><h1>Your workflows</h1>
        <p className="auth-muted">Create and manage automations in {workspace?.name ?? 'your workspace'}.</p>
        {canEdit ? <div className="create-row"><input value={name} onChange={(event) => setName(event.target.value)} placeholder="Name your workflow" maxLength={100} /><button onClick={create} disabled={busy || name.trim().length < 2}>{busy ? 'Creating…' : '＋ Create workflow'}</button></div> : <p className="auth-muted">You have view-only access to this workspace.</p>}
        <div className="workflow-filters"><input aria-label="Search workflows" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by name or description" /><select aria-label="Filter by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="ALL">All statuses</option><option value="DRAFT">Draft</option><option value="ACTIVE">Active</option><option value="PAUSED">Paused</option><option value="ARCHIVED">Archived</option></select></div>
        {error && <p className="auth-error" role="alert">{error}</p>}
        <div className="workflow-list">
          {filteredItems.map((item) => <article key={item.id}>
            <div className="workflow-summary"><strong>{item.name}</strong><small>{item.description || 'No description'}</small><small>Updated {new Date(item.updatedAt).toLocaleString()}</small></div>
            <span className={'workflow-status status-' + item.status.toLowerCase()}>{item.status}</span>
            <div className="workflow-row-actions"><a href={'/workflows/' + item.id}>Open editor →</a>
              {canEdit && <button className="workflow-secondary" disabled={actionId === item.id} onClick={() => duplicate(item)}>Duplicate</button>}
              {canEdit && item.status === 'ACTIVE' && <button className="workflow-secondary" disabled={actionId === item.id} onClick={() => lifecycleAction(item, 'pause')}>Pause</button>}
              {canEdit && item.status === 'PAUSED' && <button className="workflow-secondary" disabled={actionId === item.id} onClick={() => lifecycleAction(item, 'publish')}>Resume</button>}
              {canEdit && item.status !== 'ARCHIVED' && <button className="workflow-danger" disabled={actionId === item.id} onClick={() => lifecycleAction(item, 'archive')}>Archive</button>}
              {canDelete && item.status === 'ARCHIVED' && <button className="workflow-danger" disabled={actionId === item.id} onClick={() => deletePermanently(item)}>Delete permanently</button>}
            </div>
          </article>)}
          {!loading && !filteredItems.length && !error && <p className="auth-muted">{items.length ? 'No workflows match these filters.' : 'No workflows yet. Create your first one above.'}</p>}
          {loading && <p className="auth-muted">Loading workflows…</p>}
        </div>
      </section>
    </main>
  );
}
