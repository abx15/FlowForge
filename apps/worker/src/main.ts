import { createServer } from 'node:http';
import { Worker, type Job } from 'bullmq';
import IORedis from 'ioredis';
import { Prisma, PrismaClient, decryptSecret } from '@flowforge/database';
import { executeSandboxedCode } from '@flowforge/sandbox';
import { sendSlackMessage, slackClientMessageId } from './integrations/slack';
import { dispatchGitHubRepositoryEvent } from './integrations/github';
import { appendGoogleSheetRows } from './integrations/google-sheets';
import { sendGmailMessage } from './integrations/gmail';
import { orderGraph, evaluateCondition, isConditionEdgeEnabled, interpolateTemplate, type WorkflowGraph, type GraphEdge } from '@flowforge/workflow-engine';
import { performHttpRequest } from './http';
import { replayStep } from './replay';
type ExecutionJob = { executionId: string };

function loadLocalEnv(): void {
  // Mirrors Next.js precedence: most specific file wins; first loaded takes effect.
  const nodeEnv = process.env.NODE_ENV;
  const candidates = nodeEnv
    ? [`.env.${nodeEnv}.local`, '.env.local', `.env.${nodeEnv}`, '.env']
    : ['.env.local', '.env'];
  for (const file of candidates) {
    try {
      process.loadEnvFile?.(file);
    } catch {
      // Try the next candidate; env vars may also be injected by the runtime (e.g. Render).
    }
  }
}

loadLocalEnv();

const redisUrl = process.env.REDIS_URL;
if (!redisUrl) throw new Error('REDIS_URL is required by the FlowForge worker.');
const concurrency = Number(process.env.WORKER_CONCURRENCY ?? 3);
if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 20) {
  throw new Error('WORKER_CONCURRENCY must be an integer between 1 and 20.');
}
const executionTimeoutMs = Number(process.env.EXECUTION_TIMEOUT_MS ?? 300_000);
if (!Number.isInteger(executionTimeoutMs) || executionTimeoutMs < 1_000 || executionTimeoutMs > 3_600_000) {
  throw new Error('EXECUTION_TIMEOUT_MS must be between 1000 and 3600000.');
}
const prisma = new PrismaClient();
const connection = new IORedis(redisUrl, { maxRetriesPerRequest: null, enableReadyCheck: true });

const asJson = (value: unknown): Prisma.InputJsonValue =>
  JSON.parse(JSON.stringify(value ?? null)) as Prisma.InputJsonValue;

async function execute(job: Job<ExecutionJob>) {
  const attempt = job.attemptsMade + 1;
  const timeoutMs = executionTimeoutMs;
  const attemptStartedAt = Date.now();
  const execution = await prisma.execution.findUnique({
    where: { id: job.data.executionId },
    include: { workflowVersion: { include: { workflow: { select: { workspaceId: true } } } } },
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

    // Steps that already succeeded are replayed, so a retry does not repeat their side effects.
    const succeeded = await prisma.executionStep.findMany({
      where: { executionId: execution.id, status: 'SUCCEEDED' },
      orderBy: { attempt: 'asc' },
    });
    const completed = new Map(succeeded.map((step) => [step.nodeId, step]));

    for (const [index, node] of ordered.entries()) {
      if (Date.now() - attemptStartedAt > timeoutMs) {
        const timeoutError = new Error(`EXECUTION_TIMEOUT: Workflow exceeded ${timeoutMs}ms.`);
        throw timeoutError;
      }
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
      const previous = completed.get(node.id);
      if (previous) {
        const replayed = replayStep(node.id, nodeType, data, previous.output, state);
        logs.push(...replayed.logs);
        const copy = { nodeType, stepOrder: index, status: 'SUCCEEDED' as const, input: asJson(stepInput), output: asJson(previous.output), finishedAt: new Date() };
        await prisma.executionStep.upsert({
          where: { executionId_nodeId_attempt: { executionId: execution.id, nodeId: node.id, attempt } },
          create: { executionId: execution.id, nodeId: node.id, attempt, ...copy },
          update: copy,
        });
        edges.forEach((edge, edgeIndex) => {
          if (edge.source !== node.id) return;
          if (replayed.branch !== undefined && !isConditionEdgeEnabled(edge, replayed.branch)) return;
          activeEdges.add(edgeIndex);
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
        const passed = evaluateCondition(actual, operator, expected);
        state[`condition:${node.id}`] = passed;
        branchResult = passed;
        stepOutput = { key, operator, passed };
      } else if (nodeType === 'output.log') {
        const message = typeof data.message === 'string'
          ? data.message
          : typeof data.label === 'string' ? data.label : 'Workflow step completed';
        logs.push({ nodeId: node.id, message, at: new Date().toISOString() });
        stepOutput = { message };
      } else if (nodeType === 'ai.generate') {
        const credentialId = data.credentialId;
        const model = data.model;
        const promptTemplate = data.prompt;
        const outputKey = data.outputKey;
        if (typeof credentialId !== 'string' || typeof model !== 'string' || typeof promptTemplate !== 'string' || typeof outputKey !== 'string') {
          throw new Error(`AI node ${node.id} has incomplete configuration.`);
        }
        const credential = await prisma.workspaceCredential.findFirst({
          where: {
            id: credentialId,
            workspaceId: execution.workflowVersion.workflow.workspaceId,
            provider: 'openai',
          },
          select: { secretCiphertext: true },
        });
        if (!credential) throw new Error(`AI credential ${credentialId} was not found for this workspace or is not an OpenAI credential.`);
        const apiKey = decryptSecret(credential.secretCiphertext);
        const prompt = interpolateTemplate(promptTemplate, state);
        const monthStart = new Date();
        monthStart.setUTCDate(1); monthStart.setUTCHours(0, 0, 0, 0);
        const usageKey = { executionId_nodeId: { executionId: execution.id, nodeId: node.id } };
        const [workspaceBudget, usageTotal, previousUsage] = await Promise.all([
          prisma.workspace.findUnique({ where: { id: execution.workflowVersion.workflow.workspaceId }, select: { aiMonthlyTokenLimit: true } }),
          prisma.aIUsageRecord.aggregate({
            where: { workspaceId: execution.workflowVersion.workflow.workspaceId, createdAt: { gte: monthStart } },
            _sum: { totalTokens: true },
          }),
          prisma.aIUsageRecord.findUnique({ where: usageKey, select: { totalTokens: true } }),
        ]);
        const tokenLimit = workspaceBudget?.aiMonthlyTokenLimit ?? 0;
        const usedTokens = Math.max(0, (usageTotal._sum.totalTokens ?? 0) - (previousUsage?.totalTokens ?? 0));
        const estimatedInputTokens = Math.ceil(prompt.length / 4);
        const maxOutputTokens = 1000;
        if (tokenLimit > 0 && usedTokens + estimatedInputTokens + maxOutputTokens > tokenLimit) {
          throw new Error(`AI_MONTHLY_TOKEN_LIMIT: Workspace monthly token budget of ${tokenLimit} would be exceeded.`);
        }
        const response = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            authorization: `Bearer ${apiKey}`,
            'content-type': 'application/json',
            'Idempotency-Key': `flowforge-${execution.id}-${node.id}`,
          },
          body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt }], temperature: 0.2, max_tokens: maxOutputTokens }),
          signal: AbortSignal.timeout(30_000),
        });
        const responseText = await response.text();
        let result: any;
        try { result = JSON.parse(responseText); } catch { throw new Error('AI provider returned invalid JSON.'); }
        if (!response.ok) {
          const providerMessage = typeof result?.error?.message === 'string' ? result.error.message : `AI provider request failed with HTTP ${response.status}.`;
          throw new Error(providerMessage.slice(0, 500));
        }
        const generatedText = result?.choices?.[0]?.message?.content;
        if (typeof generatedText !== 'string') throw new Error('AI provider response did not contain generated text.');
        const inputTokens = Number(result?.usage?.prompt_tokens ?? estimatedInputTokens);
        const outputTokens = Number(result?.usage?.completion_tokens ?? 0);
        const totalTokens = Number(result?.usage?.total_tokens ?? inputTokens + outputTokens);
        await prisma.aIUsageRecord.upsert({
          where: usageKey,
          create: {
            workspaceId: execution.workflowVersion.workflow.workspaceId,
            executionId: execution.id, nodeId: node.id, provider: 'openai', model,
            inputTokens, outputTokens, totalTokens,
          },
          update: { inputTokens, outputTokens, totalTokens, model, createdAt: new Date() },
        });
        state[outputKey] = generatedText;
        stepOutput = { outputKey, model, text: generatedText, usage: { inputTokens, outputTokens, totalTokens } };
      } else if (nodeType === 'gmail.message.send') {
        const credentialId = data.credentialId;
        const to = data.to;
        const subject = data.subject;
        const body = data.body;
        if (typeof credentialId !== 'string' || typeof to !== 'string' || typeof subject !== 'string' || typeof body !== 'string') {
          throw new Error(`Gmail node ${node.id} has incomplete configuration.`);
        }
        const credential = await prisma.workspaceCredential.findFirst({
          where: {
            id: credentialId,
            workspaceId: execution.workflowVersion.workflow.workspaceId,
            provider: 'gmail_oauth',
          },
          select: { secretCiphertext: true },
        });
        if (!credential) throw new Error(`Gmail OAuth credential ${credentialId} was not found for this workspace.`);
        const sent = await sendGmailMessage({
          credentialJson: decryptSecret(credential.secretCiphertext),
          to: interpolateTemplate(to, state),
          subject: interpolateTemplate(subject, state),
          body: interpolateTemplate(body, state),
        });
        const outputKey = typeof data.outputKey === 'string' && data.outputKey.trim() ? data.outputKey.trim() : 'gmailMessage';
        state[outputKey] = sent;
        stepOutput = { outputKey, ...sent };
      } else if (nodeType === 'google.sheets.append') {
        const credentialId = data.credentialId;
        const spreadsheetId = data.spreadsheetId;
        const range = data.range;
        const valuesTemplate = data.values;
        if (typeof credentialId !== 'string' || typeof spreadsheetId !== 'string' || typeof range !== 'string' || typeof valuesTemplate !== 'string') {
          throw new Error(`Google Sheets node ${node.id} has incomplete configuration.`);
        }
        const credential = await prisma.workspaceCredential.findFirst({
          where: {
            id: credentialId,
            workspaceId: execution.workflowVersion.workflow.workspaceId,
            provider: 'google_service_account',
          },
          select: { secretCiphertext: true },
        });
        if (!credential) throw new Error(`Google service account credential ${credentialId} was not found for this workspace.`);
        let values: unknown[][];
        try {
          const parsed = JSON.parse(interpolateTemplate(valuesTemplate, state));
          if (!Array.isArray(parsed) || parsed.some((row) => !Array.isArray(row))) throw new Error('Values must be a 2D JSON array.');
          values = parsed as unknown[][];
        } catch (error) {
          throw new Error(error instanceof Error ? `Google Sheets values are invalid: ${error.message}` : 'Google Sheets values are invalid JSON.');
        }
        const appended = await appendGoogleSheetRows({
          credentialJson: decryptSecret(credential.secretCiphertext),
          spreadsheetId: interpolateTemplate(spreadsheetId, state),
          range,
          values,
        });
        const outputKey = typeof data.outputKey === 'string' && data.outputKey.trim() ? data.outputKey.trim() : 'sheetsAppend';
        state[outputKey] = appended;
        stepOutput = { outputKey, ...appended };
      } else if (nodeType === 'github.repository.dispatch') {
        const credentialId = data.credentialId;
        const owner = data.owner;
        const repository = data.repository;
        const eventType = data.eventType;
        if (typeof credentialId !== 'string' || typeof owner !== 'string' || typeof repository !== 'string' || typeof eventType !== 'string') {
          throw new Error(`GitHub dispatch node ${node.id} has incomplete configuration.`);
        }
        const credential = await prisma.workspaceCredential.findFirst({
          where: {
            id: credentialId,
            workspaceId: execution.workflowVersion.workflow.workspaceId,
            provider: 'github',
          },
          select: { secretCiphertext: true },
        });
        if (!credential) throw new Error(`GitHub credential ${credentialId} was not found for this workspace or is not a GitHub credential.`);
        const payloadTemplate = typeof data.payload === 'string' ? interpolateTemplate(data.payload, state) : '{}';
        let clientPayload: Record<string, unknown>;
        try {
          const parsed = JSON.parse(payloadTemplate);
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Payload must be a JSON object.');
          clientPayload = parsed as Record<string, unknown>;
        } catch (error) {
          throw new Error(error instanceof Error ? `GitHub dispatch payload is invalid JSON: ${error.message}` : 'GitHub dispatch payload is invalid JSON.');
        }
        clientPayload._flowforge = { executionId: execution.id, nodeId: node.id };
        const dispatched = await dispatchGitHubRepositoryEvent({
          token: decryptSecret(credential.secretCiphertext),
          owner: interpolateTemplate(owner, state),
          repository: interpolateTemplate(repository, state),
          eventType,
          clientPayload,
        });
        const outputKey = typeof data.outputKey === 'string' && data.outputKey.trim() ? data.outputKey.trim() : 'githubDispatch';
        state[outputKey] = dispatched;
        stepOutput = { outputKey, ...dispatched };
      } else if (nodeType === 'slack.message.send') {
        const credentialId = data.credentialId;
        const channelTemplate = data.channel;
        const textTemplate = data.text;
        const outputKey = typeof data.outputKey === 'string' && data.outputKey.trim() ? data.outputKey.trim() : 'slackMessage';
        if (typeof credentialId !== 'string' || typeof channelTemplate !== 'string' || typeof textTemplate !== 'string') {
          throw new Error(`Slack node ${node.id} has incomplete configuration.`);
        }
        const credential = await prisma.workspaceCredential.findFirst({
          where: {
            id: credentialId,
            workspaceId: execution.workflowVersion.workflow.workspaceId,
            provider: 'slack',
          },
          select: { secretCiphertext: true },
        });
        if (!credential) throw new Error(`Slack credential ${credentialId} was not found for this workspace or is not a Slack credential.`);
        const sent = await sendSlackMessage({
          token: decryptSecret(credential.secretCiphertext),
          channel: interpolateTemplate(channelTemplate, state),
          text: interpolateTemplate(textTemplate, state),
          clientMsgId: slackClientMessageId(execution.id, node.id),
        });
        state[outputKey] = sent;
        stepOutput = { outputKey, channel: sent.channel, timestamp: sent.timestamp, messageId: sent.messageId };
      } else if (nodeType === 'code.run') {
        const code = data.code;
        if (typeof code !== 'string' || !code.trim()) throw new Error(`Code node ${node.id} requires non-empty code.`);
        const outputKey = typeof data.outputKey === 'string' && data.outputKey.trim() ? data.outputKey.trim() : 'codeResult';
        const timeoutMsNode = typeof data.timeoutMs === 'number' ? Math.min(Math.max(Math.trunc(data.timeoutMs), 50), 5000) : 1500;
        const sandboxResult = await executeSandboxedCode({ code, input: state, timeoutMs: timeoutMsNode });
        if (!sandboxResult.ok) {
          throw new Error(sandboxResult.error ?? 'Sandbox execution failed.');
        }
        for (const line of sandboxResult.logs) {
          logs.push({ nodeId: node.id, message: line, at: new Date().toISOString() });
        }
        state[outputKey] = sandboxResult.result ?? null;
        stepOutput = { outputKey, result: sandboxResult.result ?? null, logs: sandboxResult.logs, durationMs: sandboxResult.durationMs };
      } else if (nodeType === 'http.request') {
        const outputKey = typeof data.outputKey === 'string' && data.outputKey.trim() ? data.outputKey.trim() : 'httpResult';
        const response = await performHttpRequest({
          url: interpolateTemplate(String(data.url ?? ''), state),
          method: String(data.method ?? 'GET'),
          body: typeof data.body === 'string' ? interpolateTemplate(data.body, state) : undefined,
          idempotencyKey: `flowforge-${execution.id}-${node.id}`,
        });
        state[outputKey] = response.body;
        stepOutput = { outputKey, status: response.status, body: response.body };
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
          if (!isConditionEdgeEnabled(edge, branchResult)) return;
        }
        activeEdges.add(edgeIndex);
      });
      activeStepId = undefined;
    }

    if (Date.now() - attemptStartedAt > timeoutMs) throw new Error(`EXECUTION_TIMEOUT: Workflow exceeded ${timeoutMs}ms.`);
    const finalState = await prisma.execution.findUnique({ where: { id: execution.id }, select: { cancelRequestedAt: true, status: true } });
    if (finalState?.cancelRequestedAt || finalState?.status === 'CANCELLED') {
      await prisma.execution.update({ where: { id: execution.id }, data: { status: 'CANCELLED', finishedAt: new Date() } });
      return { cancelled: true, processedNodes: ordered.length };
    }
    const output = { state, logs, processedNodes: ordered.length, attempt };
    const finalized = await prisma.execution.updateMany({
      where: { id: execution.id, status: 'RUNNING', cancelRequestedAt: null },
      data: { status: 'SUCCEEDED', output: asJson(output), error: Prisma.DbNull, finishedAt: new Date() },
    });
    if (!finalized.count) {
      await prisma.execution.updateMany({
        where: { id: execution.id, cancelRequestedAt: { not: null }, status: 'RUNNING' },
        data: { status: 'CANCELLED', finishedAt: new Date() },
      });
      return { cancelled: true, processedNodes: ordered.length };
    }
    return output;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Workflow execution failed.';
    const timedOut = message.startsWith('EXECUTION_TIMEOUT:');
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
        error: asJson({ code: timedOut ? 'EXECUTION_TIMEOUT' : 'EXECUTION_FAILED', message, attempt, willRetry: attempt < maxAttempts }),
        timedOutAt: timedOut ? new Date() : undefined,
        finishedAt: attempt >= maxAttempts ? new Date() : null,
      },
    });
    throw error;
  }
}

const WORKER_HEARTBEAT_KEY = 'flowforge:worker:heartbeat';
async function publishWorkerHeartbeat() {
  try {
    await connection.set(WORKER_HEARTBEAT_KEY, String(Date.now()), 'EX', 60);
  } catch (error) {
    console.error('Unable to publish worker heartbeat', error);
  }
}
void publishWorkerHeartbeat();
const heartbeatTimer = setInterval(() => void publishWorkerHeartbeat(), 15_000);
heartbeatTimer.unref?.();

const worker = new Worker('workflow-executions', execute, {
  connection,
  concurrency,
  // BullMQ reclaims jobs whose worker process disappears before completing them.
  stalledInterval: 30_000,
  maxStalledCount: 2,
  lockDuration: 60_000,
});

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
worker.on('stalled', (jobId) => console.warn('Execution job stalled; BullMQ will attempt recovery', jobId));
worker.on('error', (error) => console.error('FlowForge worker runtime error', error));

async function shutdown() {
  clearInterval(heartbeatTimer);
  healthServer.close();
  await worker.close();
  await connection.quit();
  await prisma.$disconnect();
}
process.on('SIGTERM', () => void shutdown());
process.on('SIGINT', () => void shutdown());
console.info('FlowForge execution worker started');
