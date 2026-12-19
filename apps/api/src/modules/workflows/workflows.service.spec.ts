import test from 'node:test';
import assert from 'node:assert/strict';
import { ConflictException } from '@nestjs/common';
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
  return { service: new WorkflowsService(prisma, workspaces), calls, prisma, tx };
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
