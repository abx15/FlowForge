import {
  BadRequestException, Body, Controller, Delete, Get, Headers, IsIn, IsOptional, IsString,
  MaxLength, MinLength, Param, Patch, Post, Req, UseGuards,
} from '@nestjs/common';
import { IsIn as IsClassIn, IsOptional as IsClassOptional, IsString as IsClassString, MaxLength as IsClassMax, MinLength as IsClassMin } from 'class-validator';
import { AccessTokenGuard, AuthenticatedRequest } from '../auth/access-token.guard';
import { CredentialsService } from './credentials.service';

const providers = ['openai', 'gemini', 'anthropic', 'custom'] as const;
class CreateCredentialDto {
  @IsClassString() @IsClassMin(2) @IsClassMax(80) name!: string;
  @IsClassString() @IsClassIn([...providers]) provider!: string;
  @IsClassString() @IsClassMin(8) @IsClassMax(10000) secret!: string;
}
class UpdateCredentialDto {
  @IsClassOptional() @IsClassString() @IsClassMin(2) @IsClassMax(80) name?: string;
  @IsClassOptional() @IsClassString() @IsClassIn([...providers]) provider?: string;
  @IsClassOptional() @IsClassString() @IsClassMin(8) @IsClassMax(10000) secret?: string;
}

@Controller('credentials')
@UseGuards(AccessTokenGuard)
export class CredentialsController {
  constructor(private readonly credentials: CredentialsService) {}

  private workspaceId(value?: string) {
    if (!value) throw new BadRequestException('X-Workspace-Id header is required.');
    return value;
  }

  @Get()
  list(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId?: string) {
    return this.credentials.list(req.user.sub, this.workspaceId(workspaceId));
  }

  @Post()
  create(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId: string | undefined, @Body() body: CreateCredentialDto) {
    return this.credentials.create(req.user.sub, this.workspaceId(workspaceId), body);
  }

  @Patch(':id')
  update(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId: string | undefined, @Param('id') id: string, @Body() body: UpdateCredentialDto) {
    return this.credentials.update(req.user.sub, this.workspaceId(workspaceId), id, body);
  }

  @Delete(':id')
  remove(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId: string | undefined, @Param('id') id: string) {
    return this.credentials.remove(req.user.sub, this.workspaceId(workspaceId), id);
  }
}
