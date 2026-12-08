import { createServer } from 'node:http';
import { Worker, type Job } from 'bullmq';
import IORedis from 'ioredis';
import { Prisma, PrismaClient } from '@flowforge/database';

type GraphNode = { id: string; type?: string; data?: Record<string, unknown>; position?: { x: number; y: number } };
type GraphEdge = { id?: string; source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null };
type WorkflowGraph = { nodes?: GraphNode[]; edges?: GraphEdge[] };
type ExecutionJob = { executionId: string };
const redisUrl = process.env.REDIS_URL;
if (!redisUrl) throw new Error('REDIS_URL is required by the FlowForge worker.');
const concurrency = Number(process.env.WORKER_CONCURRENCY ?? 3);
if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 20) {
  throw new Error('WORKER_CONCURRENCY must be an integer between 1 and 20.');
}
const prisma = new PrismaClient();
const connection = new IORedis(redisUrl, { maxRetriesPerRequest: null, enableReadyCheck: true });

function orderGraph(nodes: GraphNode[], edges: GraphEdge[]) {
  if (!nodes.length) throw new Error('Cannot execute an empty workflow.');
  if (nodes.length > 500 || edges.length > 1500) throw new Error('Workflow exceeds the current execution graph limits.');
  const byId = new Map<string, GraphNode>();
  for (const node of nodes) {
    if (!node.id || byId.has(node.id)) throw new Error('Workflow contains a missing or duplicate node id.');
    byId.set(node.id, node);
  }
  const incoming = new Map(nodes.map((node) => [node.id, 0]));
  const outgoing = new Map(nodes.map((node) => [node.id, [] as string[]]));
  for (const edge of edges) {
    if (!byId.has(edge.source) || !byId.has(edge.target)) {
      throw new Error('Workflow graph contains an edge connected to a missing node.');
    }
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

const asJson = (value: unknown): Prisma.InputJsonValue =>
  JSON.parse(JSON.stringify(value ?? null)) as Prisma.InputJsonValue;

async function execute(job: Job<ExecutionJob>) {
  const attempt = job.attemptsMade + 1;
  const execution = await prisma.execution.findUnique({
    where: { id: job.data.executionId },
    include: { workflowVersion: true },
  });
  if (!execution) throw new Error('Execution record was not found.');
  if (execution.status === 'CANCELLED' || execution.cancelRequestedAt) {
    await prisma.execution.update({ where: { id: execution.id }, data: { status: 'CANCELLED', finishedAt: new Date() } });
    return { cancelled: true };
  }
  await prisma.execution.update({
    where: { id: execution.id },
    data: { status: 'RUNNING', startedAt: execution.startedAt ?? new Date(), finishedAt: null, attemptCount: attempt, error: Prisma.DbNull },
  });

  let activeStepId: string | undefined;
  try {
    const graph = execution.workflowVersion.graph as WorkflowGraph;
    const nodes = Array.isArray(graph.nodes) ? graph.nodes : [];
    const edges = Array.isArray(graph.edges) ? graph.edges : [];
    const ordered = orderGraph(nodes, edges);
    const state: Record<string, unknown> =
      execution.input && typeof execution.input === 'object' && !Array.isArray(execution.input)
        ? { ...(execution.input as Record<string, unknown>) }
        : {};
    const logs: Array<{ nodeId: string; message: string; at: string }> = [];
    const activeEdges = new Set<number>();
    const incomingByTarget = new Map<string, Array<{ edge: GraphEdge; index: number }>>();
    edges.forEach((edge, index) => {
      const list = incomingByTarget.get(edge.target) ?? [];
      list.push({ edge, index });
      incomingByTarget.set(edge.target, list);
    });

    for (const [index, node] of ordered.entries()) {
      const latest = await prisma.execution.findUnique({
        where: { id: execution.id },
        select: { cancelRequestedAt: true, status: true },
      });
      if (latest?.cancelRequestedAt || latest?.status === 'CANCELLED') {
        await prisma.execution.update({ where: { id: execution.id }, data: { status: 'CANCELLED', finishedAt: new Date() } });
        return { cancelled: true, processedNodes: index };
      }

      const data = node.data ?? {};
      const nodeType = typeof data.nodeType === 'string'
        ? data.nodeType
        : node.type === 'input' ? 'trigger.manual' : 'output.log';
      const incomingEdges = incomingByTarget.get(node.id) ?? [];
      const shouldRun = incomingEdges.length === 0 || incomingEdges.some(({ index: edgeIndex }) => activeEdges.has(edgeIndex));
      const stepInput = { state: { ...state }, config: data };
      if (!shouldRun) {
        await prisma.executionStep.upsert({
          where: { executionId_nodeId_attempt: { executionId: execution.id, nodeId: node.id, attempt } },
          create: {
            executionId: execution.id, nodeId: node.id, nodeType, stepOrder: index, attempt,
            status: 'SKIPPED', input: asJson(stepInput),
            output: asJson({ reason: 'No active incoming branch.' }), finishedAt: new Date(),
          },
          update: {
            nodeType, stepOrder: index, status: 'SKIPPED', input: asJson(stepInput),
            output: asJson({ reason: 'No active incoming branch.' }), error: Prisma.DbNull,
            startedAt: null, finishedAt: new Date(),
          },
        });
        continue;
      }
      const step = await prisma.executionStep.upsert({
        where: { executionId_nodeId_attempt: { executionId: execution.id, nodeId: node.id, attempt } },
        create: {
          executionId: execution.id, nodeId: node.id, nodeType, stepOrder: index,
          attempt, status: 'RUNNING', input: asJson(stepInput), startedAt: new Date(),
        },
        update: {
          nodeType, stepOrder: index, status: 'RUNNING', input: asJson(stepInput),
          output: Prisma.DbNull, error: Prisma.DbNull, startedAt: new Date(), finishedAt: null,
        },
      });
      activeStepId = step.id;
      let stepOutput: unknown = null;
      let branchResult: boolean | undefined;

      if (nodeType === 'trigger.manual') {
        stepOutput = { accepted: true };
      } else if (nodeType === 'data.set') {
        const key = data.key;
        if (typeof key !== 'string' || !key.trim()) throw new Error(`Set node ${node.id} needs a non-empty key.`);
        state[key] = data.value ?? null;
        stepOutput = { key, value: state[key] };
      } else if (nodeType === 'data.get') {
        const key = data.key;
        if (typeof key !== 'string' || !key.trim()) throw new Error(`Get node ${node.id} needs a non-empty key.`);
        stepOutput = { key, value: state[key] ?? null };
        if (typeof data.outputKey === 'string' && data.outputKey.trim()) state[data.outputKey] = state[key] ?? null;
      } else if (nodeType === 'logic.condition') {
        const key = data.key;
        if (typeof key !== 'string' || !key.trim()) throw new Error(`Condition node ${node.id} needs a state key.`);
        const actual = state[key];
        const operator = typeof data.operator === 'string' ? data.operator : 'exists';
        const expected = data.value;
        let passed = false;
        switch (operator) {
          case 'exists': passed = actual !== undefined && actual !== null; break;
          case 'equals': passed = actual === expected; break;
          case 'not_equals': passed = actual !== expected; break;
          case 'contains': passed = typeof actual === 'string' ? actual.includes(String(expected ?? '')) : Array.isArray(actual) && actual.includes(expected); break;
          case 'greater_than': passed = typeof actual === 'number' && typeof expected === 'number' && actual > expected; break;
          case 'less_than': passed = typeof actual === 'number' && typeof expected === 'number' && actual < expected; break;
          default: throw new Error(`Condition node ${node.id} uses unsupported operator: ${operator}`);
        }
        state[`condition:${node.id}`] = passed;
        branchResult = passed;
        stepOutput = { key, operator, passed };
      } else if (nodeType === 'output.log') {
        const message = typeof data.message === 'string'
          ? data.message
          : typeof data.label === 'string' ? data.label : 'Workflow step completed';
        logs.push({ nodeId: node.id, message, at: new Date().toISOString() });
        stepOutput = { message };
      } else {
        throw new Error(`Unsupported node type: ${nodeType}`);
      }

      await prisma.executionStep.update({
        where: { id: step.id },
        data: { status: 'SUCCEEDED', output: asJson(stepOutput), finishedAt: new Date() },
      });
      edges.forEach((edge, edgeIndex) => {
        if (edge.source !== node.id) return;
        if (branchResult !== undefined && edge.sourceHandle) {
          const handle = edge.sourceHandle.toLowerCase();
          const isTrueHandle = ['true', 'yes', '1'].includes(handle);
          const isFalseHandle = ['false', 'no', '0'].includes(handle);
          if (!isTrueHandle && !isFalseHandle) throw new Error(`Condition node ${node.id} has an unsupported branch handle: ${edge.sourceHandle}`);
          if ((branchResult && !isTrueHandle) || (!branchResult && !isFalseHandle)) return;
        }
        activeEdges.add(edgeIndex);
      });
      activeStepId = undefined;
    }

    const finalState = await prisma.execution.findUnique({ where: { id: execution.id }, select: { cancelRequestedAt: true, status: true } });
    if (finalState?.cancelRequestedAt || finalState?.status === 'CANCELLED') {
      await prisma.execution.update({ where: { id: execution.id }, data: { status: 'CANCELLED', finishedAt: new Date() } });
      return { cancelled: true, processedNodes: ordered.length };
    }
    const output = { state, logs, processedNodes: ordered.length, attempt };
    await prisma.execution.update({
      where: { id: execution.id },
      data: { status: 'SUCCEEDED', output: asJson(output), error: Prisma.DbNull, finishedAt: new Date() },
    });
    return output;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Workflow execution failed.';
    if (activeStepId) {
      await prisma.executionStep.update({
        where: { id: activeStepId },
        data: { status: 'FAILED', error: asJson({ message }), finishedAt: new Date() },
      }).catch(() => undefined);
    }
    const maxAttempts = Number(job.opts.attempts ?? 1);
    await prisma.execution.update({
      where: { id: execution.id },
      data: {
        status: attempt >= maxAttempts ? 'FAILED' : 'QUEUED',
        error: asJson({ message, attempt, willRetry: attempt < maxAttempts }),
        finishedAt: attempt >= maxAttempts ? new Date() : null,
      },
    });
    throw error;
  }
}

const worker = new Worker<ExecutionJob>('workflow-executions', execute, {
  connection,
  concurrency,
  lockDuration: 120_000,
  stalledInterval: 30_000,
  maxStalledCount: 1,
});

const healthServer = createServer(async (req, res) => {
  if (req.url !== '/health' && req.url !== '/') {
    res.writeHead(404).end('Not found');
    return;
  }
  try {
    const redisStatus = await connection.ping();
    const dbStatus = await prisma.$queryRaw`SELECT 1`;
    const ok = redisStatus === 'PONG' && Array.isArray(dbStatus);
    res.writeHead(ok ? 200 : 503, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ service: 'flowforge-worker', status: ok ? 'ok' : 'degraded', timestamp: new Date().toISOString() }));
  } catch {
    res.writeHead(503, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ service: 'flowforge-worker', status: 'degraded' }));
  }
});
healthServer.listen(Number(process.env.PORT ?? 10000), '0.0.0.0');
worker.on('completed', (job) => console.info('Execution completed', job.id));
worker.on('failed', (job, error) => console.error('Execution failed', job?.id, error));

async function shutdown() {
  healthServer.close();
  await worker.close();
  await connection.quit();
  await prisma.$disconnect();
}
process.on('SIGTERM', () => void shutdown());
process.on('SIGINT', () => void shutdown());
console.info('FlowForge execution worker started');
