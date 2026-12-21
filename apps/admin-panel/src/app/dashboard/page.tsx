'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { ROLE_SLUGS } from '../../lib/nav';
import { useMe } from '../../components/shell';
import { Skeleton } from '../../components/ui';

export default function DashboardIndex() {
  const router = useRouter();
  const { me, loading } = useMe();
  useEffect(() => {
    if (loading) return;
    const slug = me ? ROLE_SLUGS[me.platformRole] : undefined;
    router.replace(slug ? `/dashboard/${slug}` : '/');
  }, [me, loading, router]);
  return <div className="ff-boot"><Skeleton rows={6} /></div>;
}
