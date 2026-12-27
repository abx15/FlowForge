import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { WorkflowExecutionService } from './execution.service';

function setup(execution: any, canEdit = true, queueFails = false) {
  process.env.REDIS_URL = 'redis://127.0.0.1:6399';
  const created: any[] = [];
  const outboxCreated: any[] = [];
  const queued: any[] = [];
  const outboxUpdates: any[] = [];
  const audits: any[] = [];
  const webhookLinks: any[] = [];
  const prisma: any = {
    execution: {
      findFirst: async () => execution,
      create: async ({ data }: any) => { created.push(data); return { id: 'exec-new', ...data }; },
      update: async () => ({}),
      updateMany: async () => ({ count: 1 }),
    },
    workflow: { findFirst: async () => ({ id: 'workflow-1' }) },
    workflowVersion: { findFirst: async () => ({ id: 'published-version', version: 3 }) },
    webhookDelivery: { updateMany: async ({ where, data }: any) => { webhookLinks.push({ where, data }); return { count: 1 }; } },
    executionOutbox: {
      create: async ({ data }: any) => { outboxCreated.push(data); return { id: 'outbox-new', ...data }; },
      findUnique: async () => ({ id: 'outbox-new', executionId: 'exec-new', status: 'PENDING', attempts: 0 }),
      updateMany: async ({ data }: any) => { outboxUpdates.push(data); return { count: 1 }; },
      findMany: async () => [],
    },
    auditLog: { create: async ({ data }: any) => { audits.push(data); return data; } },
    $transaction: async (callback: (tx: any) => Promise<any>) => callback(prisma),
  };
  const workspaces: any = {
    assertCanEdit: async () => { if (!canEdit) throw new ForbiddenException('no'); },
  };
  const service: any = new WorkflowExecutionService(prisma, workspaces);
  service.connection.disconnect(); // no real Redis in unit tests
  const queue: any = {
    getWaitingCount: async () => 4,
    getActiveCount: async () => 2,
    getFailedCount: async () => 1,
    getDelayedCount: async () => 3,
    getJob: async () => null,
    add: async (...args: any[]) => {
      if (queueFails) throw new Error('Redis unavailable');
      queued.push(args);
    },
    close: async () => undefined,
  };
  service.queue = queue;
  return { service: service as WorkflowExecutionService, created, outboxCreated, queued, outboxUpdates, prisma, queue, audits, webhookLinks };
}

const failed = (extra: any = {}) => ({
  id: 'exec-old', status: 'FAILED', input: { lead: 'ada' }, workflowVersionId: 'ver-2',
  workflowVersion: { workflow: { status: 'ACTIVE' } }, ...extra,
});

test('retry creates execution and outbox atomically, then queues the same version/input', async () => {
  const { service, created, outboxCreated, queued, outboxUpdates } = setup(failed());
  const result = await service.retry('u', 'w', 'exec-old');
  assert.deepEqual(created[0], { workflowVersionId: 'ver-2', input: { lead: 'ada' } });
  assert.deepEqual(outboxCreated[0], { executionId: 'exec-new' });
  assert.equal(queued[0][0], 'execute-workflow');
  assert.equal(queued[0][1].executionId, 'exec-new');
  assert.equal(queued[0][2].jobId, 'exec-new');
  assert.equal(outboxUpdates[0].status, 'PUBLISHED');
  assert.equal(result.retryOf, 'exec-old');
});

test('queue outage leaves a durable pending outbox event for the scheduler to retry', async () => {
  const { service, outboxCreated, queued, outboxUpdates } = setup(failed(), true, true);
  const result = await service.retry('u', 'w', 'exec-old');
  assert.equal(result.status, 'QUEUED');
  assert.deepEqual(outboxCreated[0], { executionId: 'exec-new' });
  assert.equal(queued.length, 0);
  assert.equal(outboxUpdates[0].attempts, 1);
  assert.equal(outboxUpdates[0].status, 'PENDING');
  assert.ok(outboxUpdates[0].availableAt instanceof Date);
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


test('reconciliation reopens only published outbox events whose old queued job is missing', async () => {
  const { service, prisma, outboxUpdates, queue } = setup(failed());
  prisma.executionOutbox.findMany = async () => [
    { id: 'outbox-old', executionId: 'exec-old' },
  ];
  const result = await service.reconcileMissingQueueJobs(10, 90_000);
  assert.deepEqual(result, { scanned: 1, recovered: 1 });
  assert.equal(outboxUpdates[0].status, 'PENDING');
  assert.equal(outboxUpdates[0].publishedAt, null);
});

test('reconciliation does not reopen events while the BullMQ job still exists', async () => {
  const { service, prisma, outboxUpdates, queue } = setup(failed());
  prisma.executionOutbox.findMany = async () => [
    { id: 'outbox-old', executionId: 'exec-old' },
  ];
  queue.getJob = async () => ({ id: 'exec-old' });
  const result = await service.reconcileMissingQueueJobs(10, 90_000);
  assert.deepEqual(result, { scanned: 1, recovered: 0 });
  assert.equal(outboxUpdates.length, 0);
});


test('dead-letter replay restores only exhausted dispatches and records the admin actor', async () => {
  const { service, prisma, outboxUpdates, queued, audits } = setup(failed());
  let lookup = 0;
  prisma.executionOutbox.findUnique = async () => {
    lookup += 1;
    if (lookup === 1) return {
      id: 'outbox-dead', executionId: 'exec-old', status: 'DEAD',
      execution: { status: 'FAILED', error: { code: 'OUTBOX_DISPATCH_EXHAUSTED' } },
    };
    return { id: 'outbox-dead', executionId: 'exec-old', status: 'PENDING', attempts: 0 };
  };
  const result = await service.replayDeadLetter('outbox-dead', 'admin-1');
  assert.deepEqual(result, { success: true, outboxId: 'outbox-dead', executionId: 'exec-old', status: 'QUEUED' });
  assert.equal(outboxUpdates[0].status, 'PENDING');
  assert.equal(queued[0][2].jobId, 'exec-old');
  assert.equal(audits[0].actorId, 'admin-1');
  assert.equal(audits[0].action, 'EXECUTION_OUTBOX_REPLAYED');
});


test('published webhook execution and outbox are linked to the delivery in the same transaction', async () => {
  const { service, created, outboxCreated, queued, webhookLinks } = setup(failed());
  const result = await service.enqueuePublishedWorkflow('workflow-1', { payload: { id: 'order-1' } }, 'delivery-1');
  assert.equal(result.executionId, 'exec-new');
  assert.deepEqual(created[0], { workflowVersionId: 'published-version', input: { payload: { id: 'order-1' } } });
  assert.deepEqual(outboxCreated[0], { executionId: 'exec-new' });
  assert.deepEqual(webhookLinks[0], {
    where: { id: 'delivery-1', executionId: null, status: 'PROCESSING' },
    data: { executionId: 'exec-new' },
  });
  assert.equal(queued[0][2].jobId, 'exec-new');
});


test('queue health reports Redis, worker heartbeat, and BullMQ queue counts', async () => {
  const { service } = setup(failed());
  (service as any).connection = {
    ping: async () => 'PONG',
    get: async () => String(Date.now()),
  };
  const health = await service.getQueueHealth();
  assert.equal(health.redis, 'ok');
  assert.equal(health.worker, 'ok');
  assert.deepEqual(health.counts, { waiting: 4, active: 2, failed: 1, delayed: 3 });
});

test('queue health marks an expired worker heartbeat as stale', async () => {
  const { service } = setup(failed());
  (service as any).connection = {
    ping: async () => 'PONG',
    get: async () => String(Date.now() - 120_000),
  };
  const health = await service.getQueueHealth();
  assert.equal(health.redis, 'ok');
  assert.equal(health.worker, 'stale');
});
