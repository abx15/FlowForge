'use client';

import { useEffect, useState } from 'react';

type Announcement = { id: string; title: string; body: string; severity: string; publishedAt: string };

const SEVERITY_CLASS: Record<string, string> = { INFO: '', WARNING: 'warn', CRITICAL: 'critical' };

export function AnnouncementBanner() {
  const [items, setItems] = useState<Announcement[]>([]);

  useEffect(() => {
    let alive = true;
    fetch('/api/proxy/announcements', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => { if (alive && Array.isArray(data)) setItems(data); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);

  if (!items.length) return null;
  return (
    <div className="announcement-stack">
      {items.map((item) => (
        <div key={item.id} className={`announcement-banner ${SEVERITY_CLASS[item.severity] ?? ''}`} role="status">
          <b>{item.title}</b>
          <span>{item.body}</span>
        </div>
      ))}
    </div>
  );
}
