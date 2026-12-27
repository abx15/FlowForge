import test from 'node:test';
import assert from 'node:assert/strict';
import { WebhooksService } from './webhooks.service';

function setup(options: { executionId?: string | null; dispatchFails?: boolean } = {}) {
  const updates: any[] = [];
  const linkedExecutions: any[] = [];
  const dispatchedExisting: string[] = [];
  const prisma: any = {
    webhookEndpoint: { findFirst: async () => ({ id: 'endpoint-1' }) },
    webhookDelivery: {
      updateMany: async ({ where, data }: any) => { updates.push({ where, data }); return { count: 1 }; },
      findFirst: async () => ({ id: 'delivery-1', status: 'FAILED' }),
      findUnique: async () => ({
        id: 'delivery-1', status: 'PROCESSING', executionId: options.executionId ?? null,
        attempts: 1, payload: { orderId: 'o-1' },
        endpoint: { id: 'endpoint-1', workflowId: 'workflow-1' },
      }),
      update: async ({ data, select }: any) => ({ id: 'delivery-1', status: data.status, executionId: data.executionId, receivedAt: new Date() }),
      findMany: async () => [],
    },
  };
  const executions: any = {
    enqueuePublishedWorkflow: async (...args: any[]) => {
      if (options.dispatchFails) throw new Error('temporary database outage');
      linkedExecutions.push(args);
      return { executionId: 'execution-1' };
    },
    dispatchExistingExecution: async (id: string) => {
      if (options.dispatchFails) throw new Error('temporary queue outage');
      dispatchedExisting.push(id);
    },
  };
  const workspaces: any = { assertCanEdit: async () => ({ role: 'OWNER' }) };
  const service = new WebhooksService(prisma, workspaces, executions);
  return { service, prisma, updates, linkedExecutions, dispatchedExisting };
}

test('claims a received delivery and atomically links it to one workflow execution', async () => {
  const { service, linkedExecutions, updates } = setup();
  const result = await service.dispatchDelivery('delivery-1');
  assert.ok(result);
  assert.equal(result.status, 'DISPATCHED');
  assert.equal(result.executionId, 'execution-1');
  assert.equal(linkedExecutions.length, 1);
  assert.equal(linkedExecutions[0][0], 'workflow-1');
  assert.equal(linkedExecutions[0][2], 'delivery-1');
  assert.equal(updates[0].data.status, 'PROCESSING');
  assert.equal(updates[0].data.attempts.increment, 1);
});

test('resumes a delivery that already has an execution instead of creating another', async () => {
  const { service, linkedExecutions, dispatchedExisting } = setup({ executionId: 'execution-existing' });
  const result = await service.dispatchDelivery('delivery-1');
  assert.ok(result);
  assert.equal(result.status, 'DISPATCHED');
  assert.equal(linkedExecutions.length, 0);
  assert.deepEqual(dispatchedExisting, ['execution-existing']);
});

test('returns transient failures to RECEIVED for scheduler retry', async () => {
  const { service, updates } = setup({ dispatchFails: true });
  await assert.rejects(() => service.dispatchDelivery('delivery-1'), /temporary database outage/);
  assert.equal(updates[1].data.status, 'RECEIVED');
  assert.equal(updates[1].data.processingAt, null);
  assert.match(updates[1].data.lastError, /temporary database outage/);
});

test('moves deliveries to FAILED after the retry limit is reached', async () => {
  const { service, prisma, updates } = setup({ dispatchFails: true });
  prisma.webhookDelivery.findUnique = async () => ({
    id: 'delivery-1', status: 'PROCESSING', executionId: null, attempts: 10,
    payload: {}, endpoint: { id: 'endpoint-1', workflowId: 'workflow-1' },
  });
  await assert.rejects(() => service.dispatchDelivery('delivery-1'));
  assert.equal(updates[1].data.status, 'FAILED');
});


test('workspace editors can manually replay only terminal failed deliveries', async () => {
  const { service, updates, linkedExecutions } = setup();
  const result = await service.retryFailedDelivery('user-1', 'workspace-1', 'workflow-1', 'endpoint-1', 'delivery-1');
  assert.ok(result);
  assert.equal(result.status, 'DISPATCHED');
  assert.equal(updates[0].where.status, 'FAILED');
  assert.equal(updates[0].data.status, 'RECEIVED');
  assert.equal(updates[0].data.attempts, 0);
  assert.equal(linkedExecutions.length, 1);
});

test('manual replay rejects deliveries that are not FAILED', async () => {
  const { service, prisma } = setup();
  prisma.webhookDelivery.findFirst = async () => ({ id: 'delivery-1', status: 'DISPATCHED' });
  await assert.rejects(
    () => service.retryFailedDelivery('user-1', 'workspace-1', 'workflow-1', 'endpoint-1', 'delivery-1'),
    /Only FAILED webhook deliveries/,
  );
});
