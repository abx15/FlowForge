import { BadRequestException, Body, Controller, Get, Headers, IsOptional, IsString, MaxLength, MinLength, Param, Post, Req, UseGuards } from '@nestjs/common';
import { IsOptional as Optional, IsString as StringField, MaxLength as Max, MinLength as Min } from 'class-validator';
import { AccessTokenGuard, AuthenticatedRequest } from '../auth/access-token.guard';
import { TemplatesService } from './templates.service';

class CreateFromTemplateDto {
  @StringField() @Min(2) @Max(100) name!: string;
  @Optional() @StringField() @Max(128) credentialId?: string;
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
