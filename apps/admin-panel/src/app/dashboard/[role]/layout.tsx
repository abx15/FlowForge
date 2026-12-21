'use client';

import { ReactNode, Suspense } from 'react';
import { useParams } from 'next/navigation';
import { Shell, useMe } from '../../../components/shell';
import { ROLE_SLUGS, SLUG_ROLES, type RoleSlug } from '../../../lib/nav';
import { ErrorState, Skeleton } from '../../../components/ui';

function RoleGate({ children }: { children: ReactNode }) {
  const params = useParams<{ role: string }>();
  const slug = params.role as RoleSlug;
  const { me, loading, error } = useMe();

  if (loading) return <div className="ff-boot"><Skeleton rows={6} /></div>;
  if (error || !me) return <div className="ff-boot"><ErrorState message={error || 'Not authenticated.'} onRetry={() => window.location.reload()} /></div>;

  const requiredRole = SLUG_ROLES[slug];
  if (!requiredRole) return <div className="ff-boot"><ErrorState message="Unknown dashboard." /></div>;
  if (me.platformRole !== requiredRole) {
    const target = ROLE_SLUGS[me.platformRole];
    return (
      <div className="ff-boot">
        <ErrorState message={`Signed in as ${me.email} (${me.platformRole}). You do not have access to this dashboard.`}
          onRetry={() => { if (target) window.location.href = `/dashboard/${target}`; else window.location.href = '/'; }} />
      </div>
    );
  }
  return <Shell role={slug}>{children}</Shell>;
}

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <Suspense fallback={<div className="ff-boot"><Skeleton rows={6} /></div>}><RoleGate>{children}</RoleGate></Suspense>;
}
