import {
  BadRequestException, Body, Controller, Delete, Get, Headers, Param, Patch, Post, Req, UseGuards,
} from '@nestjs/common';
import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { AccessTokenGuard, AuthenticatedRequest } from '../auth/access-token.guard';
import { CredentialsService } from './credentials.service';

const providers = ['openai', 'gemini', 'anthropic', 'custom'] as const;
class CreateCredentialDto {
  @IsString() @MinLength(2) @MaxLength(80) name!: string;
  @IsString() @IsIn([...providers]) provider!: string;
  @IsString() @MinLength(8) @MaxLength(10000) secret!: string;
}
class UpdateCredentialDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(80) name?: string;
  @IsOptional() @IsString() @IsIn([...providers]) provider?: string;
  @IsOptional() @IsString() @MinLength(8) @MaxLength(10000) secret?: string;
}

@Controller('credentials')
@UseGuards(AccessTokenGuard)
export class CredentialsController {
  constructor(private readonly credentials: CredentialsService) { }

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
