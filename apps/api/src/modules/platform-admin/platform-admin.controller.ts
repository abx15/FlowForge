import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { Type } from 'class-transformer';
import { AccessTokenGuard, AuthenticatedRequest } from '../auth/access-token.guard';
import { PlatformRoleGuard } from '../auth/platform-role.guard';
import { PlatformRoles } from '../auth/platform-roles.decorator';
import { PlatformPermissionGuard } from '../auth/platform-permission.guard';
import { PlatformPermissions } from '../auth/platform-permissions.decorator';
import { PlatformAdminService, type Actor } from './platform-admin.service';
import { WorkflowExecutionService } from '../workflows/execution.service';

class CreatePlanGrantDto {
  @IsIn(['FREE', 'PRO', 'PREMIUM']) tier!: 'FREE' | 'PRO' | 'PREMIUM';
  @IsString() @MinLength(3) @MaxLength(500) reason!: string;
  @IsOptional() @IsString() @MaxLength(40) expiresAt?: string;
}

class UpdatePlatformRoleDto {
  @IsString() @IsIn(['USER', 'SUPERADMIN', 'PLATFORM_ADMIN', 'ANALYST', 'SUPPORT_AGENT'])
  role!: string;
}

class PageDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}

class ListUsersDto extends PageDto {
  @IsOptional() @IsString() @MaxLength(120) search?: string;
  @IsOptional() @IsString() @MaxLength(30) status?: string;
  @IsOptional() @IsString() @MaxLength(30) role?: string;
}

class ListWorkspacesDto extends PageDto {
  @IsOptional() @IsString() @MaxLength(120) search?: string;
}

class ListWorkflowsDto extends PageDto {
  @IsOptional() @IsString() @MaxLength(120) search?: string;
  @IsOptional() @IsString() @MaxLength(20) status?: string;
}

class ListExecutionsDto extends PageDto {
  @IsOptional() @IsString() @MaxLength(20) status?: string;
  @IsOptional() @IsString() @MaxLength(64) workspaceId?: string;
  @IsOptional() @IsString() @MaxLength(40) from?: string;
  @IsOptional() @IsString() @MaxLength(40) to?: string;
}

class AnalyticsQueryDto {
  @IsOptional() @IsString() @MaxLength(40) from?: string;
  @IsOptional() @IsString() @MaxLength(40) to?: string;
  @IsOptional() @IsString() @MaxLength(64) workspaceId?: string;
  @IsOptional() @IsIn(['day', 'week', 'month']) groupBy?: 'day' | 'week' | 'month';
}

class TimeseriesQueryDto extends AnalyticsQueryDto {
  @IsOptional() @IsIn(['executions', 'users', 'organizations', 'tokens']) metric?: string;
}

class ListContactInquiriesDto extends PageDto {
  @IsOptional() @IsIn(['NEW', 'OPEN', 'IN_PROGRESS', 'WAITING_FOR_USER', 'RESOLVED', 'CLOSED']) status?: string;
}

class UpdateContactInquiryDto {
  @IsOptional() @IsIn(['NEW', 'OPEN', 'IN_PROGRESS', 'WAITING_FOR_USER', 'RESOLVED', 'CLOSED']) status?: string;
  @IsOptional() @IsIn(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']) priority?: string;
}

class ListTicketsDto extends PageDto {
  @IsOptional() @IsString() @MaxLength(30) status?: string;
  @IsOptional() @IsString() @MaxLength(20) priority?: string;
  @IsOptional() @IsString() @MaxLength(64) assigneeId?: string;
  @IsOptional() @IsString() @MaxLength(160) search?: string;
}

class CreateTicketDto {
  @IsString() @MinLength(3) @MaxLength(200) subject!: string;
  @IsString() @MinLength(10) @MaxLength(10_000) description!: string;
  @IsOptional() @IsString() @MaxLength(40) category?: string;
  @IsOptional() @IsIn(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']) priority?: string;
  @IsOptional() @IsString() @MaxLength(64) customerId?: string;
  @IsOptional() @IsString() @MaxLength(64) assigneeId?: string;
}

class UpdateTicketDto {
  @IsOptional() @IsIn(['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_FOR_CUSTOMER', 'ESCALATED', 'RESOLVED', 'CLOSED']) status?: string;
  @IsOptional() @IsIn(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']) priority?: string;
  @IsOptional() @IsString() @MaxLength(40) category?: string;
  @IsOptional() @IsString() @MaxLength(64) assigneeId?: string;
}

class TicketMessageDto {
  @IsString() @MinLength(1) @MaxLength(10_000) body!: string;
  @IsOptional() @IsBoolean() isInternal?: boolean;
}

class AnnouncementDto {
  @IsString() @MinLength(3) @MaxLength(200) title!: string;
  @IsString() @MinLength(1) @MaxLength(10_000) body!: string;
  @IsOptional() @IsIn(['INFO', 'WARNING', 'CRITICAL']) severity?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}

class UpdateAnnouncementDto {
  @IsOptional() @IsString() @MinLength(3) @MaxLength(200) title?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(10_000) body?: string;
  @IsOptional() @IsIn(['INFO', 'WARNING', 'CRITICAL']) severity?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}

class AuditQueryDto extends PageDto {}

const actorOf = (req: AuthenticatedRequest): Actor => ({ sub: req.user.sub, platformRole: req.user.platformRole });

@Controller('platform/admin')
@UseGuards(AccessTokenGuard, PlatformRoleGuard, PlatformPermissionGuard)
@PlatformRoles('SUPERADMIN', 'PLATFORM_ADMIN', 'ANALYST', 'SUPPORT_AGENT')
export class PlatformAdminController {
  constructor(private readonly admin: PlatformAdminService, private readonly executionsService: WorkflowExecutionService) {}

  // ------------------------------------------------------------- SUPERADMIN

  @Get('overview')
  @PlatformPermissions('platform:overview')
  @PlatformRoles('SUPERADMIN')
  overview() { return this.admin.overview(); }

  @Get('system/health')
  @PlatformPermissions('system:health')
  @PlatformRoles('SUPERADMIN')
  systemHealth() { return this.admin.systemHealth(); }

  @Get('audit-logs')
  @PlatformPermissions('audit:read')
  @PlatformRoles('SUPERADMIN', 'PLATFORM_ADMIN')
  auditLogs(@Query() q: AuditQueryDto) { return this.admin.listAuditLogs(q); }

  // ------------------------------------------------------- USER MANAGEMENT

  @Get('users')
  @PlatformPermissions('users:read')
  @PlatformRoles('SUPERADMIN', 'PLATFORM_ADMIN', 'ANALYST', 'SUPPORT_AGENT')
  users(@Req() req: AuthenticatedRequest, @Query() q: ListUsersDto) { return this.admin.listUsers(actorOf(req), q); }

  @Patch('users/:id/platform-role')
  @PlatformPermissions('roles:manage')
  @PlatformRoles('SUPERADMIN')
  updateRole(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() body: UpdatePlatformRoleDto) {
    return this.admin.updateUserRole(actorOf(req), id, body.role);
  }

  @Get('users/:id/plan-grants')
  @PlatformPermissions('plans:manage')
  @PlatformRoles('SUPERADMIN')
  userPlanGrants(@Param('id') id: string) { return this.admin.listUserPlanGrants(id); }

  @Post('users/:id/plan-grants')
  @PlatformPermissions('plans:manage')
  @PlatformRoles('SUPERADMIN')
  createUserPlanGrant(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() body: CreatePlanGrantDto) {
    return this.admin.createUserPlanGrant(actorOf(req), id, body);
  }

  @Post('users/:id/plan-grants/:grantId/revoke')
  @PlatformPermissions('plans:manage')
  @PlatformRoles('SUPERADMIN')
  revokeUserPlanGrant(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Param('grantId') grantId: string) {
    return this.admin.revokeUserPlanGrant(actorOf(req), id, grantId);
  }

  @Patch('users/:id/suspension')
  @PlatformPermissions('users:suspend')
  @PlatformRoles('SUPERADMIN', 'PLATFORM_ADMIN')
  suspension(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() body: { suspend: boolean }) {
    if (typeof body?.suspend !== 'boolean') throw new BadRequestException('suspend must be a boolean.');
    return this.admin.setUserSuspension(actorOf(req), id, body.suspend);
  }

  // ------------------------------------------------------- ORGANIZATIONS

  @Get('organizations')
  @PlatformPermissions('organizations:read')
  @PlatformRoles('SUPERADMIN', 'PLATFORM_ADMIN', 'ANALYST', 'SUPPORT_AGENT')
  organizations(@Query() q: ListWorkspacesDto) { return this.admin.listWorkspaces(q); }

  @Get('workspaces')
  @PlatformPermissions('workspaces:read')
  @PlatformRoles('SUPERADMIN', 'PLATFORM_ADMIN', 'ANALYST')
  workspaces(@Query() q: ListWorkspacesDto) { return this.admin.listWorkspaces(q); }

  // --------------------------------------------------------- WORKFLOWS

  @Get('workflows')
  @PlatformPermissions('workflows:read')
  @PlatformRoles('SUPERADMIN', 'PLATFORM_ADMIN', 'ANALYST')
  workflows(@Query() q: ListWorkflowsDto) { return this.admin.listWorkflows(q); }

  @Get('executions/:id/trace')
  @PlatformPermissions('executions:read')
  @PlatformRoles('SUPERADMIN', 'PLATFORM_ADMIN', 'ANALYST')
  executionTrace(@Param('id') id: string) { return this.admin.getExecutionTrace(id); }

  @Get('executions/dead-letter')
  @PlatformPermissions('executions:dead-letter')
  @PlatformRoles('SUPERADMIN')
  deadLetterExecutions(@Query() q: PageDto) { return this.executionsService.listDeadLetterOutbox(q.pageSize); }

  @Post('executions/dead-letter/:id/replay')
  @PlatformPermissions('executions:dead-letter')
  @PlatformRoles('SUPERADMIN')
  replayDeadLetter(@Req() req: AuthenticatedRequest, @Param('id') id: string) { return this.executionsService.replayDeadLetter(id, req.user.sub); }

  @Get('executions')
  @PlatformPermissions('executions:read')
  @PlatformRoles('SUPERADMIN', 'PLATFORM_ADMIN', 'ANALYST')
  executions(@Query() q: ListExecutionsDto) { return this.admin.listExecutions(q); }

  // ------------------------------------------------------------ PLATFORM OPS

  @Get('operations/overview')
  @PlatformPermissions('platform:overview')
  @PlatformRoles('PLATFORM_ADMIN')
  operationsOverview() { return this.admin.operationsOverview(); }

  // -------------------------------------------------------------- ANALYST

  @Get('analytics/overview')
  @PlatformPermissions('analytics:read')
  @PlatformRoles('ANALYST', 'SUPERADMIN')
  analyticsOverview(@Query() q: AnalyticsQueryDto) { return this.admin.analyticsOverview(q); }

  @Get('analytics/timeseries')
  @PlatformPermissions('analytics:read')
  @PlatformRoles('ANALYST', 'SUPERADMIN')
  analyticsTimeseries(@Query() q: TimeseriesQueryDto) { return this.admin.analyticsTimeseries(q); }

  @Get('analytics/executions')
  @PlatformPermissions('analytics:read')
  @PlatformRoles('ANALYST', 'SUPERADMIN')
  analyticsExecutions(@Query() q: AnalyticsQueryDto) { return this.admin.analyticsExecutions(q); }

  // ------------------------------------------------------ CONTACT INQUIRIES\n\n  @Get('contact-inquiries')\n  @PlatformPermissions('tickets:read')\n  @PlatformRoles('SUPERADMIN', 'PLATFORM_ADMIN', 'SUPPORT_AGENT')\n  contactInquiries(@Query() q: ListContactInquiriesDto) { return this.admin.listContactInquiries(q); }\n\n  @Patch('contact-inquiries/:id')\n  @PlatformPermissions('tickets:manage')\n  @PlatformRoles('SUPERADMIN', 'SUPPORT_AGENT')\n  updateContactInquiry(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() body: UpdateContactInquiryDto) {\n    return this.admin.updateContactInquiry(actorOf(req), id, body);\n  }\n\n  // ---------------------------------------------------------------- TICKETS

  @Get('tickets/stats')
  @PlatformPermissions('tickets:read')
  @PlatformRoles('SUPERADMIN', 'PLATFORM_ADMIN', 'SUPPORT_AGENT')
  ticketStats(@Req() req: AuthenticatedRequest) { return this.admin.ticketStats(actorOf(req)); }

  @Get('tickets/agents')
  @PlatformPermissions('tickets:read')
  @PlatformRoles('SUPERADMIN', 'PLATFORM_ADMIN', 'SUPPORT_AGENT')
  ticketAgents() { return this.admin.listAgents(); }

  @Get('tickets')
  @PlatformPermissions('tickets:read')
  @PlatformRoles('SUPERADMIN', 'PLATFORM_ADMIN', 'SUPPORT_AGENT')
  tickets(@Req() req: AuthenticatedRequest, @Query() q: ListTicketsDto) { return this.admin.listTickets(actorOf(req), q); }

  @Post('tickets')
  @PlatformPermissions('tickets:manage')
  @PlatformRoles('SUPERADMIN', 'SUPPORT_AGENT')
  createTicket(@Req() req: AuthenticatedRequest, @Body() body: CreateTicketDto) { return this.admin.createTicket(actorOf(req), body); }

  @Get('tickets/:id')
  @PlatformPermissions('tickets:read')
  @PlatformRoles('SUPERADMIN', 'PLATFORM_ADMIN', 'SUPPORT_AGENT')
  ticket(@Param('id') id: string) { return this.admin.getTicket(id); }

  @Patch('tickets/:id')
  @PlatformPermissions('tickets:manage')
  @PlatformRoles('SUPERADMIN', 'SUPPORT_AGENT')
  updateTicket(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() body: UpdateTicketDto) {
    return this.admin.updateTicket(actorOf(req), id, body);
  }

  @Post('tickets/:id/messages')
  @PlatformPermissions('tickets:manage')
  @PlatformRoles('SUPERADMIN', 'SUPPORT_AGENT')
  ticketMessage(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() body: TicketMessageDto) {
    return this.admin.addTicketMessage(actorOf(req), id, body);
  }

  // ---------------------------------------------------------- ANNOUNCEMENTS

  @Get('announcements')
  @PlatformPermissions('platform:overview')
  @PlatformRoles('SUPERADMIN', 'PLATFORM_ADMIN')
  announcements(@Query() q: PageDto) { return this.admin.listAnnouncements(q); }

  @Post('announcements')
  @PlatformPermissions('announcements:manage')
  @PlatformRoles('SUPERADMIN', 'PLATFORM_ADMIN')
  createAnnouncement(@Req() req: AuthenticatedRequest, @Body() body: AnnouncementDto) {
    return this.admin.createAnnouncement(actorOf(req), body);
  }

  @Patch('announcements/:id')
  @PlatformPermissions('announcements:manage')
  @PlatformRoles('SUPERADMIN', 'PLATFORM_ADMIN')
  updateAnnouncement(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() body: UpdateAnnouncementDto) {
    return this.admin.updateAnnouncement(actorOf(req), id, body);
  }

  @Delete('announcements/:id')
  @PlatformPermissions('announcements:manage')
  @PlatformRoles('SUPERADMIN', 'PLATFORM_ADMIN')
  deleteAnnouncement(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.admin.deleteAnnouncement(actorOf(req), id);
  }
}


