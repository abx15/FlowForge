import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { WorkflowsService } from './workflows.service';

const graph = {
  nodes: [
    { id: 'trigger', type: 'input', data: { nodeType: 'trigger.manual', label: 'Manual Trigger' } },
    { id: 'log', type: 'default', data: { nodeType: 'output.log', label: 'Log', message: 'Done' } },
  ],
  edges: [{ id: 'edge-1', source: 'trigger', target: 'log' }],
  viewport: { x: 0, y: 0, zoom: 1 },
};

function setup() {
  const calls: string[] = [];
  const tx = {
    workflowVersion: {
      findFirst: async () => ({ id: 'latest-v2', version: 2, graph }),
      create: async ({ data }: any) => { calls.push('version.create'); return { id: 'created-v3', ...data }; },
      update: async () => { calls.push('version.update'); return {}; },
    },
    workflow: {
      update: async ({ data }: any) => { calls.push('workflow.update:' + data.status); return { id: 'workflow-1', ...data }; },
    },
  };
  const prisma: any = {
    workflow: {
      findFirst: async () => ({ id: 'workflow-1', status: 'DRAFT', versions: [{ id: 'v1', version: 1, graph }] }),
    },
    workflowVersion: { findFirst: async () => ({ graph }) },
    $transaction: async (callback: (client: any) => Promise<unknown>) => callback(tx),
  };
  const workspaces: any = { assertCanEdit: async () => undefined, assertMember: async () => undefined };
  const cache: any = { get: async () => undefined, set: async () => undefined, del: async () => undefined, enabled: false };
  return { service: new WorkflowsService(prisma, workspaces, cache), calls, prisma, tx };
}

test('rejects a stale graph save when another editor has created a newer version', async () => {
  const { service } = setup();
  await assert.rejects(
    () => service.update('user-1', 'workspace-1', 'workflow-1', { graph, expectedVersion: 1 }),
    ConflictException,
  );
});

test('restores an older graph as a new immutable draft version', async () => {
  const { service, calls } = setup();
  const result = await service.restoreVersion('user-1', 'workspace-1', 'workflow-1', 1);
  assert.equal((result as any).version, 3);
  assert.equal((result as any).status, 'DRAFT');
  assert.deepEqual(calls, ['version.create', 'workflow.update:DRAFT']);
});

test('publishes only when the version loaded for publishing is still the latest', async () => {
  const { service } = setup();
  await assert.rejects(() => service.publish('user-1', 'workspace-1', 'workflow-1'), ConflictException);
});

test('duplicate creates a fresh draft copy of the latest graph', async () => {
  const { service, prisma } = setup();
  let created: any;
  prisma.workflow.create = async (args: any) => { created = args; return { id: 'workflow-2', ...args.data }; };
  prisma.workflow.findFirst = async () => ({ id: 'workflow-1', name: 'Lead intake', description: 'd', status: 'ACTIVE', versions: [{ id: 'v2', version: 2, graph }] });
  await service.duplicate('user-1', 'workspace-1', 'workflow-1');
  assert.equal(created.data.name, 'Lead intake (copy)');
  assert.equal(created.data.versions.create.version, 1);
  assert.deepEqual(created.data.versions.create.graph, graph);
  assert.equal(created.data.status, undefined);
});

test('duplicate keeps names within the 100 character limit', async () => {
  const { service, prisma } = setup();
  let created: any;
  prisma.workflow.create = async (args: any) => { created = args; return {}; };
  prisma.workflow.findFirst = async () => ({ id: 'w', name: 'x'.repeat(100), description: null, status: 'DRAFT', versions: [{ id: 'v1', version: 1, graph }] });
  await service.duplicate('user-1', 'workspace-1', 'w');
  assert.ok(created.data.name.length <= 100);
  assert.ok(created.data.name.endsWith(' (copy)'));
});

test('permanent delete is limited to owners/admins and archived workflows', async () => {
  const del = (role: string, status: string) => {
    const { service, prisma } = setup();
    const removed: string[] = [];
    (service as any).workspaces = { assertMember: async () => ({ role }) };
    prisma.workflow.findFirst = async () => ({ id: 'w', status });
    prisma.$transaction = async (cb: any) => cb({ execution: { deleteMany: async () => { removed.push('executions'); } }, workflow: { delete: async () => { removed.push('workflow'); } } });
    return { run: () => service.remove('u', 'ws', 'w'), removed };
  };
  await assert.rejects(() => del('MEMBER', 'ARCHIVED').run(), ForbiddenException);
  await assert.rejects(() => del('OWNER', 'ACTIVE').run(), BadRequestException);
  const ok = del('ADMIN', 'ARCHIVED');
  await ok.run();
  assert.deepEqual(ok.removed, ['executions', 'workflow']);
});
