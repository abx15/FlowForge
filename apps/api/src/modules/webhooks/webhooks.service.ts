import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { Prisma } from '@flowforge/database';
import { PrismaService } from '../database/prisma.module';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { WorkflowExecutionService } from '../workflows/execution.service';
import { decryptWebhookSecret, encryptWebhookSecret, hashWebhookToken, verifyWebhookSignature } from './webhook-crypto';

@Injectable()
export class WebhooksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaces: WorkspacesService,
    private readonly executions: WorkflowExecutionService,
  ) {}

  async list(userId: string, workspaceId: string, workflowId: string) {
    await this.workspaces.assertMember(userId, workspaceId);
    const workflow = await this.prisma.workflow.findFirst({ where: { id: workflowId, workspaceId }, select: { id: true } });
    if (!workflow) throw new NotFoundException('Workflow not found.');
    return this.prisma.webhookEndpoint.findMany({
      where: { workflowId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, name: true, enabled: true, lastReceivedAt: true, createdAt: true, _count: { select: { deliveries: true } } },
    });
  }

  async create(userId: string, workspaceId: string, workflowId: string, name: string) {
    await this.workspaces.assertCanEdit(userId, workspaceId);
    const workflow = await this.prisma.workflow.findFirst({ where: { id: workflowId, workspaceId }, select: { id: true, status: true } });
    if (!workflow) throw new NotFoundException('Workflow not found.');
    if (workflow.status !== 'ACTIVE') throw new BadRequestException('Publish the workflow before creating a webhook endpoint.');
    const token = randomBytes(32).toString('base64url');
    const signingSecret = randomBytes(32).toString('base64url');
    let signingSecretCiphertext: string;
    try { signingSecretCiphertext = encryptWebhookSecret(signingSecret); }
    catch { throw new ServiceUnavailableException('Webhook secret encryption is not configured. Set CREDENTIAL_ENCRYPTION_KEY.'); }
    const endpoint = await this.prisma.webhookEndpoint.create({
      data: {
        workflowId,
        name: name.trim(),
        pathTokenHash: hashWebhookToken(token),
        signingSecretCiphertext,
      },
      select: { id: true, name: true, enabled: true, createdAt: true },
    });
    const configuredBaseUrl = process.env.API_PUBLIC_URL;
    if (!configuredBaseUrl && process.env.NODE_ENV === 'production') {
      throw new ServiceUnavailableException('Set API_PUBLIC_URL before creating public webhook endpoints.');
    }
    const baseUrl = (configuredBaseUrl ?? 'http://localhost:4000').replace(/\/$/, '');
    return {
      ...endpoint,
      webhookUrl: `${baseUrl}/api/v1/webhooks/${token}`,
      signingSecret,
      signatureFormat: 'HMAC-SHA256(timestamp + "." + rawRequestBody), sent as sha256=<hex> in X-FlowForge-Signature',
    };
  }

  async disable(userId: string, workspaceId: string, workflowId: string, endpointId: string) {
    await this.workspaces.assertCanEdit(userId, workspaceId);
    const endpoint = await this.prisma.webhookEndpoint.findFirst({
      where: { id: endpointId, workflowId, workflow: { workspaceId } },
      select: { id: true },
    });
    if (!endpoint) throw new NotFoundException('Webhook endpoint not found.');
    return this.prisma.webhookEndpoint.update({ where: { id: endpointId }, data: { enabled: false }, select: { id: true, enabled: true } });
  }

  async listDeliveries(userId: string, workspaceId: string, workflowId: string, endpointId: string) {
    await this.workspaces.assertMember(userId, workspaceId);
    const endpoint = await this.prisma.webhookEndpoint.findFirst({
      where: { id: endpointId, workflowId, workflow: { workspaceId } },
      select: { id: true },
    });
    if (!endpoint) throw new NotFoundException('Webhook endpoint not found.');
    return this.prisma.webhookDelivery.findMany({
      where: { endpointId },
      orderBy: { receivedAt: 'desc' },
      take: 50,
      select: { id: true, idempotencyKey: true, status: true, executionId: true, error: true, receivedAt: true },
    });
  }

  async ingest(token: string, timestamp: string, signature: string, idempotencyKey: string, rawBody: Buffer) {
    if (!token || token.length < 32) throw new NotFoundException('Webhook endpoint not found.');
    if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 200 || /\s/.test(idempotencyKey)) {
      throw new BadRequestException('A valid Idempotency-Key header is required.');
    }
    const endpoint = await this.prisma.webhookEndpoint.findUnique({
      where: { pathTokenHash: hashWebhookToken(token) },
      select: { id: true, workflowId: true, enabled: true, signingSecretCiphertext: true },
    });
    if (!endpoint || !endpoint.enabled) throw new NotFoundException('Webhook endpoint not found.');
    const secret = decryptWebhookSecret(endpoint.signingSecretCiphertext);
    if (!verifyWebhookSignature(secret, timestamp, rawBody, signature)) {
      throw new UnauthorizedException('Webhook signature is invalid or expired.');
    }
    let payload: unknown;
    try { payload = JSON.parse(rawBody.toString('utf8')); }
    catch { throw new BadRequestException('Webhook body must be valid JSON.'); }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new BadRequestException('Webhook body must be a JSON object.');
    }

    let delivery;
    try {
      delivery = await this.prisma.webhookDelivery.create({
        data: {
          endpointId: endpoint.id,
          idempotencyKey,
          status: 'RECEIVED',
          payload: payload as Prisma.InputJsonValue,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const existing = await this.prisma.webhookDelivery.findUnique({
          where: { endpointId_idempotencyKey: { endpointId: endpoint.id, idempotencyKey } },
          select: { id: true, status: true, executionId: true, receivedAt: true },
        });
        return { duplicate: true, delivery: existing };
      }
      throw error;
    }

    await this.prisma.webhookEndpoint.update({
      where: { id: endpoint.id },
      data: { lastReceivedAt: new Date() },
    });
    try {
      const queued = await this.executions.enqueuePublishedWorkflow(endpoint.workflowId, {
        trigger: { type: 'webhook', endpointId: endpoint.id, deliveryId: delivery.id },
        payload,
      });
      const updated = await this.prisma.webhookDelivery.update({
        where: { id: delivery.id },
        data: { status: 'DISPATCHED', executionId: queued.executionId },
        select: { id: true, status: true, executionId: true, receivedAt: true },
      });
      return { duplicate: false, delivery: updated };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Webhook dispatch failed.';
      await this.prisma.webhookDelivery.update({
        where: { id: delivery.id },
        data: { status: 'FAILED', error: { message } },
      });
      throw error;
    }
  }
}
