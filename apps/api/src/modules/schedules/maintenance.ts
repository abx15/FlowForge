import { Prisma, type PrismaClient } from '@flowforge/database';

export type MaintenanceResult = {
  expiredSessionsDeleted: number;
  expiredEmailTokensDeleted: number;
  expiredPasswordTokensDeleted: number;
  staleExecutionsFailed: number;
};

const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const STALE_EXECUTION_MS = 60 * 60 * 1000;

/**
 * Performs bounded cleanup of expired auth artifacts and stale running executions.
 * Runs in-process via SchedulerRunnerService.
 */
export async function runBoundedMaintenance(
  prisma: PrismaClient,
  now: Date = new Date(),
): Promise<MaintenanceResult> {
  const tokenCutoff = new Date(now.getTime() - RETENTION_MS);
  const staleCutoff = new Date(now.getTime() - STALE_EXECUTION_MS);

  const [sessions, emailTokens, passwordTokens, staleExecutions] = await Promise.all([
    prisma.refreshSession.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: tokenCutoff } },
          { revokedAt: { lt: tokenCutoff } },
        ],
      },
    }),
    prisma.emailVerificationToken.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: tokenCutoff } },
          { consumedAt: { lt: tokenCutoff } },
        ],
      },
    }),
    prisma.passwordResetToken.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: tokenCutoff } },
          { consumedAt: { lt: tokenCutoff } },
        ],
      },
    }),
    prisma.execution.updateMany({
      where: {
        status: 'RUNNING',
        finishedAt: null,
        startedAt: { lt: staleCutoff },
      },
      data: {
        status: 'FAILED',
        timedOutAt: now,
        finishedAt: now,
        error: { message: 'Execution timed out during scheduled maintenance sweep.' } as Prisma.InputJsonValue,
      },
    }),
  ]);

  return {
    expiredSessionsDeleted: sessions.count,
    expiredEmailTokensDeleted: emailTokens.count,
    expiredPasswordTokensDeleted: passwordTokens.count,
    staleExecutionsFailed: staleExecutions.count,
  };
}
