CREATE TYPE "WebhookDeliveryStatus" AS ENUM ('RECEIVED', 'DISPATCHED', 'FAILED');

CREATE TABLE "WebhookEndpoint" (
  "id" TEXT NOT NULL,
  "workflowId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "pathTokenHash" TEXT NOT NULL,
  "signingSecretCiphertext" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "lastReceivedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WebhookEndpoint_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WebhookEndpoint_workflowId_fkey"
    FOREIGN KEY ("workflowId") REFERENCES "Workflow"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "WebhookDelivery" (
  "id" TEXT NOT NULL,
  "endpointId" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "status" "WebhookDeliveryStatus" NOT NULL DEFAULT 'RECEIVED',
  "payload" JSONB NOT NULL,
  "executionId" TEXT,
  "error" JSONB,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WebhookDelivery_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WebhookDelivery_endpointId_fkey"
    FOREIGN KEY ("endpointId") REFERENCES "WebhookEndpoint"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "WebhookEndpoint_pathTokenHash_key" ON "WebhookEndpoint"("pathTokenHash");
CREATE INDEX "WebhookEndpoint_workflowId_enabled_idx" ON "WebhookEndpoint"("workflowId", "enabled");
CREATE UNIQUE INDEX "WebhookDelivery_executionId_key" ON "WebhookDelivery"("executionId");
CREATE UNIQUE INDEX "WebhookDelivery_endpointId_idempotencyKey_key"
  ON "WebhookDelivery"("endpointId", "idempotencyKey");
CREATE INDEX "WebhookDelivery_status_receivedAt_idx"
  ON "WebhookDelivery"("status", "receivedAt");
