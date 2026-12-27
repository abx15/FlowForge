export type RoleSlug = 'superadmin' | 'platform-admin' | 'analyst' | 'support';

export const ROLE_SLUGS: Record<string, RoleSlug> = {
  SUPERADMIN: 'superadmin',
  PLATFORM_ADMIN: 'platform-admin',
  ANALYST: 'analyst',
  SUPPORT_AGENT: 'support',
};

export const SLUG_ROLES: Record<RoleSlug, string> = {
  superadmin: 'SUPERADMIN',
  'platform-admin': 'PLATFORM_ADMIN',
  analyst: 'ANALYST',
  support: 'SUPPORT_AGENT',
};

export type NavItem = { href: string; label: string; hint?: string };

const base = (slug: RoleSlug) => `/dashboard/${slug}`;

export const NAV: Record<RoleSlug, NavItem[]> = {
  superadmin: [
    { href: base('superadmin'), label: 'Overview' },
    { href: `${base('superadmin')}?tab=users`, label: 'User Management' },
    { href: `${base('superadmin')}?tab=roles`, label: 'Roles & Permissions' },
    { href: `${base('superadmin')}?tab=organizations`, label: 'Personal Workspaces' },
    { href: `${base('superadmin')}?tab=workflows`, label: 'Workflows' },
    { href: `${base('superadmin')}?tab=executions`, label: 'Executions' },
    { href: `${base('superadmin')}?tab=dead-letters`, label: 'Dead-letter Queue' },
    { href: `${base('superadmin')}?tab=analytics`, label: 'Platform Analytics' },
    { href: `${base('superadmin')}?tab=system`, label: 'System Health' },
    { href: `${base('superadmin')}?tab=tickets`, label: 'Support Tickets' },
    { href: `${base('superadmin')}?tab=contact-inquiries`, label: 'Contact Inquiries' },
    { href: `${base('superadmin')}?tab=audit`, label: 'Audit Logs' },
    { href: `${base('superadmin')}?tab=settings`, label: 'Settings' },
  ],
  'platform-admin': [
    { href: base('platform-admin'), label: 'Dashboard' },
    { href: `${base('platform-admin')}?tab=users`, label: 'User Management' },
    { href: `${base('platform-admin')}?tab=organizations`, label: 'Personal Workspaces' },
    { href: `${base('platform-admin')}?tab=workflows`, label: 'Workflow Oversight' },
    { href: `${base('platform-admin')}?tab=executions`, label: 'Execution Monitor' },
    { href: `${base('platform-admin')}?tab=tickets`, label: 'Support Tickets' },
    { href: `${base('platform-admin')}?tab=activity`, label: 'Activity Logs' },
    { href: `${base('platform-admin')}?tab=settings`, label: 'Settings' },
  ],
  analyst: [
    { href: base('analyst'), label: 'Analytics Overview' },
    { href: `${base('analyst')}?tab=workflows`, label: 'Workflow Analytics' },
    { href: `${base('analyst')}?tab=performance`, label: 'Performance' },
    { href: `${base('analyst')}?tab=errors`, label: 'Error Analytics' },
    { href: `${base('analyst')}?tab=organizations`, label: 'Workspace Analytics' },
    { href: `${base('analyst')}?tab=reports`, label: 'Custom Reports' },
  ],
  support: [
    { href: base('support'), label: 'Support Overview' },
    { href: `${base('support')}?tab=mine`, label: 'My Assigned Tickets' },
    { href: `${base('support')}?tab=all`, label: 'All Tickets' },
    { href: `${base('support')}?tab=contact-inquiries`, label: 'Contact Inquiries' },
    { href: `${base('support')}?tab=open`, label: 'Open Tickets' },
    { href: `${base('support')}?tab=escalated`, label: 'Escalated' },
    { href: `${base('support')}?tab=customers`, label: 'Customer Directory' },
    { href: `${base('support')}?tab=knowledge`, label: 'Knowledge Base' },
    { href: `${base('support')}?tab=settings`, label: 'Settings' },
  ],
};

export const ROLE_TITLES: Record<RoleSlug, { title: string; subtitle: string }> = {
  superadmin: { title: 'Platform Control Center', subtitle: 'Full platform authority — individual users, personal workspaces, workflows, system and security.' },
  'platform-admin': { title: 'Platform Operations', subtitle: 'Day-to-day individual account administration, verification and operational governance.' },
  analyst: { title: 'Business Intelligence', subtitle: 'Workflow analytics, performance monitoring and decision support.' },
  support: { title: 'Support Workspace', subtitle: 'Helpdesk operations — tickets, customers and resolutions.' },
};
