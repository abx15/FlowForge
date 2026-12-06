import { Controller, Get, Headers, UseGuards } from '@nestjs/common';
import { AccessTokenGuard, AuthenticatedRequest } from '../auth/access-token.guard';
import { Req } from '@nestjs/common';
import { WorkspacesService } from './workspaces.service';
@Controller('workspaces')
@UseGuards(AccessTokenGuard)
export class WorkspacesController {
  constructor(private readonly workspaces: WorkspacesService) {}
  @Get() list(@Req() req: AuthenticatedRequest) { return this.workspaces.listForUser(req.user.sub); }
  @Get('current') async current(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId?: string) {
    if (!workspaceId) return { error: 'WORKSPACE_REQUIRED', message: 'Send the X-Workspace-Id header.' };
    const membership = await this.workspaces.assertMember(req.user.sub, workspaceId);
    return { id: workspaceId, role: membership.role };
  }
}
