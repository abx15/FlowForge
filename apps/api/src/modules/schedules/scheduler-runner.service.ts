import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../database/prisma.module';
import { SchedulesService } from './schedules.service';
import { runBoundedMaintenance } from './maintenance';
import { WorkflowExecutionService } from '../workflows/execution.service';
import { WebhooksService } from '../webhooks/webhooks.service';

const DEFAULT_INTERVAL_MS = 60_000;

/**
 * In-process cron runner (moved from the retired apps/cron package). Every
 * SCHEDULER_INTERVAL_MS (default 60s) it dispatches due workflow schedules and
 * runs bounded maintenance cleanup.
 *
 * Disable with SCHEDULER_DISABLED=true (or SCHEDULER_INTERVAL_MS=0) when an
 * external scheduler owns dispatch instead.
 *
 * Both operations are idempotent (transactional occurrence claiming and bounded
 * deletes/updates), so overlapping API replicas cannot double-dispatch.
 */
@Injectable()
export class SchedulerRunnerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SchedulerRunnerService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly schedules: SchedulesService,
    private readonly executions: WorkflowExecutionService,
    private readonly webhooks: WebhooksService,
  ) {}

  onModuleInit() {
    if (process.env.SCHEDULER_DISABLED === 'true') {
      this.logger.log('In-process scheduler disabled via SCHEDULER_DISABLED.');
      return;
    }
    const intervalMs = Number(process.env.SCHEDULER_INTERVAL_MS ?? DEFAULT_INTERVAL_MS);
    if (!Number.isFinite(intervalMs) || intervalMs <= 0) {
      this.logger.log('In-process scheduler disabled (SCHEDULER_INTERVAL_MS <= 0).');
      return;
    }
    this.timer = setInterval(() => void this.tick(), intervalMs);
    this.timer.unref?.();
    this.logger.log(`In-process scheduler started (every ${intervalMs}ms).`);
    void this.tick();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    if (this.running) return;
    this.running = true;
    const now = new Date();
    try {
      const reconciliation = await this.executions.reconcileMissingQueueJobs(25);
      const outbox = await this.executions.dispatchPendingOutbox(25);
      const webhooks = await this.webhooks.dispatchPendingDeliveries(25);
      const schedules = await this.schedules.dispatchDue();
      const maintenance = await runBoundedMaintenance(this.prisma, now);
      if (reconciliation.recovered > 0 || outbox.published > 0 || webhooks.dispatched > 0 || webhooks.recovered > 0 || schedules.dispatched > 0 || schedules.failed > 0 || this.hasMaintenanceWork(maintenance)) {
        this.logger.log(
          JSON.stringify({ service: 'scheduler', ranAt: now.toISOString(), reconciliation, outbox, schedules, maintenance }),
        );
      }
    } catch (error) {
      this.logger.error(
        `Scheduler tick failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      this.running = false;
    }
  }

  private hasMaintenanceWork(result: Awaited<ReturnType<typeof runBoundedMaintenance>>) {
    return (
      result.expiredSessionsDeleted > 0 ||
      result.expiredEmailTokensDeleted > 0 ||
      result.expiredPasswordTokensDeleted > 0 ||
      result.staleExecutionsFailed > 0
    );
  }
}
