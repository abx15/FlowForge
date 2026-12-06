import { Injectable, NotFoundException, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { PrismaService } from '../database/prisma.module';
import { WorkspacesService } from '../workspaces/workspaces.service';

@Injectable()
export class WorkflowExecutionService implements OnModuleDestroy {
  private readonly connection = new IORedis(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379', { maxRetriesPerRequest: null });
  private readonly queue = new Queue('workflow-executions', { connection: this.connection });
  constructor(private readonly prisma: PrismaService, private readonly workspaces: WorkspacesService) {}

  async enqueue(userId: string, workspaceId: string, workflowId: string, input: Record<string, unknown> = {}) {
    await this.workspaces.assertMember(userId, workspaceId);
    const workflow = await this.prisma.workflow.findFirst({ where: { id: workflowId, workspaceId }, include: { versions: { orderBy: { version: 'desc' }, take: 1 } } });
    if (!workflow) throw new NotFoundException('Workflow not found.');
    const version = workflow.versions[0];
    if (!version) throw new NotFoundException('Workflow has no saved version.');
    const execution = await this.prisma.execution.create({ data: { workflowVersionId: version.id, input: input as object } });
    try {
      await this.queue.add('execute-workflow', { executionId: execution.id }, { jobId: execution.id, attempts: 1, removeOnComplete: 500, removeOnFail: 1000 });
    } catch (error) {
      await this.prisma.execution.update({ where: { id: execution.id }, data: { status: 'FAILED', error: { message: 'Unable to enqueue execution.' }, finishedAt: new Date() } });
      throw error;
    }
    return { executionId: execution.id, status: 'QUEUED' };
  }
  async onModuleDestroy() { await this.queue.close(); await this.connection.quit(); }
}
