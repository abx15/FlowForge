import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { Prisma } from '@flowforge/database';
import { PrismaService } from '../database/prisma.module';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { WorkflowExecutionService } from '../workflows/execution.service';
import { decryptWebhookSecret, encryptWebhookSecret, hashWebhookToken, verifyWebhookSignature } from './webhook-crypto';

const DELIVERY_MAX_ATTEMPTS = 10;
const DELIVERY_BATCH_SIZE = 25;
const DELIVERY_PROCESSING_LEASE_MS = 2 * 60_000;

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
    const configuredBaseUrl = process.env.API_PUBLIC_URL;
    if (!configuredBaseUrl && process.env.NODE_ENV === 'production') {
      throw new ServiceUnavailableException('Set API_PUBLIC_URL before creating public webhook endpoints.');
    }
    const baseUrl = (configuredBaseUrl ?? 'http://localhost:4000').replace(/\/$/, '');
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
      select: { id: true, idempotencyKey: true, status: true, executionId: true, error: true, attempts: true, lastError: true, receivedAt: true },
    });
  }

  /**
   * Claims a RECEIVED delivery and links its execution in the same PostgreSQL
   * transaction that creates the execution outbox event. A stale PROCESSING
   * row can therefore be resumed without creating a duplicate workflow run.
   */
  async dispatchDelivery(deliveryId: string) {
    const claimed = await this.prisma.webhookDelivery.updateMany({
      where: { id: deliveryId, status: 'RECEIVED' },
      data: {
        status: 'PROCESSING',
        processingAt: new Date(),
        attempts: { increment: 1 },
        lastError: null,
      },
    });
    if (claimed.count !== 1) {
      return this.prisma.webhookDelivery.findUnique({
        where: { id: deliveryId },
        select: { id: true, status: true, executionId: true, receivedAt: true },
      });
    }

    const delivery = await this.prisma.webhookDelivery.findUnique({
      where: { id: deliveryId },
      select: {
        id: true, status: true, executionId: true, attempts: true, payload: true,
        endpoint: { select: { id: true, workflowId: true } },
      },
    });
    if (!delivery || delivery.status !== 'PROCESSING') {
      throw new NotFoundException('Webhook delivery could not be claimed.');
    }

    try {
      let executionId = delivery.executionId;
      if (executionId) {
        await this.executions.dispatchExistingExecution(executionId);
      } else {
        const queued = await this.executions.enqueuePublishedWorkflow(
          delivery.endpoint.workflowId,
          {
            trigger: { type: 'webhook', endpointId: delivery.endpoint.id, deliveryId: delivery.id },
            payload: delivery.payload as Record<string, unknown>,
          },
          delivery.id,
        );
        executionId = queued.executionId;
      }
      return this.prisma.webhookDelivery.update({
        where: { id: delivery.id },
        data: { status: 'DISPATCHED', executionId, processingAt: null, lastError: null, error: Prisma.DbNull },
        select: { id: true, status: true, executionId: true, receivedAt: true },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Webhook dispatch failed.';
      const terminal = delivery.attempts >= DELIVERY_MAX_ATTEMPTS;
      await this.prisma.webhookDelivery.updateMany({
        where: { id: delivery.id, status: 'PROCESSING' },
        data: {
          status: terminal ? 'FAILED' : 'RECEIVED',
          processingAt: null,
          lastError: message.slice(0, 1_000),
          error: { message: message.slice(0, 1_000), attempts: delivery.attempts },
        },
      });
      throw error;
    }
  }

  async retryFailedDelivery(userId: string, workspaceId: string, workflowId: string, endpointId: string, deliveryId: string) {
    await this.workspaces.assertCanEdit(userId, workspaceId);
    const endpoint = await this.prisma.webhookEndpoint.findFirst({
      where: { id: endpointId, workflowId, workflow: { workspaceId } },
      select: { id: true },
    });
    if (!endpoint) throw new NotFoundException('Webhook endpoint not found.');
    const delivery = await this.prisma.webhookDelivery.findFirst({
      where: { id: deliveryId, endpointId },
      select: { id: true, status: true },
    });
    if (!delivery) throw new NotFoundException('Webhook delivery not found.');
    if (delivery.status !== 'FAILED') {
      throw new BadRequestException('Only FAILED webhook deliveries can be manually retried.');
    }
    const reset = await this.prisma.webhookDelivery.updateMany({
      where: { id: deliveryId, endpointId, status: 'FAILED' },
      data: {
        status: 'RECEIVED',
        attempts: 0,
        processingAt: null,
        lastError: null,
        error: Prisma.DbNull,
      },
    });
    if (reset.count !== 1) throw new BadRequestException('Webhook delivery state changed; refresh and try again.');
    return this.dispatchDelivery(deliveryId);
  }

  /** Scheduler recovery for accepted webhook deliveries interrupted by an API crash. */
  async dispatchPendingDeliveries(limit = DELIVERY_BATCH_SIZE) {
    const now = new Date();
    const staleBefore = new Date(now.getTime() - DELIVERY_PROCESSING_LEASE_MS);
    const recovered = await this.prisma.webhookDelivery.updateMany({
      where: { status: 'PROCESSING', processingAt: { lt: staleBefore } },
      data: {
        status: 'RECEIVED',
        processingAt: null,
        lastError: 'Recovered stale PROCESSING delivery for retry.',
      },
    });
    const deliveries = await this.prisma.webhookDelivery.findMany({
      where: { status: 'RECEIVED' },
      orderBy: { receivedAt: 'asc' },
      take: Math.min(Math.max(Math.floor(limit || DELIVERY_BATCH_SIZE), 1), 100),
      select: { id: true },
    });
    let dispatched = 0;
    let deferred = 0;
    for (const delivery of deliveries) {
      try {
        const result = await this.dispatchDelivery(delivery.id);
        if (result?.status === 'DISPATCHED') dispatched += 1;
        else deferred += 1;
      } catch {
        deferred += 1;
      }
    }
    return { scanned: deliveries.length, dispatched, deferred, recovered: recovered.count };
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
        if (existing?.status === 'RECEIVED') {
          await this.dispatchDelivery(existing.id).catch(() => undefined);
        }
        const current = existing
          ? await this.prisma.webhookDelivery.findUnique({
              where: { id: existing.id },
              select: { id: true, status: true, executionId: true, receivedAt: true },
            })
          : null;
        return { duplicate: true, delivery: current };
      }
      throw error;
    }

    await this.prisma.webhookEndpoint.update({
      where: { id: endpoint.id },
      data: { lastReceivedAt: new Date() },
    });
    const updated = await this.dispatchDelivery(delivery.id);
    return { duplicate: false, delivery: updated };
  }
}
