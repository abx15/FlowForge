import { BadRequestException, Body, Controller, Get, Headers, Param, Post, Req, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { AccessTokenGuard, AuthenticatedRequest } from '../auth/access-token.guard';
import { TemplatesService } from './templates.service';

class CreateFromTemplateDto {
  @IsString() @MinLength(2) @MaxLength(100) name!: string;
  @IsOptional() @IsString() @MaxLength(128) credentialId?: string;
}

@Controller('workflow-templates')
@UseGuards(AccessTokenGuard)
export class TemplatesController {
  constructor(private readonly templates: TemplatesService) {}

  @Get()
  list(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId?: string) {
    if (!workspaceId) throw new BadRequestException('X-Workspace-Id header is required.');
    return this.templates.list(req.user.sub, workspaceId);
  }

  @Post(':id/create')
  create(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId: string | undefined, @Param('id') id: string, @Body() body: CreateFromTemplateDto) {
    if (!workspaceId) throw new BadRequestException('X-Workspace-Id header is required.');
    return this.templates.createWorkflow(req.user.sub, workspaceId, id, body);
  }
}
