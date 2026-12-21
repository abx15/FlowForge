import { BadRequestException, Body, Controller, Delete, Get, Headers, Param, ParseIntPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { IsInt, IsObject, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { AccessTokenGuard, AuthenticatedRequest } from '../auth/access-token.guard';
import { WorkflowsService } from './workflows.service';
import { WorkflowExecutionService } from './execution.service';
import { RunWorkflowDto } from './execution.dto';
class CreateWorkflowDto { @IsString() @MinLength(2) @MaxLength(100) name!: string; @IsOptional() @IsString() @MaxLength(500) description?: string; }
class UpdateWorkflowDto { @IsOptional() @IsString() @MinLength(2) @MaxLength(100) name?: string; @IsOptional() @IsString() @MaxLength(500) description?: string | null; @IsOptional() @IsObject() graph?: Record<string, unknown>; @IsOptional() @IsInt() @Min(1) @Max(2147483647) expectedVersion?: number; }
@Controller('workflows')
@UseGuards(AccessTokenGuard)
export class WorkflowsController {
  constructor(private readonly workflows: WorkflowsService, private readonly executions: WorkflowExecutionService) {}
  private workspaceId(value?: string) { if (!value) throw new BadRequestException('X-Workspace-Id header is required.'); return value; }
  @Get() list(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId?: string) { return this.workflows.list(req.user.sub, this.workspaceId(workspaceId)); }
  @Post() create(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId: string | undefined, @Body() body: CreateWorkflowDto) { return this.workflows.create(req.user.sub, this.workspaceId(workspaceId), body); }
  @Get(':id') get(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId: string | undefined, @Param('id') id: string) { return this.workflows.getCached(req.user.sub, this.workspaceId(workspaceId), id); }
  @Get(':id/versions') versions(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId: string | undefined, @Param('id') id: string) { return this.workflows.getVersions(req.user.sub, this.workspaceId(workspaceId), id); }
  @Post(':id/versions/:version/restore') restoreVersion(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId: string | undefined, @Param('id') id: string, @Param('version', ParseIntPipe) version: number) { return this.workflows.restoreVersion(req.user.sub, this.workspaceId(workspaceId), id, version); }
  @Post(':id/run') run(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId: string | undefined, @Param('id') id: string, @Body() body: RunWorkflowDto) { return this.executions.enqueue(req.user.sub, this.workspaceId(workspaceId), id, body.input ?? {}); }
  @Patch(':id') update(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId: string | undefined, @Param('id') id: string, @Body() body: UpdateWorkflowDto) { return this.workflows.update(req.user.sub, this.workspaceId(workspaceId), id, body); }
  @Post(':id/publish') publish(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId: string | undefined, @Param('id') id: string) { return this.workflows.publish(req.user.sub, this.workspaceId(workspaceId), id); }
  @Post(':id/pause') pause(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId: string | undefined, @Param('id') id: string) { return this.workflows.pause(req.user.sub, this.workspaceId(workspaceId), id); }
  @Post(':id/duplicate') duplicate(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId: string | undefined, @Param('id') id: string) { return this.workflows.duplicate(req.user.sub, this.workspaceId(workspaceId), id); }
  @Delete(':id') remove(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId: string | undefined, @Param('id') id: string) { return this.workflows.remove(req.user.sub, this.workspaceId(workspaceId), id); }
  @Post(':id/archive') archive(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId: string | undefined, @Param('id') id: string) { return this.workflows.archive(req.user.sub, this.workspaceId(workspaceId), id); }
}
