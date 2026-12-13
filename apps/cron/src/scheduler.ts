import { CronExpressionParser } from 'cron-parser';
import { Queue } from 'bullmq';
import { Prisma, type PrismaClient } from '@flowforge/database';

export type ScheduleDispatchResult = {
  examined: number;
  dispatched: number;
  failed: number;
  skipped: number;
};

/**
 * Computes the next scheduled execution timestamp in the given IANA timezone.
 */
export function nextOccurrence(expression: string, timezone: string, from: Date): Date {
  new Intl.DateTimeFormat('en-US', { timeZone: timezone });
  return CronExpressionParser.parse(expression, { currentDate: from, tz: timezone }).next().toDate();
}

/**
 * Finds due active workflow schedules, claims each occurrence idempotently,
 * creates an execution for the latest published version, and enqueues it on BullMQ.
 */
export async function dispatchDueSchedules(
  prisma: PrismaClient,
  queue: Queue,
  now: Date = new Date(),
): Promise<ScheduleDispatchResult> {
  const due = await prisma.workflowSchedule.findMany({
    where: {
      enabled: true,
      nextRunAt: { lte: now },
      workflow: { status: 'ACTIVE' },
    },
    orderBy: { nextRunAt: 'asc' },
    take: 100,
    select: {
      id: true,
      workflowId: true,
      cronExpression: true,
      timezone: true,
      nextRunAt: true,
    },
  });

  const result: ScheduleDispatchResult = {
    examined: due.length,
    dispatched: 0,
    failed: 0,
    skipped: 0,
  };

  for (const schedule of due) {
    const scheduledFor = schedule.nextRunAt;
    let nextRunAt: Date;

    try {
      nextRunAt = nextOccurrence(schedule.cronExpression, schedule.timezone, now);
    } catch {
      await prisma.workflowSchedule.updateMany({
        where: { id: schedule.id, enabled: true, nextRunAt: scheduledFor },
        data: { enabled: false },
      });
      result.failed += 1;
      continue;
    }

    const occurrence = await prisma.$transaction(
      async (tx) => {
        const existing = await tx.workflowScheduleRun.findUnique({
          where: {
            scheduleId_scheduledFor: {
              scheduleId: schedule.id,
              scheduledFor,
            },
          },
        });
        if (existing) return null;

        const claimed = await tx.workflowSchedule.updateMany({
          where: { id: schedule.id, enabled: true, nextRunAt: scheduledFor },
          data: { lastRunAt: scheduledFor, nextRunAt },
        });
        if (!claimed.count) return null;

        return tx.workflowScheduleRun.create({
          data: {
            scheduleId: schedule.id,
            scheduledFor,
            status: 'QUEUED',
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    if (!occurrence) {
      result.skipped += 1;
      continue;
    }

    try {
      const publishedVersion = await prisma.workflowVersion.findFirst({
        where: {
          workflowId: schedule.workflowId,
          publishedAt: { not: null },
        },
        orderBy: { version: 'desc' },
        select: { id: true },
      });

      if (!publishedVersion) {
        await prisma.workflowScheduleRun.update({
          where: { id: occurrence.id },
          data: {
            status: 'FAILED',
            error: { message: 'Workflow has no published version.' } as Prisma.InputJsonValue,
          },
        });
        result.failed += 1;
        continue;
      }

      const execution = await prisma.execution.create({
        data: {
          workflowVersionId: publishedVersion.id,
          input: {
            trigger: {
              type: 'schedule',
              scheduleId: schedule.id,
              scheduledFor: scheduledFor.toISOString(),
            },
          } as Prisma.InputJsonValue,
        },
      });

      try {
        await queue.add(
          'execute-workflow',
          { executionId: execution.id },
          {
            jobId: execution.id,
            attempts: 1,
            removeOnComplete: 500,
            removeOnFail: 1000,
          },
        );
      } catch (queueError) {
        await prisma.execution.update({
          where: { id: execution.id },
          data: {
            status: 'FAILED',
            error: { message: 'Unable to enqueue scheduled execution.' } as Prisma.InputJsonValue,
            finishedAt: new Date(),
          },
        });
        throw queueError;
      }

      await prisma.workflowScheduleRun.update({
        where: { id: occurrence.id },
        data: {
          status: 'DISPATCHED',
          executionId: execution.id,
        },
      });
      result.dispatched += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to dispatch scheduled execution.';
      await prisma.workflowScheduleRun.update({
        where: { id: occurrence.id },
        data: {
          status: 'FAILED',
          error: { message } as Prisma.InputJsonValue,
        },
      });
      result.failed += 1;
    }
  }

  return result;
}
