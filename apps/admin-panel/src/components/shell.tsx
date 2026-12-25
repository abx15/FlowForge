'use client';

import { ReactNode, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { NAV, ROLE_SLUGS, ROLE_TITLES, SLUG_ROLES, type RoleSlug } from '../lib/nav';
import type { Page } from '../lib/api';

export type Me = { id: string; email: string; name?: string | null; platformRole: string };

export function useMe(): { me: Me | null; loading: boolean; error: string } {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    fetch('/api/proxy/auth/me', { cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) throw new Error('Not authenticated.');
        return r.json();
      })
      .then((data) => { if (alive) setMe(data); })
      .catch((e) => { if (alive) setError(e instanceof Error ? e.message : 'Session error.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);
  return { me, loading, error };
}

export async function logout() {
  await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
  window.location.href = '/';
}

export function Shell({ role, children }: { role: RoleSlug; children: ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { me } = useMe();
  const [mobileNav, setMobileNav] = useState(false);
  const tab = searchParams.get('tab') ?? '';
  const title = ROLE_TITLES[role];

  const isActive = (href: string) => {
    const [path, query] = href.split('?');
    if (path !== pathname) return false;
    if (!query) return !tab || tab === '';
    const itemTab = new URLSearchParams(query).get('tab');
    return itemTab === tab;
  };

  return (
    <div className={`ff-shell role-${role}`} data-role={role}>
      <aside className={`ff-sidebar ${mobileNav ? 'open' : ''}`}>
        <Link href={`/dashboard/${role}`} className="ff-brand" onClick={() => setMobileNav(false)}>
          <img src="/icon.png" alt="" />
          <span>FlowForge<small>{title.title.toUpperCase()}</small></span>
        </Link>
        <nav aria-label={`${title.title} navigation`}>
          {NAV[role].map((item) => (
            <Link key={item.href} href={item.href} className={isActive(item.href) ? 'active' : ''} onClick={() => setMobileNav(false)}>
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="ff-sidebar-foot">
          <small>{me?.email}</small>
          <b>{me?.platformRole}</b>
          <button onClick={logout}>Sign out</button>
        </div>
      </aside>
      <div className="ff-main">
        <header className="ff-topbar">
          <button className="ff-burger" onClick={() => setMobileNav((v) => !v)} aria-label="Toggle navigation">☰</button>
          <div>
            <small>{SLUG_ROLES[role]}</small>
            <h1>{title.title}</h1>
          </div>
          <span className="ff-status">● AUTHENTICATED</span>
        </header>
        <main className="ff-content">{children}</main>
      </div>
    </div>
  );
}

export function useResource<T>(path: string | null, pollMs?: number) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(Boolean(path));
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) return;
    let alive = true;
    let first = true;
    const load = () => {
      if (first) setLoading(true);
      first = false;
      setError('');
      fetch(`/api/proxy/${path}`, { cache: 'no-store' })
        .then(async (r) => {
          const body = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(Array.isArray(body.message) ? body.message.join(', ') : body.message ?? `Request failed (${r.status})`);
          return body as T;
        })
        .then((d) => { if (alive) setData(d); })
        .catch((e) => { if (alive) setError(e instanceof Error ? e.message : 'Failed to load.'); })
        .finally(() => { if (alive) setLoading(false); });
    };
    load();
    const id = pollMs ? window.setInterval(load, pollMs) : undefined;
    return () => { alive = false; if (id) window.clearInterval(id); };
  }, [path, tick, pollMs]);
  return { data, loading, error, reload: () => setTick((t) => t + 1) };
}

export function PagerInfo({ data }: { data?: Page<unknown> | null }) {
  if (!data) return null;
  return <span className="ff-pager-info">Page {data.page} of {Math.max(1, data.totalPages)} · {data.total} records</span>;
}
