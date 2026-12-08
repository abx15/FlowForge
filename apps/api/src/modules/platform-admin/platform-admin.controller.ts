import { Body, Controller, Get, IsIn, IsString, Max, MaxLength, Min, Param, ParseIntPipe, Patch, Query, UseGuards } from '@nestjs/common';
import { IsIn as IsClassIn, IsString as IsClassString } from 'class-validator';
import { AccessTokenGuard } from '../auth/access-token.guard';
import { PlatformRoleGuard } from '../auth/platform-role.guard';
import { PlatformRoles } from '../auth/platform-roles.decorator';
import { PlatformAdminService } from './platform-admin.service';

class UpdatePlatformRoleDto {
  @IsClassString() @IsClassIn(['USER', 'SUPERADMIN', 'PLATFORM_ADMIN', 'ANALYST', 'SUPPORT_AGENT'])
  role!: string;
}

@Controller('platform/admin')
@UseGuards(AccessTokenGuard, PlatformRoleGuard)
@PlatformRoles('SUPERADMIN', 'PLATFORM_ADMIN', 'ANALYST', 'SUPPORT_AGENT')
export class PlatformAdminController {
  constructor(private readonly admin: PlatformAdminService) {}

  @Get('overview')
  overview() { return this.admin.overview(); }

  @Get('workspaces')
  workspaces(@Query('take', new ParseIntPipe({ optional: true })) take?: number) {
    return this.admin.listWorkspaces(take);
  }

  @Get('users')
  users(@Query('take', new ParseIntPipe({ optional: true })) take?: number) {
    return this.admin.listUsers(take);
  }

  @Get('executions')
  executions(@Query('take', new ParseIntPipe({ optional: true })) take?: number) {
    return this.admin.listExecutions(take);
  }

  @Patch('users/:id/platform-role')
  @PlatformRoles('SUPERADMIN')
  updateRole(@Param('id') id: string, @Body() body: UpdatePlatformRoleDto) {
    return this.admin.updateUserRole(id, body.role);
  }
}
