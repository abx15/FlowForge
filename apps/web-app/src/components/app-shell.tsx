'use client';

import { usePathname } from 'next/navigation';
import { useWorkspace } from '../lib/workspace-context';
import { AnnouncementBanner } from './announcement-banner';

const initials = (s: string) => s.trim().split(/\s+/).slice(0, 2).map((x) => x[0]?.toUpperCase() ?? '').join('') || 'FF';

const baseNav = [
  { href: '/dashboard', label: 'Overview', icon: '◫' },
  { href: '/workflows', label: 'Workflows', icon: '⌘' },
  { href: '/templates', label: 'Templates', icon: '▦' },
  { href: '/executions', label: 'Executions', icon: '↗' },
  { href: '/support', label: 'Support', icon: '✉' },
];
const adminNav = [
  { href: '/settings/team', label: 'Team', icon: '☰' },
  { href: '/settings/credentials', label: 'Credentials', icon: '◇' },
  { href: '/settings/integrations', label: 'Integrations', icon: '⇄' },
  { href: '/settings/usage', label: 'AI usage', icon: '✳' },
  { href: '/settings/security', label: 'Security', icon: '⛨' },
];

const pageTitles: Array<[string, string]> = [
  ['/dashboard', 'Overview'],
  ['/workflows', 'Workflows'],
  ['/templates', 'Templates'],
  ['/executions', 'Executions'],
  ['/support', 'Support'],
  ['/settings/team', 'Team'],
  ['/settings/credentials', 'Credentials'],
  ['/settings/integrations', 'Integrations'],
  ['/settings/usage', 'AI usage'],
  ['/settings/security', 'Security'],
];
const pageTitle = (path: string) => {
  if (path.startsWith('/workflows/')) return 'Workflow editor';
  if (path.startsWith('/executions/')) return 'Execution details';
  return pageTitles.find(([prefix]) => path === prefix || path.startsWith(prefix + '/'))?.[1] ?? 'Workspace';
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, workspaces, workspace, workspaceId, loading, error, selectWorkspace, reload } = useWorkspace();

  if (loading) {
    return <main className="dashboard-loading"><img className="brand-img" src="/icon.png" alt="FlowForge" /><p>Preparing your workspace…</p></main>;
  }
  if (error && !workspace) {
    return (
      <main className="dashboard-loading">
        <img className="brand-img" src="/icon.png" alt="FlowForge" />
        <p>{error}</p>
        <button className="dashboard-primary" style={{ marginTop: 12 }} onClick={reload}>Try again</button>
      </main>
    );
  }

  const wsRole = workspace?.role ?? '';
  const canAdmin = wsRole === 'OWNER' || wsRole === 'ADMIN';
  const platformRole = user?.platformRole ?? 'USER';
  const isPlatformStaff = platformRole !== 'USER';
  const visibleNav = canAdmin ? [...baseNav, ...adminNav] : baseNav;
  const title = pageTitle(pathname);

  async function logout() { await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined); window.location.assign('/login'); }

  return (
    <main className="app-shell">
      <aside className="app-sidebar">
        <a className="app-brand" href="/dashboard"><img className="brand-img" src="/icon.png" alt="" /><span>FlowForge<small>WORKSPACE</small></span></a>
        <div className="workspace-switcher"><span className="workspace-switcher-icon">{initials(workspace?.name ?? 'My workspace')}</span><label><small>WORKSPACE</small><select aria-label="Select workspace" value={workspaceId} onChange={(e) => selectWorkspace(e.target.value)}>{workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label><span className="switcher-chevron">⌄</span></div>
        <p className="sidebar-label">WORKSPACE</p>
        <nav className="app-nav" aria-label="Workspace navigation">
          {visibleNav.map((item) => {
            const active = item.href === '/dashboard' ? pathname === '/dashboard' : pathname === item.href || pathname.startsWith(item.href + '/');
            return <a key={item.href} href={item.href} className={active ? 'active' : ''}><span className="nav-icon" aria-hidden="true">{item.icon}</span>{item.label}</a>;
          })}
        </nav>
        <div className="sidebar-bottom">
          <a className="sidebar-help" href="/templates"><span>✦</span><div><b>Starter templates</b><small>Launch faster with blueprints</small></div><span className="help-arrow" aria-hidden="true">↗</span></a>
          <div className="profile-row"><span className="profile-avatar">{initials(user?.name ?? user?.email ?? 'FF')}</span><div className="profile-copy"><b>{user?.name || 'Your account'}</b><small>{user?.email}{wsRole ? ' · ' + wsRole.toLowerCase() : ''}</small></div><button className="signout-button" onClick={logout} aria-label="Sign out" title="Sign out">↪</button></div>
        </div>
      </aside>
      <section className="dashboard-main">
        <header className="dashboard-topbar">
          <div className="breadcrumb">Workspace <span>/</span> <b>{title}</b></div>
          <div className="topbar-right">
            {wsRole && <span className={'role-pill ' + wsRole.toLowerCase()}>{wsRole.toLowerCase()}</span>}
            {isPlatformStaff && <span className="platform-pill">{platformRole.toLowerCase().replace('_', ' ')}</span>}
            <span className="system-status"><i /> Workspace connected</span>
            <a className="topbar-avatar" href="/settings/security" title="Account security" aria-label="Account security">{initials(user?.name ?? user?.email ?? 'FF')}</a>
          </div>
        </header>
        <AnnouncementBanner />
        {children}
      </section>
    </main>
  );
}
