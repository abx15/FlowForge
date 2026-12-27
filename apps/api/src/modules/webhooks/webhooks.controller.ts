import {
  BadRequestException, Body, Controller, Delete, Get, Headers, HttpCode, Param,
  Post, RawBodyRequest, Req, UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsString, MaxLength, MinLength } from 'class-validator';
import type { Request } from 'express';
import { AccessTokenGuard, AuthenticatedRequest } from '../auth/access-token.guard';
import { WebhooksService } from './webhooks.service';

class CreateWebhookDto {
  @IsString() @MinLength(2) @MaxLength(80) name!: string;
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

  @Post(':endpointId/deliveries/:deliveryId/retry')
  retryDelivery(
    @Req() req: AuthenticatedRequest,
    @Headers('x-workspace-id') workspaceId: string | undefined,
    @Param('workflowId') workflowId: string,
    @Param('endpointId') endpointId: string,
    @Param('deliveryId') deliveryId: string,
  ) {
    if (!workspaceId) throw new BadRequestException('X-Workspace-Id header is required.');
    return this.webhooks.retryFailedDelivery(req.user.sub, workspaceId, workflowId, endpointId, deliveryId);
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
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @HttpCode(202)
  ingest(
    @Req() request: RawBodyRequest<Request>,
    @Param('token') token: string,
    @Headers('x-flowforge-timestamp') timestamp = '',
    @Headers('x-flowforge-signature') signature = '',
    @Headers('idempotency-key') idempotencyKey = '',
  ) {
    if (!request.rawBody) throw new BadRequestException('Raw request body is unavailable.');
    return this.webhooks.ingest(token, timestamp, signature, idempotencyKey, request.rawBody);
  }
}
