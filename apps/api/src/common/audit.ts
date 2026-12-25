import { AuditAction, Prisma } from '@flowforge/database';
import { PrismaService } from '../modules/database/prisma.module';

/** Fire-and-forget audit write — never blocks or fails the caller's request. */
export function auditEvent(
  prisma: PrismaService,
  actorId: string | undefined,
  action: AuditAction,
  entityType: string,
  entityId: string,
  metadata?: Record<string, unknown>,
) {
  return Promise.resolve()
    .then(() => prisma.auditLog.create({
      data: { actorId, action, entityType, entityId, metadata: metadata as Prisma.InputJsonValue | undefined },
    }))
    .catch(() => undefined);
}
