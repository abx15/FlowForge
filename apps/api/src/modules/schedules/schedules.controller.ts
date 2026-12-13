import {
  Body, Controller, Delete, Get, Headers, Patch, Post, Param, Req,
  UnauthorizedException, ServiceUnavailableException, UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { timingSafeEqual } from 'node:crypto';
import { AccessTokenGuard, AuthenticatedRequest } from '../auth/access-token.guard';
import { SchedulesService } from './schedules.service';

class CreateScheduleDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(80) name?: string;
  @IsString() @MinLength(9) @MaxLength(120) cronExpression!: string;
  @IsOptional() @IsString() @MaxLength(80) timezone?: string;
  @IsOptional() @IsBoolean() enabled?: boolean;
}
class UpdateScheduleDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(80) name?: string;
  @IsOptional() @IsString() @MinLength(9) @MaxLength(120) cronExpression?: string;
  @IsOptional() @IsString() @MaxLength(80) timezone?: string;
  @IsOptional() @IsBoolean() enabled?: boolean;
}

@Controller('workflows/:workflowId/schedules')
@UseGuards(AccessTokenGuard)
export class WorkflowSchedulesController {
  constructor(private readonly schedules: SchedulesService) {}

  @Get()
  list(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId: string | undefined, @Param('workflowId') workflowId: string) {
    if (!workspaceId) throw new UnauthorizedException('X-Workspace-Id header is required.');
    return this.schedules.list(req.user.sub, workspaceId, workflowId);
  }

  @Post()
  create(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId: string | undefined, @Param('workflowId') workflowId: string, @Body() body: CreateScheduleDto) {
    if (!workspaceId) throw new UnauthorizedException('X-Workspace-Id header is required.');
    return this.schedules.create(req.user.sub, workspaceId, workflowId, body);
  }

  @Patch(':scheduleId')
  update(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId: string | undefined, @Param('workflowId') workflowId: string, @Param('scheduleId') scheduleId: string, @Body() body: UpdateScheduleDto) {
    if (!workspaceId) throw new UnauthorizedException('X-Workspace-Id header is required.');
    return this.schedules.update(req.user.sub, workspaceId, workflowId, scheduleId, body);
  }

  @Delete(':scheduleId')
  remove(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId: string | undefined, @Param('workflowId') workflowId: string, @Param('scheduleId') scheduleId: string) {
    if (!workspaceId) throw new UnauthorizedException('X-Workspace-Id header is required.');
    return this.schedules.remove(req.user.sub, workspaceId, workflowId, scheduleId);
  }

  @Get(':scheduleId/runs')
  listRuns(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId: string | undefined, @Param('workflowId') workflowId: string, @Param('scheduleId') scheduleId: string) {
    if (!workspaceId) throw new UnauthorizedException('X-Workspace-Id header is required.');
    return this.schedules.listRuns(req.user.sub, workspaceId, workflowId, scheduleId);
  }
}

@Controller('schedules')
export class ScheduleDispatchController {
  constructor(private readonly schedules: SchedulesService) {}

  @Post('dispatch')
  @Throttle({ default: { limit: 2, ttl: 60_000 } })
  async dispatch(@Headers('authorization') authorization?: string) {
    const expected = process.env.SCHEDULER_SECRET;
    if (!expected) throw new ServiceUnavailableException('Scheduler dispatch is not configured.');
    const provided = authorization?.replace(/^Bearer\\s+/i, '') ?? '';
    const expectedBuffer = Buffer.from(expected);
    const providedBuffer = Buffer.from(provided);
    if (providedBuffer.length !== expectedBuffer.length || !timingSafeEqual(providedBuffer, expectedBuffer)) {
      throw new UnauthorizedException('Invalid scheduler credentials.');
    }
    return this.schedules.dispatchDue();
  }
}
