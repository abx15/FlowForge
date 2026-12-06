import IORedis from 'ioredis';
import { Queue } from 'bullmq';

async function main() {
  const connection = new IORedis(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379', { maxRetriesPerRequest: null });
  const queue = new Queue('workflow-executions', { connection });
  try {
    // Safe no-op until schedule persistence/dispatch is implemented in the scheduling phase.
    console.info('FlowForge scheduler heartbeat', new Date().toISOString());
  } finally {
    await queue.close();
    await connection.quit();
  }
}

void main().catch((error) => { console.error('Scheduler failed', error); process.exitCode = 1; });
