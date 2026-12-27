import test from 'node:test';
import assert from 'node:assert/strict';
import { SchedulerRunnerService } from './scheduler-runner.service';

function fakePrisma() {
  const count = async () => ({ count: 0 });
  return {
    refreshSession: { deleteMany: count },
    emailVerificationToken: { deleteMany: count },
    passwordResetToken: { deleteMany: count },
    execution: { updateMany: count },
  };
}

function fakeExecutions() {
  return {
    reconcileMissingQueueJobs: async () => ({ scanned: 0, recovered: 0 }),
    dispatchPendingOutbox: async () => ({ scanned: 0, published: 0, deferred: 0, dead: 0 }),
  };
}

function fakeWebhooks() {
  return { dispatchPendingDeliveries: async () => ({ scanned: 0, dispatched: 0, deferred: 0, recovered: 0 }) };
}

function withEnv(vars: Record<string, string | undefined>, fn: () => void) {
  const saved = Object.keys(vars).map((key) => [key, process.env[key]] as const);
  for (const [key, value] of Object.entries(vars)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    fn();
  } finally {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test('does not start a timer when SCHEDULER_DISABLED=true', () => {
  withEnv({ SCHEDULER_DISABLED: 'true', SCHEDULER_INTERVAL_MS: undefined }, () => {
    const service = new SchedulerRunnerService(fakePrisma() as never, { dispatchDue: async () => ({}) } as never, fakeExecutions() as never, fakeWebhooks() as never);
    service.onModuleInit();
    assert.equal((service as unknown as { timer?: unknown }).timer, undefined);
    service.onModuleDestroy();
  });
});

test('does not start a timer when SCHEDULER_INTERVAL_MS is 0', () => {
  withEnv({ SCHEDULER_DISABLED: undefined, SCHEDULER_INTERVAL_MS: '0' }, () => {
    const service = new SchedulerRunnerService(fakePrisma() as never, { dispatchDue: async () => ({}) } as never, fakeExecutions() as never, fakeWebhooks() as never);
    service.onModuleInit();
    assert.equal((service as unknown as { timer?: unknown }).timer, undefined);
    service.onModuleDestroy();
  });
});

test('tick dispatches due schedules and runs maintenance', async () => {
  await withEnvAsync({ SCHEDULER_DISABLED: undefined, SCHEDULER_INTERVAL_MS: '60000' }, async () => {
    let dispatches = 0;
    let webhookDispatches = 0;
    const service = new SchedulerRunnerService(
      fakePrisma() as never,
      { dispatchDue: async () => { dispatches += 1; return { examined: 0, dispatched: 0, failed: 0, skipped: 0 }; } } as never,
      fakeExecutions() as never,
      { dispatchPendingDeliveries: async () => { webhookDispatches += 1; return { scanned: 1, dispatched: 1, deferred: 0, recovered: 0 }; } } as never,
    );
    // Call tick directly: onModuleInit also triggers an immediate async tick.
    await (service as unknown as { tick(): Promise<void> }).tick();
    assert.equal(dispatches, 1);
    assert.equal(webhookDispatches, 1);
  });
});

test('tick skips overlapping runs', async () => {
  await withEnvAsync({ SCHEDULER_DISABLED: undefined, SCHEDULER_INTERVAL_MS: '60000' }, async () => {
    let dispatches = 0;
    const service = new SchedulerRunnerService(
      fakePrisma() as never,
      { dispatchDue: async () => { dispatches += 1; return { examined: 0, dispatched: 0, failed: 0, skipped: 0 }; } } as never,
      fakeExecutions() as never,
      fakeWebhooks() as never,
    ) as unknown as { running: boolean; tick(): Promise<void> };
    service.running = true;
    await service.tick();
    assert.equal(dispatches, 0);
  });
});

async function withEnvAsync(vars: Record<string, string | undefined>, fn: () => Promise<void>) {
  const saved = Object.keys(vars).map((key) => [key, process.env[key]] as const);
  for (const [key, value] of Object.entries(vars)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    await fn();
  } finally {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}
