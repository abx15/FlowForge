import IORedis from 'ioredis';
import { Queue } from 'bullmq';
import { PrismaClient } from '@flowforge/database';
import { dispatchDueSchedules } from './scheduler';
import { runBoundedMaintenance } from './maintenance';

function loadLocalEnv(): void {
  try {
    process.loadEnvFile?.();
  } catch {
    // Environment variables may already be injected by the runtime (e.g. Render).
  }
}

async function main() {
  loadLocalEnv();

  const prisma = new PrismaClient();
  const connection = new IORedis(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379', {
    maxRetriesPerRequest: null,
    lazyConnect: true,
    enableReadyCheck: false,
  });
  const queue = new Queue('workflow-executions', { connection });

  try {
    await connection.connect();
    const now = new Date();
    const schedules = await dispatchDueSchedules(prisma, queue, now);
    const maintenance = await runBoundedMaintenance(prisma, now);

    console.info(
      JSON.stringify({
        service: '@flowforge/cron',
        ranAt: now.toISOString(),
        schedules,
        maintenance,
      }),
    );
  } finally {
    await queue.close().catch(() => undefined);
    await connection.quit().catch(() => undefined);
    await prisma.$disconnect().catch(() => undefined);
  }
}

void main().catch((error) => {
  console.error('FlowForge cron job failed', error);
  process.exitCode = 1;
});
