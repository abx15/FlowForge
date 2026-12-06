import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.module';
import { WorkspacesService } from '../workspaces/workspaces.service';

const emptyGraph = { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } };
@Injectable()
export class WorkflowsService {
  constructor(private readonly prisma: PrismaService, private readonly workspaces: WorkspacesService) {}
  async list(userId: string, workspaceId: string) {
    await this.workspaces.assertMember(userId, workspaceId);
    return this.prisma.workflow.findMany({ where: { workspaceId }, orderBy: { updatedAt: 'desc' }, include: { _count: { select: { versions: true } } } });
  }
  async create(userId: string, workspaceId: string, input: { name: string; description?: string }) {
    await this.workspaces.assertCanEdit(userId, workspaceId);
    return this.prisma.workflow.create({ data: { workspaceId, name: input.name.trim(), description: input.description?.trim(), versions: { create: { version: 1, graph: emptyGraph } } }, include: { versions: true } });
  }
  async get(userId: string, workspaceId: string, workflowId: string) {
    await this.workspaces.assertMember(userId, workspaceId);
    const workflow = await this.prisma.workflow.findFirst({ where: { id: workflowId, workspaceId }, include: { versions: { orderBy: { version: 'desc' }, take: 1 } } });
    if (!workflow) throw new NotFoundException('Workflow not found.');
    return workflow;
  }
  async update(userId: string, workspaceId: string, workflowId: string, input: { name?: string; description?: string | null; graph?: unknown }) {
    await this.workspaces.assertCanEdit(userId, workspaceId);
    const current = await this.get(userId, workspaceId, workflowId);
    if (current.status === 'ARCHIVED') throw new BadRequestException('Archived workflows cannot be edited.');
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.workflow.update({ where: { id: workflowId }, data: { name: input.name?.trim(), description: input.description === undefined ? undefined : input.description?.trim() ?? null } });
      if (input.graph !== undefined) {
        const latest = current.versions[0];
        await tx.workflowVersion.create({ data: { workflowId, version: (latest?.version ?? 0) + 1, graph: input.graph as object } });
      }
      return updated;
    });
  }
}
