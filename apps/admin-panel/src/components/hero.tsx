'use client';

import { ReactNode } from 'react';

// Role-specific command header shown at the top of each dashboard overview.
export function RoleHero({ tone, kicker, title, subtitle, stats, children }: {
  tone: 'superadmin' | 'platform' | 'analyst' | 'support';
  kicker: string;
  title: string;
  subtitle: string;
  stats?: { label: string; value: ReactNode; tone?: 'good' | 'warn' | 'bad' }[];
  children?: ReactNode;
}) {
  return (
    <section className={`ff-hero ff-hero-${tone}`}>
      <div className="ff-hero-copy">
        <p className="ff-hero-kicker">{kicker}</p>
        <h2>{title}</h2>
        <p className="ff-hero-sub">{subtitle}</p>
        {stats && stats.length > 0 && (
          <div className="ff-hero-stats">
            {stats.map((s) => (
              <div key={s.label} className={`ff-hero-stat ${s.tone ?? ''}`}>
                <b>{s.value}</b>
                <small>{s.label}</small>
              </div>
            ))}
          </div>
        )}
        {children}
      </div>
      <div className="ff-hero-orb ff-hero-orb-1" aria-hidden="true" />
      <div className="ff-hero-orb ff-hero-orb-2" aria-hidden="true" />
    </section>
  );
}
