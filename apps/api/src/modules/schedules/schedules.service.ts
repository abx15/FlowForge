import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { CronExpressionParser } from 'cron-parser';
import { Prisma } from '@flowforge/database';
import { PrismaService } from '../database/prisma.module';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { WorkflowExecutionService } from '../workflows/execution.service';

type ScheduleInput = { name?: string; cronExpression: string; timezone?: string; enabled?: boolean };

export function nextOccurrence(expression: string, timezone: string, from: Date) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
    return CronExpressionParser.parse(expression, { currentDate: from, tz: timezone }).next().toDate();
  } catch {
    throw new BadRequestException('Invalid cron expression or timezone.');
  }
}

@Injectable()
export class SchedulesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaces: WorkspacesService,
    private readonly executions: WorkflowExecutionService,
  ) {}

  async list(userId: string, workspaceId: string, workflowId: string) {
    await this.workspaces.assertMember(userId, workspaceId);
    const workflow = await this.prisma.workflow.findFirst({ where: { id: workflowId, workspaceId }, select: { id: true } });
    if (!workflow) throw new NotFoundException('Workflow not found.');
    return this.prisma.workflowSchedule.findMany({
      where: { workflowId },
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { runs: true } } },
    });
  }

  async create(userId: string, workspaceId: string, workflowId: string, input: ScheduleInput) {
    await this.workspaces.assertCanEdit(userId, workspaceId);
    const workflow = await this.prisma.workflow.findFirst({ where: { id: workflowId, workspaceId }, select: { id: true, status: true } });
    if (!workflow) throw new NotFoundException('Workflow not found.');
    if (workflow.status !== 'ACTIVE') throw new BadRequestException('Publish the workflow before adding a schedule.');
    const timezone = input.timezone?.trim() || 'UTC';
    const now = new Date();
    const nextRunAt = nextOccurrence(input.cronExpression, timezone, now);
    return this.prisma.workflowSchedule.create({
      data: {
        workflowId,
        name: input.name?.trim() || null,
        cronExpression: input.cronExpression.trim(),
        timezone,
        enabled: input.enabled ?? true,
        nextRunAt,
      },
    });
  }

  async update(userId: string, workspaceId: string, workflowId: string, scheduleId: string, input: Partial<ScheduleInput>) {
    await this.workspaces.assertCanEdit(userId, workspaceId);
    const current = await this.prisma.workflowSchedule.findFirst({
      where: { id: scheduleId, workflowId, workflow: { workspaceId } },
    });
    if (!current) throw new NotFoundException('Schedule not found.');
    const cronExpression = input.cronExpression?.trim() || current.cronExpression;
    const timezone = input.timezone?.trim() || current.timezone;
    const enabled = input.enabled ?? current.enabled;
    const nextRunAt = enabled && (!current.enabled || input.cronExpression !== undefined || input.timezone !== undefined)
      ? nextOccurrence(cronExpression, timezone, new Date())
      : current.nextRunAt;
    return this.prisma.workflowSchedule.update({
      where: { id: scheduleId },
      data: {
        name: input.name === undefined ? undefined : input.name.trim() || null,
        cronExpression,
        timezone,
        enabled,
        nextRunAt,
      },
    });
  }

  async remove(userId: string, workspaceId: string, workflowId: string, scheduleId: string) {
    await this.workspaces.assertCanEdit(userId, workspaceId);
    const schedule = await this.prisma.workflowSchedule.findFirst({
      where: { id: scheduleId, workflowId, workflow: { workspaceId } },
      select: { id: true },
    });
    if (!schedule) throw new NotFoundException('Schedule not found.');
    await this.prisma.workflowSchedule.delete({ where: { id: scheduleId } });
    return { success: true };
  }

  async listRuns(userId: string, workspaceId: string, workflowId: string, scheduleId: string) {
    await this.workspaces.assertMember(userId, workspaceId);
    const schedule = await this.prisma.workflowSchedule.findFirst({
      where: { id: scheduleId, workflowId, workflow: { workspaceId } },
      select: { id: true },
    });
    if (!schedule) throw new NotFoundException('Schedule not found.');
    return this.prisma.workflowScheduleRun.findMany({
      where: { scheduleId },
      orderBy: { scheduledFor: 'desc' },
      take: 50,
    });
  }

  async dispatchDue() {
    const now = new Date();
    const due = await this.prisma.workflowSchedule.findMany({
      where: { enabled: true, nextRunAt: { lte: now }, workflow: { status: 'ACTIVE' } },
      orderBy: { nextRunAt: 'asc' },
      take: 100,
      select: { id: true, workflowId: true, cronExpression: true, timezone: true, nextRunAt: true },
    });
    const result = { examined: due.length, dispatched: 0, failed: 0, skipped: 0 };
    for (const schedule of due) {
      const scheduledFor = schedule.nextRunAt;
      let nextRunAt: Date;
      try {
        nextRunAt = nextOccurrence(schedule.cronExpression, schedule.timezone, now);
      } catch {
        await this.prisma.workflowSchedule.updateMany({
          where: { id: schedule.id, enabled: true, nextRunAt: scheduledFor },
          data: { enabled: false },
        });
        result.failed += 1;
        continue;
      }
      const occurrence = await this.prisma.$transaction(async (tx) => {
        const existing = await tx.workflowScheduleRun.findUnique({
          where: { scheduleId_scheduledFor: { scheduleId: schedule.id, scheduledFor } },
        });
        if (existing) return null;
        const claimed = await tx.workflowSchedule.updateMany({
          where: { id: schedule.id, enabled: true, nextRunAt: scheduledFor },
          data: { lastRunAt: scheduledFor, nextRunAt },
        });
        if (!claimed.count) return null;
        return tx.workflowScheduleRun.create({
          data: { scheduleId: schedule.id, scheduledFor, status: 'QUEUED' },
        });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      if (!occurrence) { result.skipped += 1; continue; }
      try {
        const queued = await this.executions.enqueuePublishedWorkflow(schedule.workflowId, {
          trigger: { type: 'schedule', scheduleId: schedule.id, scheduledFor: scheduledFor.toISOString() },
        });
        await this.prisma.workflowScheduleRun.update({
          where: { id: occurrence.id },
          data: { status: 'DISPATCHED', executionId: queued.executionId },
        });
        result.dispatched += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unable to dispatch scheduled execution.';
        await this.prisma.workflowScheduleRun.update({
          where: { id: occurrence.id },
          data: { status: 'FAILED', error: { message } as Prisma.InputJsonValue },
        });
        result.failed += 1;
      }
    }
    return result;
  }
}
