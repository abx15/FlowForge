import { Worker } from 'bullmq';
import IORedis from 'ioredis';

const connection = new IORedis(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379', { maxRetriesPerRequest: null });
const worker = new Worker('workflow-executions', async (job) => {
  // Execution graph evaluation is implemented in the workflow-engine phase.
  // Fail loudly rather than marking a workflow as successful without execution.
  throw new Error(`Workflow execution engine is not configured yet (job ${job.id ?? 'unknown'}).`);
}, { connection, concurrency: Number(process.env.WORKER_CONCURRENCY ?? 5) });

worker.on('completed', (job) => console.info('Execution job completed', job.id));
worker.on('failed', (job, error) => console.error('Execution job failed', job?.id, error));

async function shutdown() {
  await worker.close();
  await connection.quit();
}
process.on('SIGTERM', () => void shutdown());
process.on('SIGINT', () => void shutdown());
console.info('FlowForge worker started');
