import { createServer } from 'node:http';
import { Worker, type Job } from 'bullmq';
import IORedis from 'ioredis';
import { Prisma, PrismaClient } from '@flowforge/database';

type GraphNode = { id: string; type?: string; data?: Record<string, unknown> };
type GraphEdge = { source: string; target: string };
type WorkflowGraph = { nodes?: GraphNode[]; edges?: GraphEdge[] };
const prisma = new PrismaClient();
const connection = new IORedis(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379', { maxRetriesPerRequest: null });

function orderGraph(nodes: GraphNode[], edges: GraphEdge[]) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const incoming = new Map(nodes.map((node) => [node.id, 0]));
  const outgoing = new Map(nodes.map((node) => [node.id, [] as string[]]));
  for (const edge of edges) {
    if (!byId.has(edge.source) || !byId.has(edge.target)) throw new Error('Workflow graph contains an edge connected to a missing node.');
    outgoing.get(edge.source)!.push(edge.target);
    incoming.set(edge.target, incoming.get(edge.target)! + 1);
  }
  const ready = nodes.filter((node) => incoming.get(node.id) === 0).map((node) => node.id);
  const ordered: GraphNode[] = [];
  while (ready.length) {
    const id = ready.shift()!;
    ordered.push(byId.get(id)!);
    for (const target of outgoing.get(id)!) {
      incoming.set(target, incoming.get(target)! - 1);
      if (incoming.get(target) === 0) ready.push(target);
    }
  }
  if (ordered.length !== nodes.length) throw new Error('Workflow graph contains a cycle.');
  return ordered;
}

async function execute(job: Job<{ executionId: string }>) {
  const execution = await prisma.execution.findUnique({ where: { id: job.data.executionId }, include: { workflowVersion: true } });
  if (!execution) throw new Error('Execution record was not found.');
  await prisma.execution.update({ where: { id: execution.id }, data: { status: 'RUNNING', startedAt: new Date(), error: undefined } });
  try {
    const graph = execution.workflowVersion.graph as WorkflowGraph;
    const nodes = Array.isArray(graph.nodes) ? graph.nodes : [];
    const edges = Array.isArray(graph.edges) ? graph.edges : [];
    if (!nodes.length) throw new Error('Cannot execute an empty workflow.');
    const ordered = orderGraph(nodes, edges);
    const state: Record<string, unknown> = execution.input && typeof execution.input === 'object' && !Array.isArray(execution.input) ? { ...(execution.input as Record<string, unknown>) } : {};
    const logs: Array<{ nodeId: string; message: string }> = [];
    for (const node of ordered) {
      const data = node.data ?? {};
      const nodeType = typeof data.nodeType === 'string' ? data.nodeType : node.type === 'input' ? 'trigger.manual' : 'output.log';
      if (nodeType === 'trigger.manual') continue;
      if (nodeType === 'data.set') {
        const key = data.key;
        if (typeof key !== 'string' || !key.trim()) throw new Error(`Set node ${node.id} needs a key.`);
        state[key] = data.value ?? null;
        continue;
      }
      if (nodeType === 'output.log') {
        const message = typeof data.message === 'string' ? data.message : typeof data.label === 'string' ? data.label : 'Workflow step completed';
        logs.push({ nodeId: node.id, message });
        continue;
      }
      throw new Error(`Unsupported node type: ${nodeType}`);
    }
    const output = { state, logs, processedNodes: ordered.length };
    await prisma.execution.update({ where: { id: execution.id }, data: { status: 'SUCCEEDED', output: output as Prisma.InputJsonValue, finishedAt: new Date() } });
    return output;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Workflow execution failed.';
    await prisma.execution.update({ where: { id: execution.id }, data: { status: 'FAILED', error: { message }, finishedAt: new Date() } });
    throw error;
  }
}

const worker = new Worker('workflow-executions', execute, { connection, concurrency: Number(process.env.WORKER_CONCURRENCY ?? 5) });

// Render free web services must expose an HTTP port. This endpoint also gives
// external monitors a lightweight way to keep the worker process warm.
const healthServer = createServer(async (req, res) => {
  if (req.url !== '/health' && req.url !== '/') {
    res.writeHead(404).end('Not found');
    return;
  }
  try {
    const redisStatus = await connection.ping();
    res.writeHead(redisStatus === 'PONG' ? 200 : 503, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ service: 'flowforge-worker', status: redisStatus === 'PONG' ? 'ok' : 'degraded', timestamp: new Date().toISOString() }));
  } catch {
    res.writeHead(503, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ service: 'flowforge-worker', status: 'degraded' }));
  }
});
healthServer.listen(Number(process.env.PORT ?? 10000), '0.0.0.0');
worker.on('completed', (job) => console.info('Execution completed', job.id));
worker.on('failed', (job, error) => console.error('Execution failed', job?.id, error));

async function shutdown() {
  await worker.close();
  await connection.quit();
  await prisma.$disconnect();
}
process.on('SIGTERM', () => void shutdown());
process.on('SIGINT', () => void shutdown());
console.info('FlowForge execution worker started');
