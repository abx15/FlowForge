import {
  Body, Controller, Delete, Get, Headers, HttpCode, Param, Patch, Post, Query, Req, UseGuards,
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
class RenameWorkspaceDto {
  @IsString() @MinLength(2) @MaxLength(80) name!: string;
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
class TransferOwnershipDto {
  @IsString() @MinLength(1) @MaxLength(64) membershipId!: string;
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

  @Get(':workspaceId/invitations')
  listInvitations(@Req() req: AuthenticatedRequest, @Param('workspaceId') workspaceId: string) {
    return this.workspaces.listInvitations(req.user.sub, workspaceId);
  }

  @Delete(':workspaceId/invitations/:invitationId')
  revokeInvitation(
    @Req() req: AuthenticatedRequest,
    @Param('workspaceId') workspaceId: string,
    @Param('invitationId') invitationId: string,
  ) {
    return this.workspaces.revokeInvitation(req.user.sub, workspaceId, invitationId);
  }

  @Post(':workspaceId/transfer')
  @HttpCode(200)
  transferOwnership(@Req() req: AuthenticatedRequest, @Param('workspaceId') workspaceId: string, @Body() body: TransferOwnershipDto) {
    return this.workspaces.transferOwnership(req.user.sub, workspaceId, body.membershipId);
  }

  @Post(':workspaceId/leave')
  @HttpCode(200)
  leave(@Req() req: AuthenticatedRequest, @Param('workspaceId') workspaceId: string) {
    return this.workspaces.leave(req.user.sub, workspaceId);
  }

  @Patch(':workspaceId')
  rename(@Req() req: AuthenticatedRequest, @Param('workspaceId') workspaceId: string, @Body() body: RenameWorkspaceDto) {
    return this.workspaces.rename(req.user.sub, workspaceId, body.name);
  }

  @Delete(':workspaceId')
  deleteWorkspace(@Req() req: AuthenticatedRequest, @Param('workspaceId') workspaceId: string, @Query('confirmName') confirmName = '') {
    return this.workspaces.deleteWorkspace(req.user.sub, workspaceId, confirmName);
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
