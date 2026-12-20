'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

type Role = 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER';
type Workspace = { id: string; name: string; role: Role };
type Member = { id: string; role: Role; createdAt: string; user: { id: string; name: string | null; email: string } };
type Invitation = { id: string; email: string; role: Role; createdAt: string; expiresAt: string };

const ROLE_HELP: Record<Role, string> = {
  OWNER: 'Full control, billing and deletion',
  ADMIN: 'Manage members and credentials',
  MEMBER: 'Create, edit and run workflows',
  VIEWER: 'Read-only access',
};

export default function TeamPage() {
  const router = useRouter();
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [me, setMe] = useState<{ id: string } | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'ADMIN' | 'MEMBER' | 'VIEWER'>('MEMBER');
  const [workspaceName, setWorkspaceName] = useState('');
  const [confirmName, setConfirmName] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const canManage = workspace?.role === 'OWNER' || workspace?.role === 'ADMIN';
  const isOwner = workspace?.role === 'OWNER';

  const api = useCallback(async (path: string, init: RequestInit = {}) => {
    const response = await fetch('/api/proxy/' + path, {
      cache: 'no-store', ...init,
      headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) { router.push('/login'); throw new Error('Please sign in again.'); }
    if (!response.ok) throw new Error(data.message ?? 'Request failed.');
    return data;
  }, [router]);

  const loadTeam = useCallback(async (ws: Workspace) => {
    setMembers(await api(`workspaces/${ws.id}/members`));
    setInvitations(ws.role === 'OWNER' || ws.role === 'ADMIN' ? await api(`workspaces/${ws.id}/invitations`) : []);
  }, [api]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [workspaces, profile] = await Promise.all([api('workspaces') as Promise<Workspace[]>, api('auth/me')]);
        if (!workspaces[0]) throw new Error('No workspace found.');
        if (!alive) return;
        setWorkspace(workspaces[0]); setWorkspaceName(workspaces[0].name); setMe(profile);
        await loadTeam(workspaces[0]);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : 'Unable to load your team.');
      } finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, [api, loadTeam]);

  async function run(action: () => Promise<void>, success: string) {
    setBusy(true); setError(''); setMessage('');
    try { await action(); setMessage(success); } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong.'); } finally { setBusy(false); }
  }

  const invite = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!workspace) return;
    void run(async () => {
      await api(`workspaces/${workspace.id}/invitations`, { method: 'POST', body: JSON.stringify({ email, role }) });
      setEmail(''); await loadTeam(workspace);
    }, 'Invitation sent. It stays valid for 7 days.');
  };
  const changeRole = (member: Member, next: 'ADMIN' | 'MEMBER' | 'VIEWER') => workspace && run(async () => {
    await api(`workspaces/${workspace.id}/members/${member.id}`, { method: 'PATCH', body: JSON.stringify({ role: next }) });
    await loadTeam(workspace);
  }, 'Role updated.');
  const removeMember = (member: Member) => workspace && window.confirm(`Remove ${member.user.email} from ${workspace.name}?`) && run(async () => {
    await api(`workspaces/${workspace.id}/members/${member.id}`, { method: 'DELETE' });
    await loadTeam(workspace);
  }, 'Member removed.');
  const revoke = (invitation: Invitation) => workspace && run(async () => {
    await api(`workspaces/${workspace.id}/invitations/${invitation.id}`, { method: 'DELETE' });
    await loadTeam(workspace);
  }, 'Invitation revoked.');
  const rename = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!workspace) return;
    void run(async () => {
      const updated = await api(`workspaces/${workspace.id}`, { method: 'PATCH', body: JSON.stringify({ name: workspaceName }) });
      setWorkspace({ ...workspace, name: updated.name });
    }, 'Workspace renamed.');
  };
  const leave = () => workspace && window.confirm(`Leave ${workspace.name}? You will lose access to its workflows.`) && run(async () => {
    await api(`workspaces/${workspace.id}/leave`, { method: 'POST' });
    window.location.assign('/dashboard');
  }, 'You left the workspace.');
  const deleteWorkspace = () => workspace && run(async () => {
    await api(`workspaces/${workspace.id}?confirmName=${encodeURIComponent(confirmName)}`, { method: 'DELETE' });
    window.location.assign('/dashboard');
  }, 'Workspace deleted.');

  return (
    <main className="workflow-page credential-page">
      <header><a className="auth-brand" href="/dashboard"><img className="brand-img" src="/icon.png" alt="" /> FlowForge</a><a href="/dashboard">Overview</a></header>
      <section>
        <p className="eyebrow">WORKSPACE SETTINGS</p>
        <h1>Team &amp; access</h1>
        <p className="auth-muted">{workspace ? <>Manage who can work in <b>{workspace.name}</b>. Your role: <b>{workspace.role.toLowerCase()}</b>.</> : 'Manage who can work in this workspace.'}</p>
        {error && <p className="auth-error">{error}</p>}
        {message && <p className="auth-muted">{message}</p>}
        {loading ? <p className="auth-muted">Loading team…</p> : !workspace ? null : (
          <>
            {canManage && (
              <form className="credential-form" onSubmit={invite}>
                <h2>Invite someone</h2>
                <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="teammate@company.com" /></label>
                <label>Role<select value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
                  {isOwner && <option value="ADMIN">Admin - {ROLE_HELP.ADMIN}</option>}
                  <option value="MEMBER">Member - {ROLE_HELP.MEMBER}</option>
                  <option value="VIEWER">Viewer - {ROLE_HELP.VIEWER}</option>
                </select></label>
                <div className="credential-actions"><button disabled={busy}>{busy ? 'Sending…' : 'Send invitation'}</button></div>
              </form>
            )}

            <h2 className="execution-section-title">Members ({members.length})</h2>
            <div className="credential-list">
              {members.map((member) => {
                const self = member.user.id === me?.id;
                const editable = canManage && member.role !== 'OWNER' && !self && (isOwner || member.role !== 'ADMIN');
                return (
                  <article className="credential-row" key={member.id}>
                    <span><b>{member.user.name || member.user.email}{self ? ' (you)' : ''}</b><small>{member.user.email} · {ROLE_HELP[member.role]}</small></span>
                    <div>
                      {editable ? (
                        <>
                          <select value={member.role} disabled={busy} onChange={(e) => changeRole(member, e.target.value as 'ADMIN' | 'MEMBER' | 'VIEWER')}>
                            {isOwner && <option value="ADMIN">Admin</option>}
                            {member.role === 'ADMIN' && !isOwner && <option value="ADMIN">Admin</option>}
                            <option value="MEMBER">Member</option>
                            <option value="VIEWER">Viewer</option>
                          </select>
                          <button disabled={busy} onClick={() => removeMember(member)}>Remove</button>
                        </>
                      ) : <small>{member.role.toLowerCase()}</small>}
                    </div>
                  </article>
                );
              })}
            </div>

            {canManage && (
              <>
                <h2 className="execution-section-title">Pending invitations ({invitations.length})</h2>
                <div className="credential-list">
                  {invitations.map((invitation) => (
                    <article className="credential-row" key={invitation.id}>
                      <span><b>{invitation.email}</b><small>{invitation.role.toLowerCase()} · expires {new Date(invitation.expiresAt).toLocaleDateString()}</small></span>
                      <div><button disabled={busy} onClick={() => revoke(invitation)}>Revoke</button></div>
                    </article>
                  ))}
                  {!invitations.length && <p className="auth-muted">No pending invitations.</p>}
                </div>

                <form className="credential-form" onSubmit={rename}>
                  <h2>Workspace name</h2>
                  <label>Name<input value={workspaceName} onChange={(e) => setWorkspaceName(e.target.value)} minLength={2} maxLength={80} required /></label>
                  <div className="credential-actions"><button disabled={busy || workspaceName.trim() === workspace.name}>Rename</button></div>
                </form>
              </>
            )}

            <h2 className="execution-section-title">Danger zone</h2>
            {isOwner ? (
              <div className="credential-form">
                <h2>Delete workspace</h2>
                <p className="auth-muted">Permanently deletes workflows, executions, members and credentials. Type <b>{workspace.name}</b> to confirm.</p>
                <label>Workspace name<input value={confirmName} onChange={(e) => setConfirmName(e.target.value)} autoComplete="off" /></label>
                <div className="credential-actions"><button disabled={busy || confirmName.trim() !== workspace.name} onClick={deleteWorkspace}>Delete workspace</button></div>
              </div>
            ) : (
              <div className="credential-actions"><button disabled={busy} onClick={leave}>Leave workspace</button></div>
            )}
          </>
        )}
      </section>
    </main>
  );
}
