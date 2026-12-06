import { BadRequestException, Controller, Get, Headers, NotFoundException, Param, Req, UseGuards } from '@nestjs/common';
import { AccessTokenGuard, AuthenticatedRequest } from '../auth/access-token.guard';
import { PrismaService } from '../database/prisma.module';
import { WorkspacesService } from '../workspaces/workspaces.service';

@Controller('executions')
@UseGuards(AccessTokenGuard)
export class ExecutionsController {
  constructor(private readonly prisma: PrismaService, private readonly workspaces: WorkspacesService) {}
  @Get(':id')
  async get(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId: string | undefined, @Param('id') id: string) {
    if (!workspaceId) throw new BadRequestException('X-Workspace-Id header is required.');
    await this.workspaces.assertMember(req.user.sub, workspaceId);
    const execution = await this.prisma.execution.findFirst({ where: { id, workflowVersion: { workflow: { workspaceId } } }, select: { id: true, status: true, input: true, output: true, error: true, startedAt: true, finishedAt: true, createdAt: true } });
    if (!execution) throw new NotFoundException('Execution not found.');
    return execution;
  }
}
