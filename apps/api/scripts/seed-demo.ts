import { PrismaClient } from '@flowforge/database';
import * as argon2 from 'argon2';
import { randomBytes } from 'node:crypto';

const prisma = new PrismaClient();

const accounts = [
  { role: 'SUPERADMIN' as const, email: 'demo.superadmin@example.com', name: 'FlowForge Demo Super Admin' },
  { role: 'PLATFORM_ADMIN' as const, email: 'demo.platformadmin@example.com', name: 'FlowForge Demo Platform Admin' },
  { role: 'ANALYST' as const, email: 'demo.analyst@example.com', name: 'FlowForge Demo Analyst' },
  { role: 'SUPPORT_AGENT' as const, email: 'demo.support@example.com', name: 'FlowForge Demo Support' },
];

function createPassword() {
  return randomBytes(18).toString('base64url');
}

async function main() {
  const credentials: Array<{ role: string; email: string; password: string; created: boolean }> = [];
  const users = [];

  for (const account of accounts) {
    const existing = await prisma.user.findUnique({ where: { email: account.email } });
    if (existing) {
      const user = await prisma.user.update({
        where: { id: existing.id },
        data: { platformRole: account.role, emailVerifiedAt: existing.emailVerifiedAt ?? new Date() },
      });
      credentials.push({ role: account.role, email: account.email, password: '(existing password preserved)', created: false });
      users.push(user);
      continue;
    }

    const password = createPassword();
    const user = await prisma.user.create({
      data: {
        email: account.email,
        name: account.name,
        passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
        platformRole: account.role,
        emailVerifiedAt: new Date(),
      },
    });
    credentials.push({ role: account.role, email: account.email, password, created: true });
    users.push(user);
  }

  const owner = users[0];
  const workspace = await prisma.workspace.upsert({
    where: { slug: 'flowforge-demo-workspace' },
    update: { name: 'FlowForge Demo Workspace' },
    create: { name: 'FlowForge Demo Workspace', slug: 'flowforge-demo-workspace', ownerId: owner.id },
  });

  for (const user of users) {
    await prisma.membership.upsert({
      where: { userId_workspaceId: { userId: user.id, workspaceId: workspace.id } },
      update: { role: user.id === owner.id ? 'OWNER' : 'VIEWER' },
      create: { userId: user.id, workspaceId: workspace.id, role: user.id === owner.id ? 'OWNER' : 'VIEWER' },
    });
  }

  const samples = [
    { name: 'New lead qualification', description: 'Qualify inbound leads and route high-intent prospects.', status: 'ACTIVE' as const },
    { name: 'Customer onboarding', description: 'Create onboarding tasks and notify the account team.', status: 'ACTIVE' as const },
    { name: 'Support ticket triage', description: 'Categorize incoming support requests for review.', status: 'DRAFT' as const },
    { name: 'Weekly operations report', description: 'Prepare a weekly summary for the operations team.', status: 'PAUSED' as const },
  ];

  for (const sample of samples) {
    const workflow = await prisma.workflow.findFirst({
      where: { workspaceId: workspace.id, name: sample.name },
    });
    if (workflow) continue;

    const created = await prisma.workflow.create({
      data: {
        workspaceId: workspace.id,
        name: sample.name,
        description: sample.description,
        status: sample.status,
      },
    });
    const version = await prisma.workflowVersion.create({
      data: {
        workflowId: created.id,
        version: 1,
        graph: {
          nodes: [
            { id: 'trigger-1', type: 'input', position: { x: 80, y: 120 }, data: { label: 'Start workflow', nodeType: 'trigger.manual' } },
            { id: 'action-1', type: 'default', position: { x: 320, y: 120 }, data: { label: 'Process sample event', nodeType: 'output.log', message: 'Sample event processed' } },
          ],
          edges: [{ id: 'edge-1', source: 'trigger-1', target: 'action-1' }],
        },
        publishedAt: sample.status === 'ACTIVE' ? new Date() : null,
      },
    });

    if (sample.status === 'ACTIVE') {
      await prisma.execution.createMany({
        data: [
          { workflowVersionId: version.id, status: 'SUCCEEDED', input: { source: 'demo-seed' }, output: { result: 'Sample run completed' }, startedAt: new Date(Date.now() - 120_000), finishedAt: new Date(Date.now() - 119_000) },
          { workflowVersionId: version.id, status: 'QUEUED', input: { source: 'demo-seed' } },
        ],
      });
    }
  }

  console.log('\nFlowForge demo seed completed.');
  console.log('These accounts are for local/demo testing only. Change passwords after first login.\n');
  console.table(credentials);
  console.log('Workspace: FlowForge Demo Workspace (flowforge-demo-workspace)');
}

main()
  .catch((error) => {
    console.error('Demo seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
