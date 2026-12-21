'use client';
import { useEffect, useState } from 'react';

type Workspace = { id: string; name: string; role: string };
type User = { id: string; email: string; name?: string | null; platformRole?: string };
type Workflow = { id: string; name: string; description?: string | null; status: string; updatedAt: string };
const baseNav=[{href:'/dashboard',label:'Overview',icon:'◫'},{href:'/workflows',label:'Workflows',icon:'⌘'},{href:'/templates',label:'Templates',icon:'▦'},{href:'/executions',label:'Executions',icon:'↗'}];
const adminNav=[{href:'/settings/team',label:'Team',icon:'☰'},{href:'/settings/credentials',label:'Credentials',icon:'◇'},{href:'/settings/usage',label:'AI usage',icon:'✳'}];
const initials=(s:string)=>s.trim().split(/\s+/).slice(0,2).map(x=>x[0]?.toUpperCase()??'').join('')||'FF';
const dateLabel=(s:string)=>{const d=new Date(s);return Number.isNaN(d.getTime())?'Recently updated':d.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});};

export default function HomePage(){
 const [user,setUser]=useState<User|null>(null),[workspaces,setWorkspaces]=useState<Workspace[]>([]),[workspaceId,setWorkspaceId]=useState(''),[workflows,setWorkflows]=useState<Workflow[]>([]),[loading,setLoading]=useState(true),[switching,setSwitching]=useState(false),[error,setError]=useState('');
 async function json(response:Response){const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.message??'Unable to load your workspace.');return data;}
 async function loadWorkflows(id:string){const r=await fetch('/api/proxy/workflows',{headers:{'x-workspace-id':id},cache:'no-store'});const data=await json(r);setWorkflows(Array.isArray(data)?data:[]);}
 async function loadDashboard(preferred?:string){
  setError('');
  try{
   const me=await fetch('/api/proxy/auth/me',{cache:'no-store'});if(me.status===401){window.location.replace('/login');return;}setUser(await json(me));
   const wr=await fetch('/api/proxy/workspaces',{cache:'no-store'});if(wr.status===401){window.location.replace('/login');return;}
   const all:Workspace[]=await json(wr);setWorkspaces(all);
   const selected=all.find(x=>x.id===preferred)??all.find(x=>x.id===workspaceId)??all[0];
   if(!selected){setWorkspaceId('');setWorkflows([]);setError('This account does not have a workspace yet. Contact your workspace administrator.');return;}
   setWorkspaceId(selected.id);await loadWorkflows(selected.id);
  }catch(e){setError(e instanceof Error?e.message:'Unable to load your workspace.');}
  finally{setLoading(false);setSwitching(false);}
 }
 useEffect(()=>{void loadDashboard();/* eslint-disable-next-line react-hooks/exhaustive-deps */},[]);
 const selected=workspaces.find(x=>x.id===workspaceId); const active=workflows.filter(x=>x.status==='ACTIVE').length; const drafts=workflows.filter(x=>x.status==='DRAFT'||x.status==='PAUSED').length; const recent=[...workflows].sort((a,b)=>new Date(b.updatedAt).getTime()-new Date(a.updatedAt).getTime()).slice(0,5);
 const wsRole=selected?.role??'';const canWrite=wsRole==='OWNER'||wsRole==='ADMIN'||wsRole==='MEMBER';const canAdmin=wsRole==='OWNER'||wsRole==='ADMIN';const isViewer=wsRole==='VIEWER';const platformRole=user?.platformRole??'USER';const isPlatformStaff=platformRole!=='USER';const visibleNav=canAdmin?[...baseNav,...adminNav]:baseNav;const adminUrl=process.env.NEXT_PUBLIC_ADMIN_URL??'http://localhost:3001';
 async function switchWorkspace(id:string){if(!id||id===workspaceId)return;setSwitching(true);setWorkspaceId(id);try{await loadWorkflows(id);}catch(e){setError(e instanceof Error?e.message:'Could not switch workspace.');}finally{setSwitching(false);}}
 async function logout(){await fetch('/api/auth/logout',{method:'POST'}).catch(()=>undefined);window.location.assign('/login');}
 if(loading)return <main className="dashboard-loading"><img className="brand-img" src="/icon.png" alt="FlowForge" /><p>Preparing your workspace…</p></main>;
 const name=user?.name?.trim()||user?.email?.split('@')[0]||'there';
 const eyebrow=isViewer?'READ-ONLY ACCESS':wsRole==='OWNER'?'OWNER CONSOLE':wsRole==='ADMIN'?'WORKSPACE ADMIN':wsRole==='MEMBER'?'TEAM WORKSPACE':'YOUR AUTOMATION HQ';
 return <main className="app-shell">
  <aside className="app-sidebar">
   <a className="app-brand" href="/dashboard"><img className="brand-img" src="/icon.png" alt="" /><span>FlowForge<small>WORKSPACE</small></span></a>
   <div className="workspace-switcher"><span className="workspace-switcher-icon">{initials(selected?.name??'My workspace')}</span><label><small>WORKSPACE</small><select aria-label="Select workspace" value={workspaceId} onChange={e=>void switchWorkspace(e.target.value)}>{workspaces.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label><span className="switcher-chevron">⌄</span></div>
   <p className="sidebar-label">WORKSPACE</p><nav className="app-nav" aria-label="Workspace navigation">{visibleNav.map(item=><a key={item.href} href={item.href} className={item.href==='/dashboard'?'active':''}><span className="nav-icon" aria-hidden="true">{item.icon}</span>{item.label}</a>)}</nav>
   <div className="sidebar-bottom"><a className="sidebar-help" href="/templates"><span>✦</span><div><b>Starter templates</b><small>Launch faster with blueprints</small></div><span className="help-arrow" aria-hidden="true">↗</span></a><div className="profile-row"><span className="profile-avatar">{initials(user?.name??user?.email??'FF')}</span><div className="profile-copy"><b>{user?.name||'Your account'}</b><small>{user?.email}{wsRole?' · '+wsRole.toLowerCase():''}</small></div><button className="signout-button" onClick={logout} aria-label="Sign out" title="Sign out">↪</button></div></div>
  </aside>
  <section className="dashboard-main">
   <header className="dashboard-topbar"><div className="breadcrumb">Workspace <span>/</span> <b>Overview</b></div><div className="topbar-right">{wsRole&&<span className={'role-pill '+wsRole.toLowerCase()}>{wsRole.toLowerCase()}</span>}{isPlatformStaff&&<span className="platform-pill">{platformRole.toLowerCase().replace('_',' ')}</span>}<span className="system-status"><i/> Workspace connected</span><a className="topbar-avatar" href="/settings/credentials" title="Workspace settings & credentials" aria-label="Workspace settings & credentials">{initials(user?.name??user?.email??'FF')}</a></div></header>
   <div className="dashboard-content">
    <div className="dashboard-heading"><div><p className="dashboard-eyebrow">{eyebrow}</p><h1>Good {new Date().getHours()<12?'morning':new Date().getHours()<18?'afternoon':'evening'}, {name.split(' ')[0]}.</h1><p>{isViewer?`You're exploring ${selected?.name??'your workspace'} with view-only access.`:`Here’s what’s happening across ${selected?.name??'your workspace'}.`}</p></div>{canWrite?<a className="dashboard-primary" href="/workflows"><span>＋</span> Create workflow</a>:<a className="dashboard-primary dashboard-primary-ghost" href="/workflows">Browse workflows <span>→</span></a>}</div>
    {error&&<div className="dashboard-error" role="alert"><span>{error}</span><button onClick={()=>{setLoading(true);void loadDashboard(workspaceId);}}>Try again</button></div>}
    <div className="dashboard-metrics">
     <article className="metric-card"><div className="metric-top"><span className="metric-icon mint">⌘</span><span className="metric-caption">WORKSPACE</span></div><strong>{workflows.length}</strong><p>Total workflows</p><small>Across this workspace</small></article>
     <article className="metric-card"><div className="metric-top"><span className="metric-icon green">↗</span><span className="metric-caption">PUBLISHED</span></div><strong>{active}</strong><p>Active workflows</p><small>Published and enabled</small></article>
     <article className="metric-card"><div className="metric-top"><span className="metric-icon amber">◷</span><span className="metric-caption">IN PROGRESS</span></div><strong>{drafts}</strong><p>Drafts & paused</p><small>Ready for your next step</small></article>
    </div>
    {isViewer&&<div className="viewer-banner"><span className="viewer-banner-icon">◉</span><div><b>View-only access</b><p>You can explore workflows and executions, but only workspace admins can make changes. Contact an admin if you need edit access.</p></div></div>}
    {isPlatformStaff&&<a className="platform-card" href={adminUrl}><span className="platform-card-icon">⌘</span><span className="platform-card-copy"><b>FlowForge Control Room</b><small>Platform {platformRole.toLowerCase().replace('_',' ')} access — manage tenants, users and queues.</small></span><span className="platform-card-arrow">↗</span></a>}
    {canAdmin&&<section className="admin-strip"><div className="admin-strip-head"><div><p className="dashboard-eyebrow">ADMINISTRATION</p><h2>Workspace controls</h2></div><span className="admin-strip-role">{wsRole==='OWNER'?'Owner':'Admin'} access</span></div><div className="admin-strip-grid">
     <a className="admin-tile" href="/settings/team"><span className="admin-tile-icon">☰</span><b>Team & members</b><small>Roles, invitations and access</small></a>
     <a className="admin-tile" href="/settings/credentials"><span className="admin-tile-icon">◇</span><b>Credentials</b><small>Encrypted API keys & secrets</small></a>
     <a className="admin-tile" href="/settings/usage"><span className="admin-tile-icon">✳</span><b>AI usage</b><small>Token limits and spend</small></a>
     <a className="admin-tile" href="/executions"><span className="admin-tile-icon">↗</span><b>Executions</b><small>Run history and failures</small></a>
    </div></section>}
    <section className="dashboard-feature"><div className="feature-copy"><span className="feature-kicker"><i/> FLOWFORGE STUDIO</span><h2>Turn your ideas<br/>into <em>automated work.</em></h2><p>Connect the tools you use, design the steps visually, and let FlowForge take care of the busywork.</p><a href="/workflows" className="feature-link">{isViewer?'Explore workflow studio':'Open workflow studio'} <span>→</span></a><div className="feature-footnote"><span>✦</span> Built for focused, reliable automation</div></div><div className="feature-visual" aria-label="Illustration of a workflow automation"><div className="visual-orbit orbit-one"/><div className="visual-orbit orbit-two"/><div className="visual-node visual-trigger"><span>◉</span><div><b>When this happens</b><small>Trigger event</small></div><i>01</i></div><div className="visual-line line-one"/><div className="visual-node visual-action"><span>✳</span><div><b>Do the work</b><small>Run an action</small></div><i>02</i></div><div className="visual-line line-two"/><div className="visual-node visual-success"><span>✓</span><div><b>Keep things moving</b><small>Workflow complete</small></div><i>03</i></div><div className="visual-floating float-top">LIVE AUTOMATION <b>●</b></div><div className="visual-floating float-bottom">3 STEPS <b>↗</b></div></div></section>
    <section className="recent-section"><div className="section-heading"><div><h2>Recently updated</h2><p>Your latest workflow activity</p></div><a href="/workflows">View all workflows <span>→</span></a></div>
     {switching?<div className="recent-empty">Switching workspace…</div>:recent.length?<div className="recent-list">{recent.map(w=><a className="recent-item" href={'/workflows/'+w.id} key={w.id}><span className="recent-flow-icon">⌘</span><span className="recent-flow-copy"><b>{w.name}</b><small>{w.description||'No description added'}</small></span><span className={'workflow-pill '+w.status.toLowerCase()}>{w.status.toLowerCase()}</span><time>{dateLabel(w.updatedAt)}</time><span className="recent-arrow">↗</span></a>)}</div>:<div className="recent-empty"><span className="empty-icon">⌘</span><b>Your next great workflow starts here.</b><p>Create your first automation and it will show up here when you save it.</p><a href="/workflows">Create your first workflow <span>→</span></a></div>}
    </section>
    <footer className="dashboard-footer"><span>FlowForge · Make work flow.</span><span>{selected?.role?selected.role.toLowerCase().replace('_',' ')+' access':'Workspace'} <i/> Secure workspace</span></footer>
   </div>
  </section>
 </main>;
}
