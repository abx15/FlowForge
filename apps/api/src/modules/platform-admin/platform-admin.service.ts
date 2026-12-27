import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@flowforge/database';
import { PrismaService } from '../database/prisma.module';
import { roleHasPermission } from '../auth/platform-permissions';
import { redactExecutionData } from './execution-data-redaction';
import { WorkflowExecutionService } from '../workflows/execution.service';

export interface Actor { sub: string; platformRole?: string }

interface PageQuery { page?: number; pageSize?: number }
const pageParams = (q: PageQuery) => {
  const page = Math.max(1, Math.floor(q.page ?? 1) || 1);
  const pageSize = Math.min(Math.max(1, Math.floor(q.pageSize ?? 25) || 25), 100);
  return { page, pageSize, skip: (page - 1) * pageSize };
};

const platformRoles = ['USER', 'SUPERADMIN', 'PLATFORM_ADMIN', 'ANALYST', 'SUPPORT_AGENT'] as const;
const ticketStatuses = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_FOR_CUSTOMER', 'ESCALATED', 'RESOLVED', 'CLOSED'] as const;
const ticketPriorities = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class PlatformAdminService {
  constructor(private readonly prisma: PrismaService, private readonly executions: WorkflowExecutionService) {}

  private audit(actorId: string | undefined, action: 'CONTACT_INQUIRY_UPDATED' | 'PLAN_GRANT_CREATED' | 'PLAN_GRANT_REVOKED' | 'USER_ROLE_CHANGED' | 'USER_SUSPENDED' | 'USER_REINSTATED' | 'TICKET_CREATED' | 'TICKET_UPDATED' | 'TICKET_MESSAGE_ADDED' | 'ANNOUNCEMENT_CREATED' | 'ANNOUNCEMENT_UPDATED' | 'ANNOUNCEMENT_DELETED', entityType: string, entityId: string, metadata?: Record<string, unknown>) {
    return this.prisma.auditLog.create({ data: { actorId, action, entityType, entityId, metadata: metadata as Prisma.InputJsonValue | undefined } }).catch(() => undefined);
  }

  // ---------------------------------------------------------------- SUPERADMIN

  async overview() {
    const now = new Date();
    const startOfDay = new Date(now); startOfDay.setHours(0, 0, 0, 0);
    const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const sevenDaysAgo = new Date(now.getTime() - 7 * DAY_MS);
    const [
      users, activeUsers, unverifiedUsers, suspendedUsers, workspaces,
      workflows, executionsByStatus, workflowsByStatus, executionsToday,
      queued, running, failed, aiTokens, recentExecutions, recentUsers, recentWorkspaces,
      auditTrail, ticketsByStatus, dbHealth,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { emailVerifiedAt: { not: null }, suspendedAt: null } }),
      this.prisma.user.count({ where: { emailVerifiedAt: null } }),
      this.prisma.user.count({ where: { suspendedAt: { not: null } } }),
      this.prisma.workspace.count(),
      this.prisma.workflow.count(),
      this.prisma.execution.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.workflow.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.execution.count({ where: { createdAt: { gte: startOfDay } } }),
      this.prisma.execution.count({ where: { status: 'QUEUED' } }),
      this.prisma.execution.count({ where: { status: 'RUNNING' } }),
      this.prisma.execution.count({ where: { status: 'FAILED' } }),
      this.prisma.aIUsageRecord.aggregate({ where: { createdAt: { gte: startOfMonth } }, _sum: { totalTokens: true } }),
      this.prisma.execution.findMany({
        take: 8, orderBy: { createdAt: 'desc' },
        include: { workflowVersion: { select: { version: true, workflow: { select: { name: true, workspace: { select: { name: true } } } } } } },
      }),
      this.prisma.user.findMany({ take: 8, orderBy: { createdAt: 'desc' }, select: { id: true, email: true, name: true, platformRole: true, createdAt: true, emailVerifiedAt: true } }),
      this.prisma.workspace.findMany({ take: 8, orderBy: { createdAt: 'desc' }, select: { id: true, name: true, slug: true, createdAt: true, owner: { select: { email: true } } } }),
      this.prisma.auditLog.findMany({ take: 10, orderBy: { createdAt: 'desc' }, include: { actor: { select: { email: true, name: true } } } }),
      this.prisma.supportTicket.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.$queryRaw<{ ok: boolean }[]>`SELECT true AS ok`.then((r) => r[0]?.ok === true).catch(() => false),
    ]);

    const execMap = Object.fromEntries(executionsByStatus.map((r) => [r.status, r._count._all]));
    const wfMap = Object.fromEntries(workflowsByStatus.map((r) => [r.status, r._count._all]));
    const ticketMap = Object.fromEntries(ticketsByStatus.map((r) => [r.status, r._count._all]));

    return {
      users: { total: users, active: activeUsers, unverified: unverifiedUsers, suspended: suspendedUsers },
      organizations: { total: workspaces, newLast7Days: await this.prisma.workspace.count({ where: { createdAt: { gte: sevenDaysAgo } } }) },
      workflows: { total: workflows, byStatus: wfMap },
      executions: {
        total: Object.values(execMap).reduce((a, b) => a + b, 0),
        today: executionsToday,
        byStatus: execMap,
        queue: { queued, running, failed },
      },
      aiTokensThisMonth: aiTokens._sum.totalTokens ?? 0,
      tickets: { total: Object.values(ticketMap).reduce((a, b) => a + b, 0), byStatus: ticketMap },
      system: {
        uptimeSeconds: Math.floor(process.uptime()),
        database: dbHealth ? 'ok' : 'unavailable',
        worker: { queued, running, failed },
        generatedAt: now,
      },
      recent: { executions: recentExecutions, users: recentUsers, workspaces: recentWorkspaces, audit: auditTrail },
    };
  }

  async systemHealth() {
    const started = Date.now();
    const [db, queue] = await Promise.all([
      this.prisma.$queryRaw<{ ok: boolean }[]>`SELECT true AS ok`.then(() => 'ok').catch(() => 'unavailable'),
      this.executions.getQueueHealth(),
    ]);
    const latencyMs = Date.now() - started;
    const [queued, running, failed, deadSchedules] = await Promise.all([
      this.prisma.execution.count({ where: { status: 'QUEUED' } }),
      this.prisma.execution.count({ where: { status: 'RUNNING' } }),
      this.prisma.execution.count({ where: { status: 'FAILED' } }),
      this.prisma.workflowScheduleRun.count({ where: { status: 'FAILED', createdAt: { gte: new Date(Date.now() - DAY_MS) } } }),
    ]);
    return {
      status: db === 'ok' && queue.redis === 'ok' && queue.worker === 'ok' ? 'ok' : 'degraded',
      uptimeSeconds: Math.floor(process.uptime()),
      checks: {
        api: 'ok',
        database: { status: db, latencyMs },
        queue: { queued, running, failed, redis: queue.redis, worker: queue.worker, counts: queue.counts, workerHeartbeatAt: queue.workerHeartbeatAt },
        schedules: { failedLast24h: deadSchedules },
      },
      timestamp: new Date().toISOString(),
    };
  }

  // ------------------------------------------------------- SHARED READ MODELS

  async listUsers(actor: Actor, q: PageQuery & { search?: string; status?: string; role?: string }) {
    const { page, pageSize, skip } = pageParams(q);
    let where: Prisma.UserWhereInput = {};
    if (q.search) where.OR = [{ email: { contains: q.search, mode: 'insensitive' } }, { name: { contains: q.search, mode: 'insensitive' } }];
    if (q.role && platformRoles.includes(q.role as (typeof platformRoles)[number])) where.platformRole = q.role as (typeof platformRoles)[number];
    if (q.status === 'suspended') where.suspendedAt = { not: null };
    else if (q.status === 'unverified') where.emailVerifiedAt = null;
    else if (q.status === 'active') where = { ...where, emailVerifiedAt: { not: null }, suspendedAt: null };
    const isSuper = actor.platformRole === 'SUPERADMIN';
    // Non-superadmins only ever see standard user accounts — platform staff are hidden.
    if (!isSuper) where.platformRole = 'USER';
    const [total, items] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where, skip, take: pageSize, orderBy: { createdAt: 'desc' },
        select: {
          id: true, email: true, name: true, platformRole: true, emailVerifiedAt: true, suspendedAt: true, createdAt: true,
          _count: { select: { memberships: true } },
        },
      }),
    ]);
    return {
      items: items.map((u) => ({
        ...u,
        status: u.suspendedAt ? 'SUSPENDED' : u.emailVerifiedAt ? 'ACTIVE' : 'PENDING',
      })),
      page, pageSize, total, totalPages: Math.ceil(total / pageSize),
    };
  }

  async listWorkspaces(q: PageQuery & { search?: string }) {
    const { page, pageSize, skip } = pageParams(q);
    const where: Prisma.WorkspaceWhereInput = q.search
      ? { OR: [{ name: { contains: q.search, mode: 'insensitive' } }, { slug: { contains: q.search, mode: 'insensitive' } }] }
      : {};
    const [total, workspaces] = await Promise.all([
      this.prisma.workspace.count({ where }),
      this.prisma.workspace.findMany({
        where, skip, take: pageSize, orderBy: { createdAt: 'desc' },
        include: {
          owner: { select: { id: true, email: true, name: true, platformRole: true } },
          _count: { select: { memberships: true, workflows: true } },
        },
      }),
    ]);
    // Attach 7-day execution activity per workspace.
    const ids = workspaces.map((w) => w.id);
    const activity = ids.length
      ? await this.prisma.execution.groupBy({
          by: ['workflowVersionId'],
          where: { createdAt: { gte: new Date(Date.now() - 7 * DAY_MS) }, workflowVersion: { workflow: { workspaceId: { in: ids } } } },
          _count: { _all: true },
        }).then(async (rows) => {
          const versions = await this.prisma.workflowVersion.findMany({ where: { id: { in: rows.map((r) => r.workflowVersionId) } }, select: { id: true, workflow: { select: { workspaceId: true } } } });
          const map = new Map<string, number>();
          for (const row of rows) {
            const ws = versions.find((v) => v.id === row.workflowVersionId)?.workflow.workspaceId;
            if (ws) map.set(ws, (map.get(ws) ?? 0) + row._count._all);
          }
          return map;
        })
      : new Map<string, number>();
    return {
      items: workspaces.map((w) => ({ ...w, executionsLast7Days: activity.get(w.id) ?? 0 })),
      page, pageSize, total, totalPages: Math.ceil(total / pageSize),
    };
  }

  async listWorkflows(q: PageQuery & { search?: string; status?: string }) {
    const { page, pageSize, skip } = pageParams(q);
    const where: Prisma.WorkflowWhereInput = {};
    if (q.search) where.name = { contains: q.search, mode: 'insensitive' };
    if (q.status && ['DRAFT', 'ACTIVE', 'PAUSED', 'ARCHIVED'].includes(q.status)) where.status = q.status as 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'ARCHIVED';
    const [total, items] = await Promise.all([
      this.prisma.workflow.count({ where }),
      this.prisma.workflow.findMany({
        where, skip, take: pageSize, orderBy: { updatedAt: 'desc' },
        include: {
          workspace: { select: { id: true, name: true, slug: true } },
          _count: { select: { versions: true } },
        },
      }),
    ]);
    // Executions live on WorkflowVersion, so a filtered _count is not possible in one query.
    // Aggregate the last-7-days executions per workflow with a groupBy instead.
    const since = new Date(Date.now() - 7 * DAY_MS);
    const workflowIds = items.map((w) => w.id);
    const executionsLast7Days = workflowIds.length
      ? await this.prisma.execution.groupBy({
          by: ['workflowVersionId'],
          where: { createdAt: { gte: since }, workflowVersion: { workflowId: { in: workflowIds } } },
          _count: { _all: true },
        }).then(async (rows) => {
          const versions = await this.prisma.workflowVersion.findMany({
            where: { id: { in: rows.map((r) => r.workflowVersionId) } },
            select: { id: true, workflowId: true },
          });
          const versionToWorkflow = new Map(versions.map((v) => [v.id, v.workflowId]));
          const map = new Map<string, number>();
          for (const row of rows) {
            const workflowId = versionToWorkflow.get(row.workflowVersionId);
            if (workflowId) map.set(workflowId, (map.get(workflowId) ?? 0) + row._count._all);
          }
          return map;
        })
      : new Map<string, number>();
    return {
      items: items.map((w) => ({ ...w, _count: { ...w._count, executions: executionsLast7Days.get(w.id) ?? 0 } })),
      page, pageSize, total, totalPages: Math.ceil(total / pageSize),
    };
  }

  async getExecutionTrace(executionId: string) {
    const execution = await this.prisma.execution.findUnique({
      where: { id: executionId },
      include: {
        workflowVersion: {
          select: {
            version: true,
            workflow: { select: { id: true, name: true, workspace: { select: { id: true, name: true } } } },
          },
        },
        steps: {
          orderBy: [{ attempt: 'asc' }, { stepOrder: 'asc' }],
          select: {
            id: true, nodeId: true, nodeType: true, stepOrder: true, attempt: true, status: true,
            startedAt: true, finishedAt: true, input: true, output: true, error: true,
          },
        },
      },
    });
    if (!execution) throw new NotFoundException('Execution not found.');
    return {
      ...execution,
      error: redactExecutionData(execution.error),
      steps: execution.steps.map((step) => ({
        ...step,
        input: redactExecutionData(step.input),
        output: redactExecutionData(step.output),
        error: redactExecutionData(step.error),
      })),
    };
  }

  async listExecutions(q: PageQuery & { status?: string; workspaceId?: string; from?: string; to?: string }) {
    const { page, pageSize, skip } = pageParams(q);
    const where: Prisma.ExecutionWhereInput = {};
    if (q.status && ['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELLED'].includes(q.status)) where.status = q.status as 'QUEUED' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED';
    if (q.workspaceId) where.workflowVersion = { workflow: { workspaceId: q.workspaceId } };
    if (q.from || q.to) {
      where.createdAt = {
        ...(q.from ? { gte: new Date(q.from) } : {}),
        ...(q.to ? { lte: new Date(q.to) } : {}),
      };
    }
    const [total, items] = await Promise.all([
      this.prisma.execution.count({ where }),
      this.prisma.execution.findMany({
        where, skip, take: pageSize, orderBy: { createdAt: 'desc' },
        include: {
          workflowVersion: { select: { version: true, workflow: { select: { id: true, name: true, workspaceId: true, workspace: { select: { name: true } } } } } },
          _count: { select: { steps: true } },
        },
      }),
    ]);
    return { items, page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
  }

  // ------------------------------------------------------------- PLATFORM_ADMIN

  async operationsOverview() {
    const now = new Date();
    const dayAgo = new Date(now.getTime() - DAY_MS);
    const weekAgo = new Date(now.getTime() - 7 * DAY_MS);
    const [
      totalUsers, activeUsers, pendingUsers, suspendedUsers,
      activeOrgs, totalOrgs, workflowActivity, execToday, failedToday,
      queuedBacklog, recentAudit, failedSchedules,
    ] = await Promise.all([
      this.prisma.user.count({ where: { platformRole: 'USER' } }),
      this.prisma.user.count({ where: { platformRole: 'USER', emailVerifiedAt: { not: null }, suspendedAt: null } }),
      this.prisma.user.count({ where: { emailVerifiedAt: null, suspendedAt: null } }),
      this.prisma.user.count({ where: { suspendedAt: { not: null } } }),
      this.prisma.workspace.count(),
      this.prisma.workspace.count(),
      this.prisma.execution.count({ where: { createdAt: { gte: weekAgo } } }),
      this.prisma.execution.count({ where: { createdAt: { gte: dayAgo } } }),
      this.prisma.execution.count({ where: { status: 'FAILED', createdAt: { gte: dayAgo } } }),
      this.prisma.execution.count({ where: { status: 'QUEUED' } }),
      this.prisma.auditLog.findMany({ take: 10, orderBy: { createdAt: 'desc' }, include: { actor: { select: { email: true, name: true } } } }),
      this.prisma.workflowScheduleRun.count({ where: { status: 'FAILED', createdAt: { gte: dayAgo } } }),
    ]);
    const alerts: { severity: 'warning' | 'critical'; message: string }[] = [];
    if (failedToday > 0) alerts.push({ severity: 'warning', message: `${failedToday} workflow execution${failedToday === 1 ? '' : 's'} failed in the last 24 hours.` });
    if (queuedBacklog > 25) alerts.push({ severity: 'critical', message: `Execution queue backlog is high (${queuedBacklog} queued).` });
    if (failedSchedules > 0) alerts.push({ severity: 'warning', message: `${failedSchedules} scheduled run${failedSchedules === 1 ? '' : 's'} failed in the last 24 hours.` });
    if (pendingUsers > 0) alerts.push({ severity: 'warning', message: `${pendingUsers} registration${pendingUsers === 1 ? '' : 's'} awaiting email verification.` });
    return {
      users: { managed: totalUsers, active: activeUsers, pendingVerification: pendingUsers, suspended: suspendedUsers },
      organizations: { total: totalOrgs },
      workflowActivity: { executionsLast7Days: workflowActivity, executionsLast24h: execToday, failedLast24h: failedToday },
      operations: { queuedBacklog, failedSchedulesLast24h: failedSchedules },
      alerts,
      recentActivity: recentAudit,
      generatedAt: now,
    };
  }

  // ------------------------------------------------------------------ ANALYST

  async analyticsOverview(q: { from?: string; to?: string; workspaceId?: string }) {
    const range = this.dateRange(q);
    const execWhere: Prisma.ExecutionWhereInput = { createdAt: range };
    if (q.workspaceId) execWhere.workflowVersion = { workflow: { workspaceId: q.workspaceId } };
    const [statusGroups, tokens, executionsTotal, usersTotal, orgsTotal, failedSteps] = await Promise.all([
      this.prisma.execution.groupBy({ by: ['status'], where: execWhere, _count: { _all: true } }),
      this.prisma.aIUsageRecord.aggregate({ where: { createdAt: range }, _sum: { totalTokens: true, inputTokens: true, outputTokens: true }, _count: { _all: true } }),
      this.prisma.execution.count({ where: execWhere }),
      this.prisma.user.count({ where: { createdAt: range } }),
      this.prisma.workspace.count({ where: { createdAt: range } }),
      this.prisma.executionStep.count({ where: { status: 'FAILED', execution: { createdAt: range } } }),
    ]);
    const durations = await this.prisma.$queryRaw<{ avg_ms: number | null }[]>`
      SELECT AVG(EXTRACT(EPOCH FROM ("finishedAt" - "startedAt")) * 1000) AS avg_ms
      FROM "Execution" WHERE "startedAt" IS NOT NULL AND "finishedAt" IS NOT NULL
        AND "createdAt" >= ${range.gte ?? new Date(0)} ${range.lte ? Prisma.sql`AND "createdAt" <= ${range.lte}` : Prisma.empty}
    `;
    const byStatus = Object.fromEntries(statusGroups.map((r) => [r.status, r._count._all]));
    const succeeded = byStatus.SUCCEEDED ?? 0;
    const failed = byStatus.FAILED ?? 0;
    const completed = succeeded + failed;
    return {
      kpis: {
        workflowsAnalyzed: executionsTotal,
        successRate: completed ? Math.round((succeeded / completed) * 1000) / 10 : 0,
        failureRate: completed ? Math.round((failed / completed) * 1000) / 10 : 0,
        avgExecutionMs: durations[0]?.avg_ms ? Math.round(Number(durations[0].avg_ms)) : null,
        apiTokens: tokens._sum.totalTokens ?? 0,
        apiCalls: tokens._count._all,
        newUsersInRange: usersTotal,
        newOrganizationsInRange: orgsTotal,
        failedSteps,
      },
      executionsByStatus: byStatus,
      range: { from: range.gte?.toISOString() ?? null, to: range.lte?.toISOString() ?? null },
    };
  }

  async analyticsTimeseries(q: { metric?: string; from?: string; to?: string; workspaceId?: string; groupBy?: 'day' | 'week' | 'month' }) {
    const range = this.dateRange(q);
    const groupBy = q.groupBy === 'week' ? 'week' : q.groupBy === 'month' ? 'month' : 'day';
    const trunc = { day: 'day', week: 'week', month: 'month' }[groupBy];
    const workspaceFilter = q.workspaceId
      ? Prisma.sql`AND w."workspaceId" = ${q.workspaceId}`
      : Prisma.empty;

    if (q.metric === 'users') {
      const rows = await this.prisma.$queryRaw<{ bucket: Date; count: bigint }[]>`
        SELECT date_trunc(${trunc}, "createdAt") AS bucket, COUNT(*)::bigint AS count
        FROM "User" WHERE "createdAt" >= ${range.gte ?? new Date(0)}
        ${range.lte ? Prisma.sql`AND "createdAt" <= ${range.lte}` : Prisma.empty}
        GROUP BY 1 ORDER BY 1`;
      return { metric: 'users', groupBy, points: rows.map((r) => ({ date: r.bucket, value: Number(r.count) })) };
    }
    if (q.metric === 'organizations') {
      const rows = await this.prisma.$queryRaw<{ bucket: Date; count: bigint }[]>`
        SELECT date_trunc(${trunc}, "createdAt") AS bucket, COUNT(*)::bigint AS count
        FROM "Workspace" WHERE "createdAt" >= ${range.gte ?? new Date(0)}
        ${range.lte ? Prisma.sql`AND "createdAt" <= ${range.lte}` : Prisma.empty}
        GROUP BY 1 ORDER BY 1`;
      return { metric: 'organizations', groupBy, points: rows.map((r) => ({ date: r.bucket, value: Number(r.count) })) };
    }
    if (q.metric === 'tokens') {
      const rows = await this.prisma.$queryRaw<{ bucket: Date; total: bigint }[]>`
        SELECT date_trunc(${trunc}, "createdAt") AS bucket, COALESCE(SUM("totalTokens"),0)::bigint AS total
        FROM "AIUsageRecord" WHERE "createdAt" >= ${range.gte ?? new Date(0)}
        ${range.lte ? Prisma.sql`AND "createdAt" <= ${range.lte}` : Prisma.empty}
        GROUP BY 1 ORDER BY 1`;
      return { metric: 'tokens', groupBy, points: rows.map((r) => ({ date: r.bucket, value: Number(r.total) })) };
    }

    // executions: counts per status per bucket
    const rows = await this.prisma.$queryRaw<{ bucket: Date; status: string; count: bigint }[]>`
      SELECT date_trunc(${trunc}, e."createdAt") AS bucket, e."status"::text AS status, COUNT(*)::bigint AS count
      FROM "Execution" e
      JOIN "WorkflowVersion" wv ON wv."id" = e."workflowVersionId"
      JOIN "Workflow" w ON w."id" = wv."workflowId"
      WHERE e."createdAt" >= ${range.gte ?? new Date(0)}
      ${range.lte ? Prisma.sql`AND e."createdAt" <= ${range.lte}` : Prisma.empty}
      ${workspaceFilter}
      GROUP BY 1, 2 ORDER BY 1`;
    const points = new Map<string, Record<string, number>>();
    for (const row of rows) {
      const key = row.bucket.toISOString();
      const entry = points.get(key) ?? {};
      entry[row.status] = Number(row.count);
      points.set(key, entry);
    }
    return {
      metric: 'executions', groupBy,
      points: [...points.entries()].map(([date, statuses]) => ({ date, ...statuses })),
    };
  }

  async analyticsExecutions(q: { from?: string; to?: string; workspaceId?: string }) {
    const range = this.dateRange(q);
    const base: Prisma.ExecutionWhereInput = { createdAt: range };
    if (q.workspaceId) base.workflowVersion = { workflow: { workspaceId: q.workspaceId } };

    const [durationBuckets, errorGroups, statusGroups] = await Promise.all([
      this.prisma.$queryRaw<{ bucket: string; count: bigint }[]>`
        SELECT CASE
          WHEN EXTRACT(EPOCH FROM ("finishedAt" - "startedAt")) < 1 THEN '<1s'
          WHEN EXTRACT(EPOCH FROM ("finishedAt" - "startedAt")) < 5 THEN '1-5s'
          WHEN EXTRACT(EPOCH FROM ("finishedAt" - "startedAt")) < 30 THEN '5-30s'
          WHEN EXTRACT(EPOCH FROM ("finishedAt" - "startedAt")) < 120 THEN '30s-2m'
          ELSE '>2m' END AS bucket,
          COUNT(*)::bigint AS count
        FROM "Execution"
        WHERE "startedAt" IS NOT NULL AND "finishedAt" IS NOT NULL AND "createdAt" >= ${range.gte ?? new Date(0)}
        ${range.lte ? Prisma.sql`AND "createdAt" <= ${range.lte}` : Prisma.empty}
        GROUP BY 1`,
      this.prisma.$queryRaw<{ code: string; count: bigint }[]>`
        SELECT COALESCE("error"->>'code', 'UNKNOWN') AS code, COUNT(*)::bigint AS count
        FROM "Execution"
        WHERE "status" = 'FAILED' AND "createdAt" >= ${range.gte ?? new Date(0)}
        ${range.lte ? Prisma.sql`AND "createdAt" <= ${range.lte}` : Prisma.empty}
        GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
      this.prisma.execution.groupBy({ by: ['status'], where: base, _count: { _all: true } }),
    ]);

    const perWorkflow = await this.prisma.$queryRaw<{ workflow: string; workspace: string; total: bigint; succeeded: bigint; failed: bigint; avg_ms: number | null }[]>`
      SELECT w."name" AS workflow, ws."name" AS workspace,
        COUNT(*)::bigint AS total,
        COUNT(*) FILTER (WHERE e."status" = 'SUCCEEDED')::bigint AS succeeded,
        COUNT(*) FILTER (WHERE e."status" = 'FAILED')::bigint AS failed,
        AVG(EXTRACT(EPOCH FROM (e."finishedAt" - e."startedAt")) * 1000) FILTER (WHERE e."startedAt" IS NOT NULL AND e."finishedAt" IS NOT NULL) AS avg_ms
      FROM "Execution" e
      JOIN "WorkflowVersion" wv ON wv."id" = e."workflowVersionId"
      JOIN "Workflow" w ON w."id" = wv."workflowId"
      JOIN "Workspace" ws ON ws."id" = w."workspaceId"
      WHERE e."createdAt" >= ${range.gte ?? new Date(0)}
      ${range.lte ? Prisma.sql`AND e."createdAt" <= ${range.lte}` : Prisma.empty}
      ${q.workspaceId ? Prisma.sql`AND ws."id" = ${q.workspaceId}` : Prisma.empty}
      GROUP BY w."name", ws."name" ORDER BY total DESC LIMIT 20`;

    return {
      durationDistribution: durationBuckets.map((r) => ({ bucket: r.bucket, count: Number(r.count) })),
      errorCategories: errorGroups.map((r) => ({ code: r.code, count: Number(r.count) })),
      statusDistribution: Object.fromEntries(statusGroups.map((r) => [r.status, r._count._all])),
      perWorkflow: perWorkflow.map((r) => ({
        workflow: r.workflow, workspace: r.workspace, total: Number(r.total),
        succeeded: Number(r.succeeded), failed: Number(r.failed),
        avgExecutionMs: r.avg_ms ? Math.round(Number(r.avg_ms)) : null,
        successRate: Number(r.total) ? Math.round((Number(r.succeeded) / Number(r.total)) * 1000) / 10 : 0,
      })),
    };
  }

  private dateRange(q: { from?: string; to?: string }) {
    const to = q.to ? new Date(q.to) : new Date();
    const from = q.from ? new Date(q.from) : new Date(to.getTime() - 30 * DAY_MS);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) {
      throw new BadRequestException('Invalid date range.');
    }
    return { gte: from, lte: to };
  }

  // ------------------------------------------------------------------- TICKETS

  async listTickets(actor: Actor, q: PageQuery & { status?: string; priority?: string; assigneeId?: string; search?: string; mine?: string }) {
    const { page, pageSize, skip } = pageParams(q);
    const where: Prisma.SupportTicketWhereInput = {};
    if (q.status && ticketStatuses.includes(q.status as (typeof ticketStatuses)[number])) where.status = q.status as (typeof ticketStatuses)[number];
    if (q.priority && ticketPriorities.includes(q.priority as (typeof ticketPriorities)[number])) where.priority = q.priority as (typeof ticketPriorities)[number];
    if (q.assigneeId === 'me') where.assigneeId = actor.sub;
    else if (q.assigneeId) where.assigneeId = q.assigneeId;
    if (q.search) where.OR = [{ subject: { contains: q.search, mode: 'insensitive' } }, { description: { contains: q.search, mode: 'insensitive' } }];
    const [total, items, statusGroups] = await Promise.all([
      this.prisma.supportTicket.count({ where }),
      this.prisma.supportTicket.findMany({
        where, skip, take: pageSize, orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        include: {
          customer: { select: { id: true, email: true, name: true } },
          assignee: { select: { id: true, email: true, name: true } },
          _count: { select: { messages: true } },
        },
      }),
      this.prisma.supportTicket.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);
    const byStatus = Object.fromEntries(statusGroups.map((r) => [r.status, r._count._all]));
    return {
      items: items.map((t) => ({ ...t, ticketRef: `FF-${String(t.ticketNumber).padStart(5, '0')}` })),
      page, pageSize, total, totalPages: Math.ceil(total / pageSize),
      summary: {
        total: Object.values(byStatus).reduce((a, b) => a + b, 0),
        open: (byStatus.OPEN ?? 0) + (byStatus.ASSIGNED ?? 0),
        inProgress: (byStatus.IN_PROGRESS ?? 0) + (byStatus.WAITING_FOR_CUSTOMER ?? 0),
        resolved: byStatus.RESOLVED ?? 0,
        escalated: byStatus.ESCALATED ?? 0,
        closed: byStatus.CLOSED ?? 0,
        highPriority: await this.prisma.supportTicket.count({ where: { priority: { in: ['HIGH', 'CRITICAL'] }, status: { notIn: ['RESOLVED', 'CLOSED'] } } }),
      },
    };
  }

  async ticketStats(actor: Actor) {
    const now = new Date();
    const dayAgo = new Date(now.getTime() - DAY_MS);
    const closedCount = await this.prisma.supportTicket.count({ where: { status: 'CLOSED' } });
    const [open, pending, inProgress, resolved, escalated, overdue, firstResponseRows, resolutionRows] = await Promise.all([
      this.prisma.supportTicket.count({ where: { status: 'OPEN' } }),
      this.prisma.supportTicket.count({ where: { status: 'ASSIGNED' } }),
      this.prisma.supportTicket.count({ where: { status: { in: ['IN_PROGRESS', 'WAITING_FOR_CUSTOMER'] } } }),
      this.prisma.supportTicket.count({ where: { status: 'RESOLVED' } }),
      this.prisma.supportTicket.count({ where: { status: 'ESCALATED' } }),
      this.prisma.supportTicket.count({ where: { status: { notIn: ['RESOLVED', 'CLOSED'] }, createdAt: { lt: dayAgo } } }),
      this.prisma.$queryRaw<{ avg_minutes: number | null }[]>`
        SELECT AVG(EXTRACT(EPOCH FROM (m."createdAt" - t."createdAt")) / 60) AS avg_minutes
        FROM "TicketMessage" m
        JOIN "SupportTicket" t ON t."id" = m."ticketId"
        JOIN "User" u ON u."id" = m."authorId"
        WHERE m."isInternal" = false AND u."platformRole" IN ('SUPPORT_AGENT', 'SUPERADMIN')`,
      this.prisma.$queryRaw<{ avg_hours: number | null }[]>`
        SELECT AVG(EXTRACT(EPOCH FROM ("resolvedAt" - "createdAt")) / 3600) AS avg_hours
        FROM "SupportTicket" WHERE "resolvedAt" IS NOT NULL`,
    ]);
    void actor;
    const avgFirstResponseMinutes = firstResponseRows[0]?.avg_minutes ? Math.round(Number(firstResponseRows[0].avg_minutes)) : null;
    const avgResolutionHours = resolutionRows[0]?.avg_hours ? Math.round(Number(resolutionRows[0].avg_hours) * 10) / 10 : null;
    return {
      total: open + pending + inProgress + resolved + escalated + closedCount,
      open, pending, inProgress, resolved, escalated, closed: closedCount, overdue,
      avgFirstResponseMinutes,
      avgResolutionHours,
      myOpenTickets: await this.prisma.supportTicket.count({ where: { assigneeId: actor.sub, status: { notIn: ['RESOLVED', 'CLOSED'] } } }),
    };
  }

  async getTicket(id: string) {
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id },
      include: {
        customer: { select: { id: true, email: true, name: true, platformRole: true, createdAt: true } },
        assignee: { select: { id: true, email: true, name: true } },
        messages: { orderBy: { createdAt: 'asc' }, include: { author: { select: { id: true, email: true, name: true, platformRole: true } } } },
      },
    });
    if (!ticket) throw new NotFoundException('Ticket not found.');
    return { ...ticket, ticketRef: `FF-${String(ticket.ticketNumber).padStart(5, '0')}` };
  }

  async createTicket(actor: Actor, input: { subject: string; description: string; category?: string; priority?: string; customerId?: string; assigneeId?: string }) {
    const customerId = input.customerId ?? actor.sub;
    const customer = await this.prisma.user.findUnique({ where: { id: customerId }, select: { id: true } });
    if (!customer) throw new BadRequestException('Customer not found.');
    if (input.assigneeId) await this.assertAssignable(input.assigneeId);
    const ticket = await this.prisma.supportTicket.create({
      data: {
        subject: input.subject.trim(),
        description: input.description.trim(),
        category: (input.category ?? 'GENERAL').toUpperCase(),
        priority: (ticketPriorities.includes(input.priority as (typeof ticketPriorities)[number]) ? input.priority : 'MEDIUM') as (typeof ticketPriorities)[number],
        status: input.assigneeId ? 'ASSIGNED' : 'OPEN',
        customerId,
        assigneeId: input.assigneeId ?? null,
      },
    });
    await this.prisma.ticketMessage.create({
      data: { ticketId: ticket.id, authorId: actor.sub, body: input.description.trim() },
    });
    await this.audit(actor.sub, 'TICKET_CREATED', 'SupportTicket', ticket.id, { subject: ticket.subject });
    return this.getTicket(ticket.id);
  }

  async updateTicket(actor: Actor, id: string, input: { status?: string; priority?: string; assigneeId?: string | null; category?: string }) {
    const ticket = await this.prisma.supportTicket.findUnique({ where: { id } });
    if (!ticket) throw new NotFoundException('Ticket not found.');
    const data: Prisma.SupportTicketUpdateInput = {};
    const changes: Record<string, unknown> = {};
    if (input.status !== undefined) {
      if (!ticketStatuses.includes(input.status as (typeof ticketStatuses)[number])) throw new BadRequestException('Unsupported ticket status.');
      data.status = input.status as (typeof ticketStatuses)[number];
      changes.status = input.status;
      if (input.status === 'RESOLVED') data.resolvedAt = new Date();
      if (input.status === 'CLOSED') { data.closedAt = new Date(); data.resolvedAt = ticket.resolvedAt ?? new Date(); }
      if (['OPEN', 'IN_PROGRESS', 'ESCALATED'].includes(input.status) && ticket.resolvedAt) data.resolvedAt = null;
    }
    if (input.priority !== undefined) {
      if (!ticketPriorities.includes(input.priority as (typeof ticketPriorities)[number])) throw new BadRequestException('Unsupported ticket priority.');
      data.priority = input.priority as (typeof ticketPriorities)[number];
      changes.priority = input.priority;
    }
    if (input.category !== undefined) { data.category = input.category.toUpperCase(); changes.category = input.category; }
    if (input.assigneeId !== undefined) {
      if (input.assigneeId) await this.assertAssignable(input.assigneeId);
      data.assignee = input.assigneeId ? { connect: { id: input.assigneeId } } : { disconnect: true };
      changes.assigneeId = input.assigneeId;
      if (!input.status && input.assigneeId && ticket.status === 'OPEN') data.status = 'ASSIGNED';
    }
    const updated = await this.prisma.supportTicket.update({ where: { id }, data });
    await this.audit(actor.sub, 'TICKET_UPDATED', 'SupportTicket', id, changes);
    return this.getTicket(updated.id);
  }

  async addTicketMessage(actor: Actor, ticketId: string, input: { body: string; isInternal?: boolean }) {
    const ticket = await this.prisma.supportTicket.findUnique({ where: { id: ticketId } });
    if (!ticket) throw new NotFoundException('Ticket not found.');
    const isInternal = Boolean(input.isInternal);
    const message = await this.prisma.ticketMessage.create({
      data: { ticketId, authorId: actor.sub, body: input.body.trim(), isInternal },
      include: { author: { select: { id: true, email: true, name: true, platformRole: true } } },
    });
    // Customer-facing replies move the ticket forward; internal notes do not.
    if (!isInternal && !['RESOLVED', 'CLOSED'].includes(ticket.status)) {
      const next = ticket.status === 'WAITING_FOR_CUSTOMER' ? 'IN_PROGRESS' : ticket.status === 'OPEN' ? 'IN_PROGRESS' : ticket.status;
      await this.prisma.supportTicket.update({ where: { id: ticketId }, data: { status: next } });
    }
    await this.audit(actor.sub, 'TICKET_MESSAGE_ADDED', 'SupportTicket', ticketId, { isInternal });
    return message;
  }

  private async assertAssignable(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { platformRole: true, suspendedAt: true } });
    if (!user || user.suspendedAt || !['SUPERADMIN', 'SUPPORT_AGENT'].includes(user.platformRole)) {
      throw new BadRequestException('Tickets can only be assigned to active support agents.');
    }
  }

  async listAgents() {
    return this.prisma.user.findMany({
      where: { platformRole: { in: ['SUPPORT_AGENT', 'SUPERADMIN'] }, suspendedAt: null },
      select: { id: true, email: true, name: true, platformRole: true },
      orderBy: { email: 'asc' },
    });
  }

  // ------------------------------------------------------------- USER ADMIN

  async updateUserRole(actor: Actor, userId: string, role: string) {
    if (!platformRoles.includes(role as (typeof platformRoles)[number])) {
      throw new BadRequestException('Unsupported platform role.');
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, platformRole: true } });
    if (!user) throw new NotFoundException('User not found.');
    if (user.platformRole === 'SUPERADMIN' && role !== 'SUPERADMIN') {
      const superadminCount = await this.prisma.user.count({ where: { platformRole: 'SUPERADMIN' } });
      if (superadminCount <= 1) throw new BadRequestException('The last SUPERADMIN cannot be demoted.');
    }
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { platformRole: role as (typeof platformRoles)[number] },
      select: { id: true, email: true, name: true, platformRole: true },
    });
    await this.audit(actor.sub, 'USER_ROLE_CHANGED', 'User', userId, { from: user.platformRole, to: role });
    return updated;
  }

  async setUserSuspension(actor: Actor, userId: string, suspend: boolean) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, platformRole: true, suspendedAt: true } });
    if (!user) throw new NotFoundException('User not found.');
    if (userId === actor.sub) throw new BadRequestException('You cannot suspend your own account.');
    const isSuper = actor.platformRole === 'SUPERADMIN';
    // Platform admins may only suspend plain workspace users — never platform staff.
    if (!isSuper && user.platformRole !== 'USER') {
      throw new ForbiddenException('Platform admins can only suspend standard user accounts.');
    }
    if (suspend && user.platformRole === 'SUPERADMIN') {
      const activeSuperadmins = await this.prisma.user.count({ where: { platformRole: 'SUPERADMIN', suspendedAt: null } });
      if (activeSuperadmins <= 1) throw new BadRequestException('The last active SUPERADMIN cannot be suspended.');
    }
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { suspendedAt: suspend ? new Date() : null },
      select: { id: true, email: true, name: true, platformRole: true, suspendedAt: true },
    });
    // Revoke all live sessions so suspension takes effect immediately.
    if (suspend) {
      await this.prisma.refreshSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    await this.audit(actor.sub, suspend ? 'USER_SUSPENDED' : 'USER_REINSTATED', 'User', userId, { email: user.email });
    return { ...updated, status: updated.suspendedAt ? 'SUSPENDED' : 'ACTIVE' };
  }

  // ------------------------------------------------------------ PLAN GRANTS

  async listUserPlanGrants(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, platformRole: true } });
    if (!user) throw new NotFoundException('User not found.');
    const items = await this.prisma.planGrant.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: { grantedBy: { select: { id: true, email: true, name: true } } },
    });
    const now = new Date();
    const active = items.find((grant) => !grant.revokedAt && grant.startsAt <= now && (!grant.expiresAt || grant.expiresAt > now)) ?? null;
    return { user, active, items };
  }

  async createUserPlanGrant(actor: Actor, userId: string, input: { tier: 'FREE' | 'PRO' | 'PREMIUM'; reason: string; expiresAt?: string }) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, platformRole: true } });
    if (!user) throw new NotFoundException('User not found.');
    if (user.platformRole !== 'USER') throw new BadRequestException('Plan grants can only be assigned to individual user accounts.');
    const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
    if (expiresAt && (!Number.isFinite(expiresAt.getTime()) || expiresAt <= new Date())) {
      throw new BadRequestException('expiresAt must be a valid future date. Omit it for permanent access.');
    }
    const now = new Date();
    const grant = await this.prisma.$transaction(async (tx) => {
      await tx.planGrant.updateMany({
        where: { userId, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
        data: { revokedAt: now },
      });
      return tx.planGrant.create({
        data: {
          userId,
          grantedById: actor.sub,
          tier: input.tier,
          reason: input.reason.trim(),
          expiresAt,
        },
        include: { grantedBy: { select: { id: true, email: true, name: true } } },
      });
    });
    await this.audit(actor.sub, 'PLAN_GRANT_CREATED', 'PlanGrant', grant.id, { userId, email: user.email, tier: grant.tier, expiresAt: grant.expiresAt, reason: grant.reason });
    return grant;
  }

  async revokeUserPlanGrant(actor: Actor, userId: string, grantId: string) {
    const grant = await this.prisma.planGrant.findFirst({ where: { id: grantId, userId } });
    if (!grant) throw new NotFoundException('Plan grant not found.');
    if (grant.revokedAt) return grant;
    const updated = await this.prisma.planGrant.update({ where: { id: grantId }, data: { revokedAt: new Date() } });
    await this.audit(actor.sub, 'PLAN_GRANT_REVOKED', 'PlanGrant', grantId, { userId, tier: grant.tier, reason: grant.reason });
    return updated;
  }

  // ---------------------------------------------------------- ANNOUNCEMENTS

  async listAnnouncements(q: PageQuery) {
    const { page, pageSize, skip } = pageParams(q);
    const [total, items] = await Promise.all([
      this.prisma.announcement.count(),
      this.prisma.announcement.findMany({
        skip, take: pageSize, orderBy: { createdAt: 'desc' },
        include: { createdBy: { select: { id: true, email: true, name: true } } },
      }),
    ]);
    return { items, page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
  }

  async createAnnouncement(actor: Actor, input: { title: string; body: string; severity?: string; active?: boolean }) {
    const announcement = await this.prisma.announcement.create({
      data: {
        title: input.title.trim(),
        body: input.body.trim(),
        severity: (input.severity ?? 'INFO').toUpperCase(),
        active: input.active ?? true,
        createdById: actor.sub,
      },
    });
    await this.audit(actor.sub, 'ANNOUNCEMENT_CREATED', 'Announcement', announcement.id, { title: announcement.title });
    return announcement;
  }

  async updateAnnouncement(actor: Actor, id: string, input: { title?: string; body?: string; severity?: string; active?: boolean }) {
    const existing = await this.prisma.announcement.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Announcement not found.');
    const updated = await this.prisma.announcement.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: input.title.trim() } : {}),
        ...(input.body !== undefined ? { body: input.body.trim() } : {}),
        ...(input.severity !== undefined ? { severity: input.severity.toUpperCase() } : {}),
        ...(input.active !== undefined ? { active: input.active } : {}),
      },
    });
    await this.audit(actor.sub, 'ANNOUNCEMENT_UPDATED', 'Announcement', id, { title: updated.title });
    return updated;
  }

  async deleteAnnouncement(actor: Actor, id: string) {
    const existing = await this.prisma.announcement.findUnique({ where: { id }, select: { id: true, title: true } });
    if (!existing) throw new NotFoundException('Announcement not found.');
    await this.prisma.announcement.delete({ where: { id } });
    await this.audit(actor.sub, 'ANNOUNCEMENT_DELETED', 'Announcement', id, { title: existing.title });
    return { success: true };
  }

  // ---------------------------------------------------------------- AUDIT LOG

  async listAuditLogs(q: PageQuery) {
    const { page, pageSize, skip } = pageParams(q);
    const [total, items] = await Promise.all([
      this.prisma.auditLog.count(),
      this.prisma.auditLog.findMany({
        skip, take: pageSize, orderBy: { createdAt: 'desc' },
        include: { actor: { select: { id: true, email: true, name: true } } },
      }),
    ]);
    return { items, page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
  }
}
