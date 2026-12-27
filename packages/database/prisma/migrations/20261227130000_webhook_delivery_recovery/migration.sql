ALTER TYPE "WebhookDeliveryStatus" ADD VALUE IF NOT EXISTS 'PROCESSING';
ALTER TABLE "WebhookDelivery" ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "WebhookDelivery" ADD COLUMN "processingAt" TIMESTAMP(3);
ALTER TABLE "WebhookDelivery" ADD COLUMN "lastError" TEXT;
CREATE INDEX "WebhookDelivery_status_processingAt_idx" ON "WebhookDelivery"("status", "processingAt");
