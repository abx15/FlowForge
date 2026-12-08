import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.module';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { validateWorkflowGraph } from './workflow-graph';

const emptyGraph = { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } };

@Injectable()
export class WorkflowsService {
  constructor(private readonly prisma: PrismaService, private readonly workspaces: WorkspacesService) {}

  async list(userId: string, workspaceId: string) {
    await this.workspaces.assertMember(userId, workspaceId);
    return this.prisma.workflow.findMany({
      where: { workspaceId },
      orderBy: { updatedAt: 'desc' },
      include: { _count: { select: { versions: true } }, versions: { orderBy: { version: 'desc' }, take: 1, select: { version: true, publishedAt: true } } },
    });
  }

  async create(userId: string, workspaceId: string, input: { name: string; description?: string }) {
    await this.workspaces.assertCanEdit(userId, workspaceId);
    return this.prisma.workflow.create({
      data: {
        workspaceId, name: input.name.trim(), description: input.description?.trim(),
        versions: { create: { version: 1, graph: emptyGraph } },
      },
      include: { versions: true },
    });
  }

  async get(userId: string, workspaceId: string, workflowId: string) {
    await this.workspaces.assertMember(userId, workspaceId);
    const workflow = await this.prisma.workflow.findFirst({
      where: { id: workflowId, workspaceId },
      include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
    });
    if (!workflow) throw new NotFoundException('Workflow not found.');
    return workflow;
  }

  async update(userId: string, workspaceId: string, workflowId: string, input: { name?: string; description?: string | null; graph?: unknown }) {
    await this.workspaces.assertCanEdit(userId, workspaceId);
    const current = await this.get(userId, workspaceId, workflowId);
    if (current.status === 'ARCHIVED') throw new BadRequestException('Archived workflows cannot be edited.');
    const graph = input.graph === undefined ? undefined : validateWorkflowGraph(input.graph);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.workflow.update({
        where: { id: workflowId },
        data: {
          name: input.name?.trim(),
          description: input.description === undefined ? undefined : input.description?.trim() ?? null,
          ...(graph ? { status: 'DRAFT' } : {}),
        },
      });
      if (graph) {
        const latest = current.versions[0];
        await tx.workflowVersion.create({
          data: { workflowId, version: (latest?.version ?? 0) + 1, graph: graph as object },
        });
      }
      return updated;
    });
  }

  async publish(userId: string, workspaceId: string, workflowId: string) {
    await this.workspaces.assertCanEdit(userId, workspaceId);
    const workflow = await this.get(userId, workspaceId, workflowId);
    if (workflow.status === 'ARCHIVED') throw new BadRequestException('Archived workflows cannot be published.');
    const version = workflow.versions[0];
    if (!version) throw new BadRequestException('Save a workflow version before publishing.');
    validateWorkflowGraph(version.graph);
    return this.prisma.$transaction(async (tx) => {
      await tx.workflowVersion.update({ where: { id: version.id }, data: { publishedAt: new Date() } });
      return tx.workflow.update({ where: { id: workflowId }, data: { status: 'ACTIVE' } });
    });
  }

  async pause(userId: string, workspaceId: string, workflowId: string) {
    await this.workspaces.assertCanEdit(userId, workspaceId);
    const workflow = await this.get(userId, workspaceId, workflowId);
    if (workflow.status !== 'ACTIVE') throw new BadRequestException('Only active workflows can be paused.');
    return this.prisma.workflow.update({ where: { id: workflowId }, data: { status: 'PAUSED' } });
  }

  async archive(userId: string, workspaceId: string, workflowId: string) {
    await this.workspaces.assertCanEdit(userId, workspaceId);
    await this.get(userId, workspaceId, workflowId);
    return this.prisma.workflow.update({ where: { id: workflowId }, data: { status: 'ARCHIVED' } });
  }
}
