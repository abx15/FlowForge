import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import * as argon2 from 'argon2';

// Load env before Prisma/client crypto read it (script runs with cwd = apps/api).
for (const envPath of ['.env', '../../.env']) {
  const full = resolve(process.cwd(), envPath);
  if (!existsSync(full)) continue;
  for (const line of readFileSync(full, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match || line.trim().startsWith('#')) continue;
    const [, key, raw] = match;
    if (process.env[key] !== undefined) continue;
    process.env[key] = raw.replace(/^["']|["']$/g, '');
  }
}

import { PrismaClient, encryptSecret } from '@flowforge/database';
import { encryptWebhookSecret, hashWebhookToken } from '../src/modules/webhooks/webhook-crypto';

const prisma = new PrismaClient();
const TEST_PASSWORD = 'FlowForge@123';

const platformAccounts = [
  { role: 'SUPERADMIN' as const, email: 'demo.superadmin@example.com', name: 'Super Admin' },
  { role: 'PLATFORM_ADMIN' as const, email: 'demo.platformadmin@example.com', name: 'Platform Admin' },
  { role: 'ANALYST' as const, email: 'demo.analyst@example.com', name: 'Analyst User' },
  { role: 'SUPPORT_AGENT' as const, email: 'demo.support@example.com', name: 'Support Agent' },
];

const workspaceAccounts = [
  { role: 'ADMIN' as const, email: 'admin@example.com', name: 'Workspace Admin' },
  { role: 'MEMBER' as const, email: 'member@example.com', name: 'Team Member' },
  { role: 'VIEWER' as const, email: 'viewer@example.com', name: 'Viewer User' },
];

type GraphNode = { id: string; type: string; position: { x: number; y: number }; data: Record<string, unknown> };
type GraphEdge = { id: string; source: string; target: string; sourceHandle?: string };

const node = (id: string, nodeType: string, label: string, x: number, y: number, extra: Record<string, unknown> = {}): GraphNode => ({
  id,
  type: nodeType === 'trigger.manual' ? 'input' : 'default',
  position: { x, y },
  data: { label, nodeType, ...extra },
});
const edge = (id: string, source: string, target: string, sourceHandle?: string): GraphEdge => ({ id, source, target, ...(sourceHandle ? { sourceHandle } : {}) });

async function ensureMembership(userId: string, workspaceId: string, role: 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER') {
  await prisma.membership.upsert({
    where: { userId_workspaceId: { userId, workspaceId } },
    update: { role },
    create: { userId, workspaceId, role },
  });
}

async function seedWorkflow(
  workspaceId: string,
  name: string,
  description: string,
  status: 'DRAFT' | 'ACTIVE' | 'PAUSED',
  nodes: GraphNode[],
  edges: GraphEdge[],
) {
  const existing = await prisma.workflow.findFirst({ where: { workspaceId, name } });
  if (existing) return { workflow: existing, version: await prisma.workflowVersion.findFirst({ where: { workflowId: existing.id }, orderBy: { version: 'desc' } }) };

  const workflow = await prisma.workflow.create({ data: { workspaceId, name, description, status } });
  const version = await prisma.workflowVersion.create({
    data: {
      workflowId: workflow.id,
      version: 1,
      graph: { nodes, edges, viewport: { x: 0, y: 0, zoom: 1 } },
      publishedAt: status === 'DRAFT' ? null : new Date(),
    },
  });
  return { workflow, version };
}

async function seedExecutions(versionId: string, nodeIds: string[], nodeTypes: Record<string, string>) {
  const day = 24 * 60 * 60 * 1000;
  const specs = [
    { status: 'SUCCEEDED' as const, ago: 6 * day, stepStatus: 'SUCCEEDED' as const },
    { status: 'SUCCEEDED' as const, ago: 2 * day, stepStatus: 'SUCCEEDED' as const },
    { status: 'FAILED' as const, ago: 1 * day, stepStatus: 'FAILED' as const, error: { message: 'Step timed out after 30s' } },
    { status: 'RUNNING' as const, ago: 3600_000, stepStatus: 'RUNNING' as const },
    { status: 'QUEUED' as const, ago: 1800_000, stepStatus: 'PENDING' as const },
    { status: 'CANCELLED' as const, ago: 3 * day, stepStatus: 'CANCELLED' as const },
  ];
  for (const [i, spec] of specs.entries()) {
    const startedAt = new Date(Date.now() - spec.ago);
    const finished = spec.status === 'SUCCEEDED' || spec.status === 'FAILED' || spec.status === 'CANCELLED';
    const execution = await prisma.execution.create({
      data: {
        workflowVersionId: versionId,
        status: spec.status,
        input: { lead: { email: `lead${i}@customer.com`, score: 40 + i * 10 } },
        output: spec.status === 'SUCCEEDED' ? { routedTo: 'sales', score: 80 + i } : undefined,
        error: spec.error ? { ...spec.error, code: 'STEP_TIMEOUT' } : undefined,
        startedAt: spec.status === 'QUEUED' ? null : startedAt,
        finishedAt: finished ? new Date(startedAt.getTime() + 40_000) : null,
        attemptCount: i % 2,
      },
    });
    for (const [order, nodeId] of nodeIds.entries()) {
      const failed = spec.stepStatus === 'FAILED' && order === nodeIds.length - 1;
      await prisma.executionStep.create({
        data: {
          executionId: execution.id,
          nodeId,
          nodeType: nodeTypes[nodeId] ?? 'output.log',
          stepOrder: order,
          attempt: 1,
          status: failed ? 'FAILED' : spec.stepStatus === 'PENDING' ? 'PENDING' : spec.stepStatus,
          input: { node: nodeId },
          output: spec.stepStatus === 'SUCCEEDED' ? { ok: true } : undefined,
          error: failed ? { message: 'Connection refused' } : undefined,
          startedAt: spec.status === 'QUEUED' ? null : startedAt,
          finishedAt: spec.stepStatus === 'SUCCEEDED' || failed ? new Date(startedAt.getTime() + order * 5000) : null,
        },
      });
    }
  }
}

// Backdated execution history so analytics dashboards show real trends.
async function seedHistoricalExecutions(versionId: string, days = 90) {
  const day = 24 * 60 * 60 * 1000;
  const statuses = ['SUCCEEDED', 'SUCCEEDED', 'SUCCEEDED', 'SUCCEEDED', 'SUCCEEDED', 'SUCCEEDED', 'SUCCEEDED', 'FAILED', 'CANCELLED'] as const;
  const errorCodes = ['STEP_TIMEOUT', 'CONNECTION_REFUSED', 'RATE_LIMITED', 'VALIDATION_ERROR'];
  for (let d = days; d >= 1; d--) {
    // Weekday-heavy volume with gentle growth trend.
    const dow = new Date(Date.now() - d * day).getUTCDay();
    const base = dow === 0 || dow === 6 ? 1 : 3 + Math.floor(d / 30);
    for (let i = 0; i < base; i++) {
      const status = statuses[Math.floor(Math.random() * statuses.length)];
      const created = new Date(Date.now() - d * day - Math.floor(Math.random() * 10) * 3600_000);
      const duration = status === 'SUCCEEDED' ? 8_000 + Math.floor(Math.random() * 40_000) : status === 'FAILED' ? 20_000 + Math.floor(Math.random() * 30_000) : null;
      await prisma.execution.create({
        data: {
          workflowVersionId: versionId,
          status,
          input: { batch: `hist-${d}-${i}` },
          output: status === 'SUCCEEDED' ? { ok: true } : undefined,
          error: status === 'FAILED' ? { message: 'Step failed', code: errorCodes[Math.floor(Math.random() * errorCodes.length)] } : undefined,
          startedAt: created,
          finishedAt: duration ? new Date(created.getTime() + duration) : null,
          attemptCount: Math.floor(Math.random() * 3),
          createdAt: created,
        },
      });
    }
  }
}

async function main() {
  const passwordHash = await argon2.hash(TEST_PASSWORD, { type: argon2.argon2id });
  const upsertUser = async (email: string, name: string, platformRole?: 'SUPERADMIN' | 'PLATFORM_ADMIN' | 'ANALYST' | 'SUPPORT_AGENT') => {
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return prisma.user.update({
        where: { id: existing.id },
        data: { name, passwordHash, emailVerifiedAt: existing.emailVerifiedAt ?? new Date(), ...(platformRole ? { platformRole } : {}) },
      });
    }
    return prisma.user.create({ data: { email, name, passwordHash, platformRole: platformRole ?? 'USER', emailVerifiedAt: new Date() } });
  };

  console.log('Seeding users (password for ALL accounts: ' + TEST_PASSWORD + ')');
  const platformUsers: Record<string, { id: string }> = {};
  for (const account of platformAccounts) {
    const user = await upsertUser(account.email, account.name, account.role);
    platformUsers[account.role] = user;
    console.log(`  ${account.role.padEnd(15)} ${account.email}`);
  }
  const wsUsers: Record<string, { id: string }> = {};
  for (const account of workspaceAccounts) {
    const user = await upsertUser(account.email, account.name);
    wsUsers[account.role] = user;
    console.log(`  USER/${account.role.padEnd(8)} ${account.email}`);
  }
  const ownerUser = await upsertUser('owner@example.com', 'Workspace Owner');
  wsUsers['OWNER'] = ownerUser;

  // ---- Workspaces ----
  const demoWorkspace = await prisma.workspace.upsert({
    where: { slug: 'flowforge-demo-workspace' },
    update: { name: 'FlowForge Demo Workspace' },
    create: { name: 'FlowForge Demo Workspace', slug: 'flowforge-demo-workspace', ownerId: platformUsers['SUPERADMIN'].id },
  });
  const sandboxWorkspace = await prisma.workspace.upsert({
    where: { slug: 'flowforge-sandbox' },
    update: { name: 'FlowForge Sandbox' },
    create: { name: 'FlowForge Sandbox', slug: 'flowforge-sandbox', ownerId: ownerUser.id },
  });

  // Memberships — demo workspace
  await ensureMembership(platformUsers['SUPERADMIN'].id, demoWorkspace.id, 'OWNER');
  for (const role of ['PLATFORM_ADMIN', 'ANALYST', 'SUPPORT_AGENT'] as const) {
    await ensureMembership(platformUsers[role].id, demoWorkspace.id, 'VIEWER');
  }
  await ensureMembership(ownerUser.id, demoWorkspace.id, 'ADMIN');
  await ensureMembership(wsUsers['ADMIN'].id, demoWorkspace.id, 'ADMIN');
  await ensureMembership(wsUsers['MEMBER'].id, demoWorkspace.id, 'MEMBER');
  await ensureMembership(wsUsers['VIEWER'].id, demoWorkspace.id, 'VIEWER');
  // Sandbox workspace
  await ensureMembership(ownerUser.id, sandboxWorkspace.id, 'OWNER');
  await ensureMembership(wsUsers['MEMBER'].id, sandboxWorkspace.id, 'MEMBER');
  await ensureMembership(wsUsers['VIEWER'].id, sandboxWorkspace.id, 'VIEWER');

  // ---- Credential for AI node ----
  const credential = await prisma.workspaceCredential.upsert({
    where: { workspaceId_name: { workspaceId: demoWorkspace.id, name: 'openai-prod' } },
    update: {},
    create: {
      workspaceId: demoWorkspace.id,
      name: 'openai-prod',
      provider: 'openai',
      secretCiphertext: encryptSecret('sk-test-flowforge-seed-key'),
    },
  });

  // ---- Workflows: demo workspace ----
  const leadGraph = {
    nodes: [
      node('trigger-1', 'trigger.manual', 'Manual Trigger', 0, 0),
      node('set-lead', 'data.set', 'Normalize lead', 0, 120, { key: 'lead', value: '{{input.lead}}' }),
      node('check-email', 'logic.condition', 'Has valid email?', 0, 240, { key: 'lead.email', operator: 'exists' }),
      node('score', 'data.set', 'Compute score', 0, 380, { key: 'lead.score', value: '{{lead.score}}' }),
      node('enrich', 'code.run', 'Enrich lead data', 220, 380, { code: 'return { enriched: true, source: "clearbit" };', outputKey: 'enrichment', timeoutMs: 2000 }),
      node('notify', 'output.log', 'Notify sales team', 0, 520, { message: 'High-intent lead: {{lead.email}}' }),
      node('skip', 'output.log', 'Skip low-quality lead', -220, 380, { message: 'Lead skipped: missing email' }),
    ],
    edges: [
      edge('e1', 'trigger-1', 'set-lead'),
      edge('e2', 'set-lead', 'check-email'),
      edge('e3', 'check-email', 'score', 'true'),
      edge('e4', 'check-email', 'skip', 'false'),
      edge('e5', 'score', 'enrich'),
      edge('e6', 'enrich', 'notify'),
    ],
  };
  const lead = await seedWorkflow(demoWorkspace.id, 'Lead Scoring Engine', 'Score inbound leads, enrich valid ones and notify sales.', 'ACTIVE', leadGraph.nodes, leadGraph.edges);
  await seedExecutions(lead.version!.id, leadGraph.nodes.map((n) => n.id), Object.fromEntries(leadGraph.nodes.map((n) => [n.id, n.data.nodeType as string])));

  const invoiceGraph = {
    nodes: [
      node('trigger-1', 'trigger.manual', 'Invoice webhook', 0, 0),
      node('validate', 'logic.condition', 'Amount > 0?', 0, 120, { key: 'invoice.amount', operator: 'greater_than', value: 0 }),
      node('build', 'data.set', 'Build invoice payload', 0, 260, { key: 'invoice', value: '{{input.invoice}}' }),
      node('pdf', 'code.run', 'Render PDF', 0, 400, { code: 'return { pdfUrl: "https://files.example.com/inv.pdf" };', outputKey: 'pdf', timeoutMs: 3000 }),
      node('log', 'output.log', 'Log invoice created', 0, 540, { message: 'Invoice {{invoice.number}} generated' }),
      node('reject', 'output.log', 'Reject invalid invoice', -220, 260, { message: 'Invalid invoice amount' }),
    ],
    edges: [
      edge('e1', 'trigger-1', 'validate'),
      edge('e2', 'validate', 'build', 'true'),
      edge('e3', 'validate', 'reject', 'false'),
      edge('e4', 'build', 'pdf'),
      edge('e5', 'pdf', 'log'),
    ],
  };
  const invoice = await seedWorkflow(demoWorkspace.id, 'Invoice Automation', 'Validate invoices and generate PDF documents.', 'ACTIVE', invoiceGraph.nodes, invoiceGraph.edges);
  if (invoice.version) {
    await seedExecutions(invoice.version.id, invoiceGraph.nodes.map((n) => n.id), Object.fromEntries(invoiceGraph.nodes.map((n) => [n.id, n.data.nodeType as string])));
    await seedHistoricalExecutions(invoice.version.id, 90);
  }
  if (lead.version) await seedHistoricalExecutions(lead.version.id, 90);

  const aiGraph = {
    nodes: [
      node('trigger-1', 'trigger.manual', 'Support ticket', 0, 0),
      node('fetch', 'data.get', 'Load ticket', 0, 120, { key: 'ticket', source: 'input.ticket' }),
      node('draft', 'ai.generate', 'Draft reply', 0, 260, {
        credentialId: credential.id,
        model: 'gpt-4o-mini',
        prompt: 'Draft a polite support reply for ticket: {{ticket.subject}}',
        outputKey: 'draftReply',
      }),
      node('log', 'output.log', 'Queue draft for review', 0, 400, { message: 'Draft ready for {{ticket.id}}' }),
    ],
    edges: [edge('e1', 'trigger-1', 'fetch'), edge('e2', 'fetch', 'draft'), edge('e3', 'draft', 'log')],
  };
  const aiFlow = await seedWorkflow(demoWorkspace.id, 'AI Support Reply Drafter', 'Use AI to draft support responses for agent review.', 'ACTIVE', aiGraph.nodes, aiGraph.edges);

  const syncGraph = {
    nodes: [
      node('trigger-1', 'trigger.manual', 'Scheduled sync', 0, 0),
      node('pull', 'code.run', 'Pull remote data', 0, 120, { code: 'return { records: 128 };', outputKey: 'pull', timeoutMs: 4000 }),
      node('merge', 'data.set', 'Merge records', 0, 260, { key: 'sync', value: '{{pull.records}}' }),
      node('log', 'output.log', 'Sync complete', 0, 400, { message: 'Synced {{sync}} records' }),
    ],
    edges: [edge('e1', 'trigger-1', 'pull'), edge('e2', 'pull', 'merge'), edge('e3', 'merge', 'log')],
  };
  const sync = await seedWorkflow(demoWorkspace.id, 'Nightly CRM Sync', 'Pull CRM records and merge them into the warehouse.', 'PAUSED', syncGraph.nodes, syncGraph.edges);

  const churnGraph = {
    nodes: [
      node('trigger-1', 'trigger.manual', 'Daily churn scan', 0, 0),
      node('score', 'data.set', 'Score churn risk', 0, 120, { key: 'risk', value: '{{input.account.riskScore}}' }),
      node('check', 'logic.condition', 'High risk?', 0, 260, { key: 'risk', operator: 'greater_than', value: 70 }),
      node('alert', 'output.log', 'Alert account team', 0, 400, { message: 'Churn risk alert for {{input.account.name}}' }),
      node('ok', 'output.log', 'No action needed', -220, 400, { message: 'Account healthy' }),
    ],
    edges: [edge('e1', 'trigger-1', 'score'), edge('e2', 'score', 'check'), edge('e3', 'check', 'alert', 'true'), edge('e4', 'check', 'ok', 'false')],
  };
  await seedWorkflow(demoWorkspace.id, 'Churn Risk Monitor', 'Flag accounts whose churn risk score crosses the threshold.', 'DRAFT', churnGraph.nodes, churnGraph.edges);
  await seedWorkflow(demoWorkspace.id, 'Meeting Notes Summarizer', 'Summarize meeting transcripts into structured notes.', 'DRAFT', [
    node('trigger-1', 'trigger.manual', 'New transcript', 0, 0),
    node('summarize', 'ai.generate', 'Summarize', 0, 140, { credentialId: credential.id, model: 'gpt-4o-mini', prompt: 'Summarize: {{input.transcript}}', outputKey: 'summary' }),
    node('log', 'output.log', 'Save notes', 0, 280, { message: 'Notes saved' }),
  ], [edge('e1', 'trigger-1', 'summarize'), edge('e2', 'summarize', 'log')]);

  // ---- Workflows: sandbox workspace ----
  const sandboxGraph = {
    nodes: [
      node('trigger-1', 'trigger.manual', 'Manual Trigger', 0, 0),
      node('transform', 'code.run', 'Transform payload', 0, 120, { code: 'return { ok: true };', outputKey: 'result', timeoutMs: 1000 }),
      node('log', 'output.log', 'Done', 0, 260, { message: 'Sandbox run complete' }),
    ],
    edges: [edge('e1', 'trigger-1', 'transform'), edge('e2', 'transform', 'log')],
  };
  await seedWorkflow(sandboxWorkspace.id, 'Sandbox Experiment', 'Playground workflow for testing node behavior.', 'ACTIVE', sandboxGraph.nodes, sandboxGraph.edges);
  await seedWorkflow(sandboxWorkspace.id, 'Webhook Echo Test', 'Echo incoming webhook payloads back to logs.', 'DRAFT', [
    node('trigger-1', 'trigger.manual', 'Webhook trigger', 0, 0),
    node('log', 'output.log', 'Echo payload', 0, 140, { message: 'Received: {{input}}' }),
  ], [edge('e1', 'trigger-1', 'log')]);

  // ---- Schedules ----
  if (sync.workflow) {
    const existingSchedule = await prisma.workflowSchedule.findFirst({ where: { workflowId: sync.workflow.id, cronExpression: '0 2 * * *' } });
    if (!existingSchedule) {
      const schedule = await prisma.workflowSchedule.create({
        data: { workflowId: sync.workflow.id, name: 'Nightly 2 AM sync', cronExpression: '0 2 * * *', timezone: 'UTC', enabled: true, nextRunAt: new Date(Date.now() + 2 * 60 * 60 * 1000) },
      });
      for (const [i, status] of (['DISPATCHED', 'DISPATCHED', 'FAILED'] as const).entries()) {
        await prisma.workflowScheduleRun.create({
          data: {
            scheduleId: schedule.id,
            scheduledFor: new Date(Date.now() - (i + 1) * 24 * 60 * 60 * 1000),
            status,
            error: status === 'FAILED' ? { message: 'Worker unavailable' } : undefined,
          },
        });
      }
    }
  }
  if (lead.version) {
    const existingLeadSchedule = await prisma.workflowSchedule.findFirst({ where: { workflowId: lead.workflow.id, cronExpression: '*/30 * * * *' } });
    if (!existingLeadSchedule) {
      await prisma.workflowSchedule.create({
        data: { workflowId: lead.workflow.id, name: 'Every 30 minutes', cronExpression: '*/30 * * * *', timezone: 'UTC', enabled: true, nextRunAt: new Date(Date.now() + 15 * 60 * 1000) },
      });
    }
  }

  // ---- Webhook endpoint + deliveries ----
  const existingHook = await prisma.webhookEndpoint.findFirst({ where: { workflowId: lead.workflow.id, name: 'Lead ingest' } });
  if (!existingHook) {
    const token = randomBytes(32).toString('base64url');
    const signingSecret = randomBytes(32).toString('base64url');
    const endpoint = await prisma.webhookEndpoint.create({
      data: {
        workflowId: lead.workflow.id,
        name: 'Lead ingest',
        pathTokenHash: hashWebhookToken(token),
        signingSecretCiphertext: encryptWebhookSecret(signingSecret),
        enabled: true,
        lastReceivedAt: new Date(Date.now() - 3600_000),
      },
    });
    for (const [i, status] of (['DISPATCHED', 'DISPATCHED', 'FAILED'] as const).entries()) {
      await prisma.webhookDelivery.create({
        data: {
          endpointId: endpoint.id,
          idempotencyKey: `seed-delivery-${i}-${Date.now()}`,
          status,
          payload: { email: `lead${i}@customer.com`, score: 60 + i * 10 },
          error: status === 'FAILED' ? { message: 'Workflow execution failed' } : undefined,
          receivedAt: new Date(Date.now() - (i + 1) * 3600_000),
        },
      });
    }
    console.log(`\nWebhook endpoint created for "Lead Scoring Engine":`);
    console.log(`  URL token: ${token}`);
    console.log(`  Ingest URL: POST /api/v1/webhooks/${token}`);
    console.log(`  Signing secret: ${signingSecret}`);
  }

  // ---- Suspended user (for admin suspend/reinstate flows) ----
  const suspendedUser = await upsertUser('suspended.user@example.com', 'Suspended User');
  await prisma.user.update({ where: { id: suspendedUser.id }, data: { suspendedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000) } });
  await ensureMembership(suspendedUser.id, demoWorkspace.id, 'VIEWER');

  // ---- Support tickets ----
  const supportAgent = platformUsers['SUPPORT_AGENT'];
  const customers = [wsUsers['ADMIN'], wsUsers['MEMBER'], ownerUser, wsUsers['VIEWER']];
  const ticketSeeds = [
    { subject: 'Workflow execution stuck in QUEUED state', description: 'My Lead Scoring Engine run has been queued for over an hour without starting. Can you check the worker?', category: 'EXECUTION', priority: 'HIGH' as const, status: 'IN_PROGRESS' as const, assignee: supportAgent.id, ageDays: 3 },
    { subject: 'Cannot connect Slack credential', description: 'Saving the Slack workspace credential fails with a validation error even though the token is valid.', category: 'CREDENTIALS', priority: 'MEDIUM' as const, status: 'OPEN' as const, ageDays: 1 },
    { subject: 'Invoice PDF link returns 404', description: 'The generated invoice PDF URL in the output payload returns 404 when customers click it.', category: 'WORKFLOW', priority: 'CRITICAL' as const, status: 'ESCALATED' as const, assignee: supportAgent.id, ageDays: 6 },
    { subject: 'How do I schedule a workflow hourly?', description: 'I want the CRM sync to run every hour instead of nightly. Where is the schedule configured?', category: 'HOW_TO', priority: 'LOW' as const, status: 'RESOLVED' as const, assignee: supportAgent.id, ageDays: 12 },
    { subject: 'Webhook deliveries failing signature check', description: 'All inbound webhook deliveries for the lead ingest endpoint are marked FAILED with signature mismatch.', category: 'WEBHOOK', priority: 'HIGH' as const, status: 'ASSIGNED' as const, assignee: supportAgent.id, ageDays: 2 },
    { subject: 'AI node returns empty draft', description: 'The AI Support Reply Drafter occasionally returns an empty draftReply for long tickets.', category: 'AI', priority: 'MEDIUM' as const, status: 'WAITING_FOR_CUSTOMER' as const, assignee: supportAgent.id, ageDays: 4 },
    { subject: 'Request: export all executions to CSV', description: 'Our compliance team needs a CSV export of last quarter executions. Is this possible?', category: 'FEATURE_REQUEST', priority: 'LOW' as const, status: 'OPEN' as const, ageDays: 0 },
    { subject: 'Login loop after password reset', description: 'After resetting my password I keep getting redirected back to the login page.', category: 'ACCOUNT', priority: 'HIGH' as const, status: 'CLOSED' as const, assignee: supportAgent.id, ageDays: 20 },
    { subject: 'Workspace member cannot see shared workflow', description: 'A MEMBER role user reports the shared workflow is missing from their dashboard.', category: 'PERMISSIONS', priority: 'MEDIUM' as const, status: 'IN_PROGRESS' as const, ageDays: 5 },
    { subject: 'Billing question about AI token usage', description: 'Our AI token usage spiked this month — can you break down which workflow consumed the most?', category: 'BILLING', priority: 'LOW' as const, status: 'OPEN' as const, ageDays: 1 },
  ];
  for (const [i, seed] of ticketSeeds.entries()) {
    const customer = customers[i % customers.length];
    const createdAt = new Date(Date.now() - seed.ageDays * 24 * 60 * 60 * 1000 - i * 3600_000);
    const resolvedAt = seed.status === 'RESOLVED' || seed.status === 'CLOSED' ? new Date(createdAt.getTime() + 2 * 24 * 60 * 60 * 1000) : null;
    const existing = await prisma.supportTicket.findFirst({ where: { subject: seed.subject } });
    if (existing) continue;
    const ticket = await prisma.supportTicket.create({
      data: {
        subject: seed.subject,
        description: seed.description,
        category: seed.category,
        priority: seed.priority,
        status: seed.status,
        customerId: customer.id,
        assigneeId: seed.assignee ?? null,
        resolvedAt,
        closedAt: seed.status === 'CLOSED' ? resolvedAt : null,
        createdAt,
        updatedAt: createdAt,
      },
    });
    await prisma.ticketMessage.create({ data: { ticketId: ticket.id, authorId: customer.id, body: seed.description, createdAt } });
    if (seed.assignee) {
      const replyAt = new Date(createdAt.getTime() + 4 * 3600_000);
      await prisma.ticketMessage.create({
        data: {
          ticketId: ticket.id, authorId: seed.assignee,
          body: 'Thanks for reaching out — I am looking into this now and will update you shortly.',
          createdAt: replyAt < new Date() ? replyAt : new Date(),
        },
      });
    }
  }

  // ---- AI usage history (token analytics) ----
  for (let d = 30; d >= 0; d--) {
    const createdAt = new Date(Date.now() - d * 24 * 60 * 60 * 1000);
    const records = d % 3 === 0 ? 1 : 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < records; i++) {
      const inputTokens = 400 + Math.floor(Math.random() * 3000);
      const outputTokens = 150 + Math.floor(Math.random() * 900);
      await prisma.aIUsageRecord.create({
        data: {
          workspaceId: demoWorkspace.id,
          executionId: `seed-ai-${d}-${i}-${Date.now()}`,
          nodeId: 'draft',
          provider: 'openai',
          model: 'gpt-4o-mini',
          inputTokens,
          outputTokens,
          totalTokens: inputTokens + outputTokens,
          createdAt,
        },
      });
    }
  }

  console.log('\nTest seed completed.');
  console.log('All accounts use password: ' + TEST_PASSWORD);
  console.log('Demo workspace: FlowForge Demo Workspace (flowforge-demo-workspace)');
  console.log('Sandbox workspace: FlowForge Sandbox (flowforge-sandbox)');
}

main()
  .catch((error) => {
    console.error('Test seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
