import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { WorkflowExecutionService } from './execution.service';

function setup(execution: any, canEdit = true) {
  process.env.REDIS_URL = 'redis://127.0.0.1:6399';
  const created: any[] = [];
  const queued: any[] = [];
  const prisma: any = {
    execution: {
      findFirst: async () => execution,
      create: async ({ data }: any) => { created.push(data); return { id: 'exec-new', ...data }; },
      update: async () => ({}),
    },
  };
  const workspaces: any = {
    assertCanEdit: async () => { if (!canEdit) throw new ForbiddenException('no'); },
  };
  const service: any = new WorkflowExecutionService(prisma, workspaces);
  service.connection.disconnect(); // no real Redis in unit tests
  service.queue = { add: async (...args: any[]) => { queued.push(args); }, close: async () => undefined };
  return { service: service as WorkflowExecutionService, created, queued };
}

const failed = (extra: any = {}) => ({
  id: 'exec-old', status: 'FAILED', input: { lead: 'ada' }, workflowVersionId: 'ver-2',
  workflowVersion: { workflow: { status: 'ACTIVE' } }, ...extra,
});

test('retry re-runs the same version with the same input and queues it', async () => {
  const { service, created, queued } = setup(failed());
  const result = await service.retry('u', 'w', 'exec-old');
  assert.deepEqual(created[0], { workflowVersionId: 'ver-2', input: { lead: 'ada' } });
  assert.equal(queued[0][0], 'execute-workflow');
  assert.equal(queued[0][1].executionId, 'exec-new');
  assert.equal(result.retryOf, 'exec-old');
});

test('retry is rejected for running/succeeded executions and archived workflows', async () => {
  await assert.rejects(() => setup(failed({ status: 'RUNNING' })).service.retry('u', 'w', 'x'), BadRequestException);
  await assert.rejects(() => setup(failed({ status: 'SUCCEEDED' })).service.retry('u', 'w', 'x'), BadRequestException);
  await assert.rejects(() => setup(failed({ workflowVersion: { workflow: { status: 'ARCHIVED' } } })).service.retry('u', 'w', 'x'), BadRequestException);
});

test('retry hides executions from other workspaces and enforces edit rights', async () => {
  await assert.rejects(() => setup(null).service.retry('u', 'w', 'x'), NotFoundException);
  await assert.rejects(() => setup(failed(), false).service.retry('u', 'w', 'x'), ForbiddenException);
});
