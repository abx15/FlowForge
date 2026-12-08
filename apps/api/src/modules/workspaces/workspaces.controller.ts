import {
  Body, Controller, Delete, Get, Headers, HttpCode, Param, Patch, Post, Req, UseGuards,
} from '@nestjs/common';
import { IsEmail, IsIn, IsInt, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { AccessTokenGuard, AuthenticatedRequest } from '../auth/access-token.guard';
import { WorkspacesService } from './workspaces.service';

class CreateWorkspaceDto {
  @IsString() @MinLength(2) @MaxLength(80) name!: string;
}
class InviteMemberDto {
  @IsEmail() email!: string;
  @IsIn(['ADMIN', 'MEMBER', 'VIEWER']) role!: 'ADMIN' | 'MEMBER' | 'VIEWER';
}
class AcceptInvitationDto {
  @IsString() @MinLength(20) token!: string;
}
class UpdateMemberRoleDto {
  @IsIn(['ADMIN', 'MEMBER', 'VIEWER']) role!: 'ADMIN' | 'MEMBER' | 'VIEWER';
}
class UpdateAiTokenLimitDto {
  @IsInt() @Min(0) @Max(10000000) monthlyTokenLimit!: number;
}

@Controller('workspaces')
@UseGuards(AccessTokenGuard)
export class WorkspacesController {
  constructor(private readonly workspaces: WorkspacesService) {}

  @Get()
  list(@Req() req: AuthenticatedRequest) { return this.workspaces.listForUser(req.user.sub); }

  @Post()
  create(@Req() req: AuthenticatedRequest, @Body() body: CreateWorkspaceDto) {
    return this.workspaces.create(req.user.sub, body.name);
  }

  @Post('invitations/accept')
  @HttpCode(200)
  acceptInvitation(@Req() req: AuthenticatedRequest, @Body() body: AcceptInvitationDto) {
    return this.workspaces.acceptInvitation(req.user.sub, body.token);
  }

  @Get('current')
  async current(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId?: string) {
    if (!workspaceId) return { error: 'WORKSPACE_REQUIRED', message: 'Send the X-Workspace-Id header.' };
    const membership = await this.workspaces.assertMember(req.user.sub, workspaceId);
    return { id: workspaceId, role: membership.role };
  }

  @Get(':workspaceId/ai-usage')
  getAiUsage(@Req() req: AuthenticatedRequest, @Param('workspaceId') workspaceId: string) {
    return this.workspaces.getAiUsage(req.user.sub, workspaceId);
  }

  @Patch(':workspaceId/ai-usage-limit')
  setAiTokenLimit(@Req() req: AuthenticatedRequest, @Param('workspaceId') workspaceId: string, @Body() body: UpdateAiTokenLimitDto) {
    return this.workspaces.setAiMonthlyTokenLimit(req.user.sub, workspaceId, body.monthlyTokenLimit);
  }

  @Post(':workspaceId/invitations')
  invite(
    @Req() req: AuthenticatedRequest,
    @Param('workspaceId') workspaceId: string,
    @Body() body: InviteMemberDto,
  ) {
    return this.workspaces.invite(req.user.sub, workspaceId, body.email, body.role);
  }

  @Get(':workspaceId/members')
  listMembers(@Req() req: AuthenticatedRequest, @Param('workspaceId') workspaceId: string) {
    return this.workspaces.listMembers(req.user.sub, workspaceId);
  }

  @Patch(':workspaceId/members/:membershipId')
  updateMemberRole(
    @Req() req: AuthenticatedRequest,
    @Param('workspaceId') workspaceId: string,
    @Param('membershipId') membershipId: string,
    @Body() body: UpdateMemberRoleDto,
  ) {
    return this.workspaces.updateMemberRole(req.user.sub, workspaceId, membershipId, body.role);
  }

  @Delete(':workspaceId/members/:membershipId')
  removeMember(
    @Req() req: AuthenticatedRequest,
    @Param('workspaceId') workspaceId: string,
    @Param('membershipId') membershipId: string,
  ) {
    return this.workspaces.removeMember(req.user.sub, workspaceId, membershipId);
  }
}
