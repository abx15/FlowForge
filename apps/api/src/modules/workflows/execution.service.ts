import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { Prisma } from '@flowforge/database';
import { PrismaService } from '../database/prisma.module';
import { WorkspacesService } from '../workspaces/workspaces.service';

const OUTBOX_MAX_ATTEMPTS = 12;
const OUTBOX_BATCH_SIZE = 25;

@Injectable()
export class WorkflowExecutionService implements OnModuleDestroy {
  private readonly logger = new Logger(WorkflowExecutionService.name);
  private readonly connection: IORedis;
  private readonly queue: Queue;

  constructor(private readonly prisma: PrismaService, private readonly workspaces: WorkspacesService) {
    const redisUrl = process.env.REDIS_URL;
    if (!redisUrl) throw new Error('REDIS_URL is required by the API execution queue.');
    this.connection = new IORedis(redisUrl, { maxRetriesPerRequest: null, enableReadyCheck: true });
    this.queue = new Queue('workflow-executions', { connection: this.connection });
  }

  private async createExecution(data: { workflowVersionId: string; input: Prisma.InputJsonValue }, webhookDeliveryId?: string) {
    return this.prisma.$transaction(async (tx) => {
      const execution = await tx.execution.create({ data });
      await tx.executionOutbox.create({ data: { executionId: execution.id } });
      if (webhookDeliveryId) {
        const linked = await tx.webhookDelivery.updateMany({
          where: { id: webhookDeliveryId, executionId: null, status: 'PROCESSING' },
          data: { executionId: execution.id },
        });
        if (linked.count !== 1) throw new BadRequestException('Webhook delivery is no longer available for dispatch.');
      }
      return execution;
    });
  }

  async enqueue(userId: string, workspaceId: string, workflowId: string, input: Record<string, unknown> = {}) {
    await this.workspaces.assertCanEdit(userId, workspaceId);
    const workflow = await this.prisma.workflow.findFirst({
      where: { id: workflowId, workspaceId, status: { not: 'ARCHIVED' } },
      include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
    });
    if (!workflow) throw new NotFoundException('Workflow not found.');
    const version = workflow.versions[0];
    if (!version) throw new NotFoundException('Workflow has no saved version.');
    const execution = await this.createExecution({
      workflowVersionId: version.id,
      input: input as Prisma.InputJsonValue,
    });
    await this.dispatch(execution.id);
    return { executionId: execution.id, status: 'QUEUED', workflowVersionId: version.id };
  }

  /** Re-runs a FAILED or CANCELLED execution against the same workflow version with the same input. */
  async retry(userId: string, workspaceId: string, executionId: string) {
    await this.workspaces.assertCanEdit(userId, workspaceId);
    const original = await this.prisma.execution.findFirst({
      where: { id: executionId, workflowVersion: { workflow: { workspaceId } } },
      select: { id: true, status: true, input: true, workflowVersionId: true, workflowVersion: { select: { workflow: { select: { status: true } } } } },
    });
    if (!original) throw new NotFoundException('Execution not found.');
    if (original.status !== 'FAILED' && original.status !== 'CANCELLED') {
      throw new BadRequestException('Only failed or cancelled executions can be retried.');
    }
    if (original.workflowVersion.workflow.status === 'ARCHIVED') {
      throw new BadRequestException('Archived workflows cannot be run.');
    }
    const execution = await this.createExecution({
      workflowVersionId: original.workflowVersionId,
      input: (original.input ?? {}) as Prisma.InputJsonValue,
    });
    await this.dispatch(execution.id);
    return { executionId: execution.id, status: 'QUEUED', retryOf: original.id };
  }

  async enqueuePublishedWorkflow(workflowId: string, input: Record<string, unknown>, webhookDeliveryId?: string) {
    const workflow = await this.prisma.workflow.findFirst({
      where: { id: workflowId, status: 'ACTIVE' },
      select: { id: true },
    });
    if (!workflow) throw new NotFoundException('Active workflow not found.');
    const version = await this.prisma.workflowVersion.findFirst({
      where: { workflowId, publishedAt: { not: null } },
      orderBy: { version: 'desc' },
      select: { id: true, version: true },
    });
    if (!version) throw new NotFoundException('Workflow has no published version.');
    const execution = await this.createExecution({
      workflowVersionId: version.id,
      input: input as Prisma.InputJsonValue,
    }, webhookDeliveryId);
    await this.dispatch(execution.id);
    return { executionId: execution.id, workflowVersionId: version.id, version: version.version };
  }

  /**
   * PostgreSQL is the source of truth for dispatch intent. Queue insertion is
   * idempotent (execution ID is the BullMQ job ID), so a crash after Redis add
   * but before marking the outbox row published is safe to replay.
   */
  private async publishOutboxEvent(event: {
    id: string;
    executionId: string;
    attempts: number;
  }) {
    try {
      await this.queue.add('execute-workflow', { executionId: event.executionId }, {
        jobId: event.executionId,
        attempts: 3,
        backoff: { type: 'exponential', delay: 2_000 },
        removeOnComplete: 500,
        removeOnFail: 1_000,
      });
      await this.prisma.executionOutbox.updateMany({
        where: { id: event.id, status: 'PENDING' },
        data: { status: 'PUBLISHED', publishedAt: new Date(), lastError: null },
      });
      return true;
    } catch (error) {
      const attempts = event.attempts + 1;
      const dead = attempts >= OUTBOX_MAX_ATTEMPTS;
      const message = error instanceof Error ? error.message : 'Queue dispatch failed.';
      const delayMs = Math.min(15 * 60_000, 1_000 * 2 ** Math.min(attempts, 10));
      await this.prisma.executionOutbox.updateMany({
        where: { id: event.id, status: 'PENDING' },
        data: {
          attempts,
          status: dead ? 'DEAD' : 'PENDING',
          availableAt: new Date(Date.now() + delayMs),
          lastError: message.slice(0, 1_000),
        },
      });
      if (dead) {
        await this.prisma.execution.updateMany({
          where: { id: event.executionId, status: 'QUEUED' },
          data: {
            status: 'FAILED',
            error: { code: 'OUTBOX_DISPATCH_EXHAUSTED', message: 'Execution could not be delivered to the worker queue.' },
            finishedAt: new Date(),
          },
        });
        this.logger.error(`Execution outbox event ${event.id} moved to DEAD after ${attempts} attempts.`);
      } else {
        this.logger.warn(`Execution ${event.executionId} dispatch deferred; attempt ${attempts}.`);
      }
      return false;
    }
  }

  private async dispatch(executionId: string) {
    const event = await this.prisma.executionOutbox.findUnique({
      where: { executionId },
      select: { id: true, executionId: true, status: true, attempts: true },
    });
    if (!event || event.status !== 'PENDING') return;
    await this.publishOutboxEvent(event);
  }

  /**
   * Detects executions whose durable outbox says PUBLISHED but whose BullMQ
   * job disappeared (for example after Redis data loss). Only old QUEUED
   * executions are eligible; RUNNING jobs are never duplicated here.
   */
  async reconcileMissingQueueJobs(limit = OUTBOX_BATCH_SIZE, staleAfterMs = 90_000) {
    const cutoff = new Date(Date.now() - Math.max(staleAfterMs, 30_000));
    const events = await this.prisma.executionOutbox.findMany({
      where: {
        status: 'PUBLISHED',
        execution: { is: { status: 'QUEUED', createdAt: { lt: cutoff } } },
      },
      orderBy: { publishedAt: 'asc' },
      take: Math.min(Math.max(limit, 1), 100),
      select: { id: true, executionId: true },
    });
    let recovered = 0;
    for (const event of events) {
      const job = await this.queue.getJob(event.executionId);
      if (job) continue;
      const result = await this.prisma.executionOutbox.updateMany({
        where: {
          id: event.id,
          status: 'PUBLISHED',
          execution: { is: { status: 'QUEUED' } },
        },
        data: {
          status: 'PENDING',
          availableAt: new Date(),
          publishedAt: null,
          lastError: 'Queue job missing during reconciliation; scheduled for republish.',
        },
      });
      recovered += result.count;
    }
    return { scanned: events.length, recovered };
  }

  async getQueueHealth() {
    try {
      const [redis, waiting, active, failed, delayed, heartbeat] = await Promise.all([
        this.connection.ping(),
        this.queue.getWaitingCount(),
        this.queue.getActiveCount(),
        this.queue.getFailedCount(),
        this.queue.getDelayedCount(),
        this.connection.get('flowforge:worker:heartbeat'),
      ]);
      const heartbeatAt = heartbeat ? Number(heartbeat) : 0;
      const worker = heartbeatAt > 0 && Date.now() - heartbeatAt < 60_000 ? 'ok' : 'stale';
      return {
        redis: redis === 'PONG' ? 'ok' : 'degraded',
        worker,
        workerHeartbeatAt: heartbeatAt ? new Date(heartbeatAt).toISOString() : null,
        counts: { waiting, active, failed, delayed },
      };
    } catch {
      return {
        redis: 'unavailable',
        worker: 'unknown',
        workerHeartbeatAt: null,
        counts: null,
      };
    }
  }

  /** Re-attempts the durable outbox event for a webhook delivery already linked to an execution. */
  async dispatchExistingExecution(executionId: string) {
    await this.dispatch(executionId);
  }

  /** Called by the API scheduler; safe to run on multiple API replicas. */
  async dispatchPendingOutbox(limit = OUTBOX_BATCH_SIZE) {
    const events = await this.prisma.executionOutbox.findMany({
      where: { status: 'PENDING', availableAt: { lte: new Date() } },
      orderBy: { createdAt: 'asc' },
      take: Math.min(Math.max(limit, 1), 100),
      select: { id: true, executionId: true, attempts: true },
    });
    let published = 0;
    for (const event of events) {
      if (await this.publishOutboxEvent(event)) published += 1;
    }
    return { scanned: events.length, published };
  }

  async listDeadLetterOutbox(limit = 25) {
    const take = Math.min(Math.max(Math.floor(limit ?? 25), 1), 100);
    const [items, total] = await Promise.all([
      this.prisma.executionOutbox.findMany({
        where: { status: 'DEAD' },
        orderBy: { createdAt: 'desc' },
        take,
        include: {
          execution: {
            select: {
              id: true, status: true, error: true, createdAt: true, finishedAt: true,
              workflowVersion: { select: { version: true, workflow: { select: { id: true, name: true, workspace: { select: { id: true, name: true } } } } } },
            },
          },
        },
      }),
      this.prisma.executionOutbox.count({ where: { status: 'DEAD' } }),
    ]);
    return { items, total, limit: take };
  }

  /**
   * Explicit SUPERADMIN recovery. The DB transaction claims the DEAD row and
   * restores its execution before queue publication; deterministic job IDs
   * make retries idempotent if the API process crashes after Redis accepts it.
   */
  async replayDeadLetter(outboxId: string, actorId: string) {
    const event = await this.prisma.$transaction(async (tx) => {
      const current = await tx.executionOutbox.findUnique({
        where: { id: outboxId },
        select: { id: true, executionId: true, status: true, execution: { select: { status: true, error: true } } },
      });
      if (!current) throw new NotFoundException('Dead-letter event not found.');
      if (current.status !== 'DEAD') throw new BadRequestException('Only DEAD outbox events can be replayed.');
      const executionError = current.execution.error as { code?: string } | null;
      if (current.execution.status !== 'FAILED' || executionError?.code !== 'OUTBOX_DISPATCH_EXHAUSTED') {
        throw new BadRequestException('Execution is not eligible for dead-letter replay.');
      }
      const claimed = await tx.executionOutbox.updateMany({
        where: { id: outboxId, status: 'DEAD' },
        data: { status: 'PENDING', attempts: 0, availableAt: new Date(), lastError: null, publishedAt: null },
      });
      if (claimed.count !== 1) throw new BadRequestException('Dead-letter event was already changed.');
      const restored = await tx.execution.updateMany({
        where: { id: current.executionId, status: 'FAILED' },
        data: { status: 'QUEUED', error: Prisma.DbNull, finishedAt: null },
      });
      if (restored.count !== 1) throw new BadRequestException('Execution state changed; replay was not applied.');
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'EXECUTION_OUTBOX_REPLAYED',
          entityType: 'ExecutionOutbox',
          entityId: current.id,
          metadata: { executionId: current.executionId },
        },
      });
      return { id: current.id, executionId: current.executionId };
    });
    await this.dispatch(event.executionId);
    return { success: true, outboxId: event.id, executionId: event.executionId, status: 'QUEUED' };
  }

  async cancel(userId: string, workspaceId: string, executionId: string) {
    await this.workspaces.assertCanEdit(userId, workspaceId);
    const execution = await this.prisma.execution.findFirst({
      where: { id: executionId, workflowVersion: { workflow: { workspaceId } } },
      select: { id: true, status: true },
    });
    if (!execution) throw new NotFoundException('Execution not found.');
    if (['SUCCEEDED', 'FAILED', 'CANCELLED'].includes(execution.status)) {
      throw new BadRequestException('This execution has already finished.');
    }
    const job = await this.queue.getJob(executionId);
    if (job) {
      const state = await job.getState();
      if (['waiting', 'delayed', 'paused', 'waiting-children'].includes(state)) {
        await job.remove();
        await this.prisma.execution.update({
          where: { id: executionId },
          data: { status: 'CANCELLED', cancelRequestedAt: new Date(), finishedAt: new Date() },
        });
        return { success: true, status: 'CANCELLED' };
      }
    }
    await this.prisma.execution.update({
      where: { id: executionId },
      data: { cancelRequestedAt: new Date() },
    });
    return { success: true, status: 'CANCELLATION_REQUESTED' };
  }

  async onModuleDestroy() {
    await this.queue.close();
    await this.connection.quit();
  }
}
