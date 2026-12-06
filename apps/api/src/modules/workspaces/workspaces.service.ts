import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.module';
@Injectable()
export class WorkspacesService {
  constructor(private readonly prisma: PrismaService) {}
  listForUser(userId: string) { return this.prisma.membership.findMany({ where: { userId }, include: { workspace: true }, orderBy: { createdAt: 'asc' } }).then((rows) => rows.map(({ workspace, role }) => ({ ...workspace, role }))); }
  async assertMember(userId: string, workspaceId: string) {
    const membership = await this.prisma.membership.findUnique({ where: { userId_workspaceId: { userId, workspaceId } } });
    if (!membership) throw new NotFoundException('Workspace not found.');
    return membership;
  }
  async assertCanEdit(userId: string, workspaceId: string) {
    const membership = await this.assertMember(userId, workspaceId);
    if (membership.role === 'VIEWER') throw new ForbiddenException('You do not have permission to modify this workspace.');
    return membership;
  }
}
