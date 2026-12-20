import { BadRequestException, Controller, Get, Headers, NotFoundException, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AccessTokenGuard, AuthenticatedRequest } from '../auth/access-token.guard';
import { PrismaService } from '../database/prisma.module';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { WorkflowExecutionService } from './execution.service';

@Controller('executions')
@UseGuards(AccessTokenGuard)
export class ExecutionsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaces: WorkspacesService,
    private readonly executionService: WorkflowExecutionService,
  ) {}

  private workspaceId(value?: string) {
    if (!value) throw new BadRequestException('X-Workspace-Id header is required.');
    return value;
  }

  @Get()
  async list(
    @Req() req: AuthenticatedRequest,
    @Headers('x-workspace-id') workspaceHeader?: string,
    @Query('take') takeInput?: string,
    @Query('cursor') cursor?: string,
  ) {
    const workspaceId = this.workspaceId(workspaceHeader);
    await this.workspaces.assertMember(req.user.sub, workspaceId);
    const take = Math.min(Math.max(Number(takeInput ?? 25) || 25, 1), 100);
    const rows = await this.prisma.execution.findMany({
      where: { workflowVersion: { workflow: { workspaceId } } },
      orderBy: { createdAt: 'desc' },
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: { workflowVersion: { select: { version: true, workflow: { select: { id: true, name: true } } } } },
    });
    const hasMore = rows.length > take;
    const items = rows.slice(0, take);
    return {
      items,
      nextCursor: hasMore ? items[items.length - 1]?.id ?? null : null,
    };
  }

  @Get(':id')
  async get(
    @Req() req: AuthenticatedRequest,
    @Headers('x-workspace-id') workspaceHeader: string | undefined,
    @Param('id') id: string,
  ) {
    const workspaceId = this.workspaceId(workspaceHeader);
    await this.workspaces.assertMember(req.user.sub, workspaceId);
    const execution = await this.prisma.execution.findFirst({
      where: { id, workflowVersion: { workflow: { workspaceId } } },
      include: { steps: { orderBy: { stepOrder: 'asc' } }, workflowVersion: { select: { version: true, workflow: { select: { id: true, name: true } } } } },
    });
    if (!execution) throw new NotFoundException('Execution not found.');
    return execution;
  }

  @Post(':id/retry')
  retry(
    @Req() req: AuthenticatedRequest,
    @Headers('x-workspace-id') workspaceHeader: string | undefined,
    @Param('id') id: string,
  ) {
    return this.executionService.retry(req.user.sub, this.workspaceId(workspaceHeader), id);
  }

  @Post(':id/cancel')
  async cancel(
    @Req() req: AuthenticatedRequest,
    @Headers('x-workspace-id') workspaceHeader: string | undefined,
    @Param('id') id: string,
  ) {
    return this.executionService.cancel(req.user.sub, this.workspaceId(workspaceHeader), id);
  }
}
