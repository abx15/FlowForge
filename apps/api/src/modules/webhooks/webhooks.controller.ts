import {
  BadRequestException, Body, Controller, Delete, Get, Headers, HttpCode, IsString,
  MaxLength, MinLength, Param, Post, RawBodyRequest, Req, UseGuards,
} from '@nestjs/common';
import { IsString as IsClassString, MaxLength as IsClassMaxLength, MinLength as IsClassMinLength } from 'class-validator';
import { Request } from 'express';
import { AccessTokenGuard, AuthenticatedRequest } from '../auth/access-token.guard';
import { WebhooksService } from './webhooks.service';

class CreateWebhookDto {
  @IsClassString() @IsClassMinLength(2) @IsClassMaxLength(80) name!: string;
}

@Controller('workflows/:workflowId/webhooks')
@UseGuards(AccessTokenGuard)
export class WorkflowWebhooksController {
  constructor(private readonly webhooks: WebhooksService) {}

  @Get()
  list(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId: string | undefined, @Param('workflowId') workflowId: string) {
    if (!workspaceId) throw new BadRequestException('X-Workspace-Id header is required.');
    return this.webhooks.list(req.user.sub, workspaceId, workflowId);
  }

  @Post()
  create(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId: string | undefined, @Param('workflowId') workflowId: string, @Body() body: CreateWebhookDto) {
    if (!workspaceId) throw new BadRequestException('X-Workspace-Id header is required.');
    return this.webhooks.create(req.user.sub, workspaceId, workflowId, body.name);
  }

  @Delete(':endpointId')
  disable(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId: string | undefined, @Param('workflowId') workflowId: string, @Param('endpointId') endpointId: string) {
    if (!workspaceId) throw new BadRequestException('X-Workspace-Id header is required.');
    return this.webhooks.disable(req.user.sub, workspaceId, workflowId, endpointId);
  }

  @Get(':endpointId/deliveries')
  deliveries(@Req() req: AuthenticatedRequest, @Headers('x-workspace-id') workspaceId: string | undefined, @Param('workflowId') workflowId: string, @Param('endpointId') endpointId: string) {
    if (!workspaceId) throw new BadRequestException('X-Workspace-Id header is required.');
    return this.webhooks.listDeliveries(req.user.sub, workspaceId, workflowId, endpointId);
  }
}

@Controller('webhooks')
export class WebhookIngressController {
  constructor(private readonly webhooks: WebhooksService) {}

  @Post(':token')
  @HttpCode(202)
  ingest(
    @Param('token') token: string,
    @Headers('x-flowforge-timestamp') timestamp = '',
    @Headers('x-flowforge-signature') signature = '',
    @Headers('idempotency-key') idempotencyKey = '',
    @Req() request: RawBodyRequest<Request>,
  ) {
    if (!request.rawBody) throw new BadRequestException('Raw request body is unavailable.');
    return this.webhooks.ingest(token, timestamp, signature, idempotencyKey, request.rawBody);
  }
}
