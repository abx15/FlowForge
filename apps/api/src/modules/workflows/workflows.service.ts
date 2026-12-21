import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@flowforge/database';
import { CacheService } from '../../common/cache/cache.module';
import { PrismaService } from '../database/prisma.module';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { validateWorkflowGraph } from './workflow-graph';

const emptyGraph = { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } };
const listKey = (workspaceId: string) => `wf:list:${workspaceId}`;
const getKey = (workspaceId: string, workflowId: string) => `wf:get:${workspaceId}:${workflowId}`;

@Injectable()
export class WorkflowsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaces: WorkspacesService,
    private readonly cache: CacheService,
  ) {}

  /** Drops cached reads for a workspace; pass workflowId to also drop its detail entry. */
  private invalidate(workspaceId: string, workflowId?: string) {
    const keys = [listKey(workspaceId)];
    if (workflowId) keys.push(getKey(workspaceId, workflowId));
    void this.cache.del(...keys);
  }

  async list(userId: string, workspaceId: string) {
    await this.workspaces.assertMember(userId, workspaceId);
    const cached = await this.cache.get<unknown[]>(listKey(workspaceId));
    if (cached) return cached;
    const workflows = await this.prisma.workflow.findMany({
      where: { workspaceId }, orderBy: { updatedAt: 'desc' },
      include: { _count: { select: { versions: true } }, versions: { orderBy: { version: 'desc' }, take: 1, select: { version: true, publishedAt: true } } },
    });
    await this.cache.set(listKey(workspaceId), workflows);
    return workflows;
  }

  async create(userId: string, workspaceId: string, input: { name: string; description?: string }) {
    await this.workspaces.assertCanEdit(userId, workspaceId);
    const workflow = await this.prisma.workflow.create({
      data: { workspaceId, name: input.name.trim(), description: input.description?.trim(), versions: { create: { version: 1, graph: emptyGraph } } },
      include: { versions: true },
    });
    this.invalidate(workspaceId);
    return workflow;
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

  /** Cached read for the editor-facing GET route; mutations keep using the uncached `get`. */
  async getCached(userId: string, workspaceId: string, workflowId: string) {
    await this.workspaces.assertMember(userId, workspaceId);
    const key = getKey(workspaceId, workflowId);
    const cached = await this.cache.get<unknown>(key);
    if (cached) return cached;
    const workflow = await this.get(userId, workspaceId, workflowId);
    await this.cache.set(key, workflow);
    return workflow;
  }

  async getVersions(userId: string, workspaceId: string, workflowId: string) {
    await this.workspaces.assertMember(userId, workspaceId);
    const workflow = await this.prisma.workflow.findFirst({ where: { id: workflowId, workspaceId }, select: { id: true } });
    if (!workflow) throw new NotFoundException('Workflow not found.');
    return this.prisma.workflowVersion.findMany({
      where: { workflowId },
      orderBy: { version: 'desc' },
      select: { id: true, version: true, publishedAt: true, createdAt: true },
    });
  }

  async update(
    userId: string,
    workspaceId: string,
    workflowId: string,
    input: { name?: string; description?: string | null; graph?: unknown; expectedVersion?: number },
  ) {
    await this.workspaces.assertCanEdit(userId, workspaceId);
    const current = await this.get(userId, workspaceId, workflowId);
    if (current.status === 'ARCHIVED') throw new BadRequestException('Archived workflows cannot be edited.');
    const graph = input.graph === undefined ? undefined : validateWorkflowGraph(input.graph);
    const result = await this.prisma.$transaction(async (tx) => {
      const latest = await tx.workflowVersion.findFirst({ where: { workflowId }, orderBy: { version: 'desc' } });
      if (graph && input.expectedVersion !== latest?.version) {
        throw new ConflictException('This workflow changed in another session. Reload the latest version before saving.');
      }
      const updated = await tx.workflow.update({
        where: { id: workflowId },
        data: {
          name: input.name?.trim(),
          description: input.description === undefined ? undefined : input.description?.trim() ?? null,
          ...(graph ? { status: 'DRAFT' } : {}),
        },
      });
      let latestVersion = latest?.version ?? 0;
      if (graph) {
        const created = await tx.workflowVersion.create({
          data: { workflowId, version: latestVersion + 1, graph: graph as object },
        });
        latestVersion = created.version;
      }
      return { ...updated, latestVersion };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    this.invalidate(workspaceId, workflowId);
    return result;
  }

  async publish(userId: string, workspaceId: string, workflowId: string) {
    await this.workspaces.assertCanEdit(userId, workspaceId);
    const workflow = await this.get(userId, workspaceId, workflowId);
    if (workflow.status === 'ARCHIVED') throw new BadRequestException('Archived workflows cannot be published.');
    const version = workflow.versions[0];
    if (!version) throw new BadRequestException('Save a workflow version before publishing.');
    validateWorkflowGraph(version.graph);
    return this.prisma.$transaction(async (tx) => {
      const latest = await tx.workflowVersion.findFirst({ where: { workflowId }, orderBy: { version: 'desc' } });
      if (latest?.id !== version.id) throw new ConflictException('A newer draft exists. Reload before publishing.');
      await tx.workflowVersion.update({ where: { id: version.id }, data: { publishedAt: new Date() } });
      return tx.workflow.update({ where: { id: workflowId }, data: { status: 'ACTIVE' } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }).then((result) => {
      this.invalidate(workspaceId, workflowId);
      return result;
    });
  }

  async pause(userId: string, workspaceId: string, workflowId: string) {
    await this.workspaces.assertCanEdit(userId, workspaceId);
    const workflow = await this.get(userId, workspaceId, workflowId);
    if (workflow.status !== 'ACTIVE') throw new BadRequestException('Only active workflows can be paused.');
    const result = await this.prisma.workflow.update({ where: { id: workflowId }, data: { status: 'PAUSED' } });
    this.invalidate(workspaceId, workflowId);
    return result;
  }

  async archive(userId: string, workspaceId: string, workflowId: string) {
    await this.workspaces.assertCanEdit(userId, workspaceId);
    await this.get(userId, workspaceId, workflowId);
    const result = await this.prisma.workflow.update({ where: { id: workflowId }, data: { status: 'ARCHIVED' } });
    this.invalidate(workspaceId, workflowId);
    return result;
  }

  async restoreVersion(userId: string, workspaceId: string, workflowId: string, versionNumber: number) {
    await this.workspaces.assertCanEdit(userId, workspaceId);
    const workflow = await this.get(userId, workspaceId, workflowId);
    if (workflow.status === 'ARCHIVED') throw new BadRequestException('Archived workflows cannot be restored.');
    const target = await this.prisma.workflowVersion.findFirst({
      where: { workflowId, version: versionNumber },
      select: { graph: true },
    });
    if (!target) throw new NotFoundException('Workflow version not found.');
    validateWorkflowGraph(target.graph);
    const result = await this.prisma.$transaction(async (tx) => {
      const latest = await tx.workflowVersion.findFirst({ where: { workflowId }, orderBy: { version: 'desc' } });
      const created = await tx.workflowVersion.create({
        data: { workflowId, version: (latest?.version ?? 0) + 1, graph: target.graph as object },
      });
      await tx.workflow.update({ where: { id: workflowId }, data: { status: 'DRAFT' } });
      return { version: created.version, graph: created.graph, status: 'DRAFT' };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    this.invalidate(workspaceId, workflowId);
    return result;
  }

  /** Copies the latest graph into a brand-new DRAFT workflow (no schedules, webhooks or history). */
  async duplicate(userId: string, workspaceId: string, workflowId: string) {
    await this.workspaces.assertCanEdit(userId, workspaceId);
    const source = await this.get(userId, workspaceId, workflowId);
    const latest = source.versions[0];
    const name = `${source.name}`.slice(0, 91).trimEnd() + ' (copy)';
    const copy = await this.prisma.workflow.create({
      data: {
        workspaceId, name, description: source.description,
        versions: { create: { version: 1, graph: (latest?.graph ?? emptyGraph) as object } },
      },
      include: { versions: true },
    });
    this.invalidate(workspaceId);
    return copy;
  }

  /** Permanently deletes an ARCHIVED workflow. Only owners and admins may do this. */
  async remove(userId: string, workspaceId: string, workflowId: string) {
    const membership = await this.workspaces.assertMember(userId, workspaceId);
    if (membership.role !== 'OWNER' && membership.role !== 'ADMIN') {
      throw new ForbiddenException('Only workspace owners and admins can permanently delete workflows.');
    }
    const workflow = await this.prisma.workflow.findFirst({ where: { id: workflowId, workspaceId }, select: { id: true, status: true } });
    if (!workflow) throw new NotFoundException('Workflow not found.');
    if (workflow.status !== 'ARCHIVED') {
      throw new BadRequestException('Archive the workflow before deleting it permanently.');
    }
    await this.prisma.$transaction(async (tx) => {
      // Executions reference versions without a cascade, so remove them first (steps cascade from executions).
      await tx.execution.deleteMany({ where: { workflowVersion: { workflowId } } });
      await tx.workflow.delete({ where: { id: workflowId } });
    });
    this.invalidate(workspaceId, workflowId);
    return { success: true };
  }
}
