import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.module';

const platformRoles = ['USER', 'SUPERADMIN', 'PLATFORM_ADMIN', 'ANALYST', 'SUPPORT_AGENT'] as const;

@Injectable()
export class PlatformAdminService {
  constructor(private readonly prisma: PrismaService) {}

  async overview() {
    const now = new Date();
    const startOfDay = new Date(now); startOfDay.setHours(0, 0, 0, 0);
    const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const [users, workspaces, workflows, executionsToday, queued, running, failed, aiTokens] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.workspace.count(),
      this.prisma.workflow.count(),
      this.prisma.execution.count({ where: { createdAt: { gte: startOfDay } } }),
      this.prisma.execution.count({ where: { status: 'QUEUED' } }),
      this.prisma.execution.count({ where: { status: 'RUNNING' } }),
      this.prisma.execution.count({ where: { status: 'FAILED' } }),
      this.prisma.aIUsageRecord.aggregate({ where: { createdAt: { gte: startOfMonth } }, _sum: { totalTokens: true } }),
    ]);
    return {
      users, workspaces, workflows, executionsToday, queue: { queued, running, failed },
      aiTokensThisMonth: aiTokens._sum.totalTokens ?? 0,
      generatedAt: now,
    };
  }

  async listWorkspaces(take = 50) {
    return this.prisma.workspace.findMany({
      take: Math.min(Math.max(take, 1), 100),
      orderBy: { createdAt: 'desc' },
      include: {
        owner: { select: { id: true, email: true, name: true } },
        _count: { select: { memberships: true, workflows: true } },
      },
    });
  }

  async listUsers(take = 50) {
    return this.prisma.user.findMany({
      take: Math.min(Math.max(take, 1), 100),
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, email: true, name: true, platformRole: true, emailVerifiedAt: true, createdAt: true,
        _count: { select: { memberships: true } },
      },
    });
  }

  async listExecutions(take = 50) {
    return this.prisma.execution.findMany({
      take: Math.min(Math.max(take, 1), 100),
      orderBy: { createdAt: 'desc' },
      include: {
        workflowVersion: { select: { version: true, workflow: { select: { id: true, name: true, workspaceId: true } } } },
      },
    });
  }

  async updateUserRole(userId: string, role: string) {
    if (!platformRoles.includes(role as (typeof platformRoles)[number])) {
      throw new BadRequestException('Unsupported platform role.');
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, platformRole: true } });
    if (!user) throw new NotFoundException('User not found.');
    if (user.platformRole === 'SUPERADMIN' && role !== 'SUPERADMIN') {
      const superadminCount = await this.prisma.user.count({ where: { platformRole: 'SUPERADMIN' } });
      if (superadminCount <= 1) throw new BadRequestException('The last SUPERADMIN cannot be demoted.');
    }
    return this.prisma.user.update({
      where: { id: userId },
      data: { platformRole: role as (typeof platformRoles)[number] },
      select: { id: true, email: true, name: true, platformRole: true },
    });
  }
}
