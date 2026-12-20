import { BadRequestException, Injectable, NotFoundException, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { Prisma } from '@flowforge/database';
import { PrismaService } from '../database/prisma.module';
import { WorkspacesService } from '../workspaces/workspaces.service';

@Injectable()
export class WorkflowExecutionService implements OnModuleDestroy {
  private readonly connection: IORedis;
  private readonly queue: Queue;
  constructor(private readonly prisma: PrismaService, private readonly workspaces: WorkspacesService) {
    const redisUrl = process.env.REDIS_URL;
    if (!redisUrl) throw new Error('REDIS_URL is required by the API execution queue.');
    this.connection = new IORedis(redisUrl, { maxRetriesPerRequest: null, enableReadyCheck: true });
    this.queue = new Queue('workflow-executions', { connection: this.connection });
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
    const execution = await this.prisma.execution.create({
      data: { workflowVersionId: version.id, input: input as Prisma.InputJsonValue },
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
    const execution = await this.prisma.execution.create({
      data: { workflowVersionId: original.workflowVersionId, input: (original.input ?? {}) as Prisma.InputJsonValue },
    });
    await this.dispatch(execution.id);
    return { executionId: execution.id, status: 'QUEUED', retryOf: original.id };
  }

  private async dispatch(executionId: string) {
    try {
      await this.queue.add('execute-workflow', { executionId }, {
        jobId: executionId,
        attempts: 3,
        backoff: { type: 'exponential', delay: 2_000 },
        removeOnComplete: 500,
        removeOnFail: 1_000,
      });
    } catch (error) {
      await this.prisma.execution.update({
        where: { id: executionId },
        data: { status: 'FAILED', error: { message: 'Unable to enqueue execution.' }, finishedAt: new Date() },
      });
      throw error;
    }
  }

  async enqueuePublishedWorkflow(workflowId: string, input: Record<string, unknown>) {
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
    const execution = await this.prisma.execution.create({
      data: { workflowVersionId: version.id, input: input as Prisma.InputJsonValue },
    });
    try {
      await this.queue.add('execute-workflow', { executionId: execution.id }, {
        jobId: execution.id,
        attempts: 3,
        backoff: { type: 'exponential', delay: 2_000 },
        removeOnComplete: 500,
        removeOnFail: 1_000,
      });
    } catch (error) {
      await this.prisma.execution.update({
        where: { id: execution.id },
        data: { status: 'FAILED', error: { message: 'Unable to enqueue triggered execution.' }, finishedAt: new Date() },
      });
      throw error;
    }
    return { executionId: execution.id, workflowVersionId: version.id, version: version.version };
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
