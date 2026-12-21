'use client';

import { useParams } from 'next/navigation';
import SuperAdminDashboard from '../../../modules/superadmin/dashboard';
import PlatformAdminDashboard from '../../../modules/platform-admin/dashboard';
import AnalystDashboard from '../../../modules/analyst/dashboard';
import SupportDashboard from '../../../modules/support/dashboard';
import type { RoleSlug } from '../../../lib/nav';
import { ErrorState } from '../../../components/ui';

export default function RoleDashboardPage() {
  const params = useParams<{ role: string }>();
  const slug = params.role as RoleSlug;
  switch (slug) {
    case 'superadmin': return <SuperAdminDashboard />;
    case 'platform-admin': return <PlatformAdminDashboard />;
    case 'analyst': return <AnalystDashboard />;
    case 'support': return <SupportDashboard />;
    default: return <ErrorState message="Unknown dashboard." />;
  }
}
