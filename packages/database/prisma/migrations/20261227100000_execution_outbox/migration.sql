CREATE TYPE "ExecutionOutboxStatus" AS ENUM ('PENDING', 'PUBLISHED', 'DEAD');

CREATE TABLE "ExecutionOutbox" (
  "id" TEXT NOT NULL,
  "executionId" TEXT NOT NULL,
  "status" "ExecutionOutboxStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "publishedAt" TIMESTAMP(3),
  CONSTRAINT "ExecutionOutbox_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ExecutionOutbox_executionId_fkey"
    FOREIGN KEY ("executionId") REFERENCES "Execution"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "ExecutionOutbox_executionId_key" ON "ExecutionOutbox"("executionId");
CREATE INDEX "ExecutionOutbox_status_availableAt_createdAt_idx"
  ON "ExecutionOutbox"("status", "availableAt", "createdAt");
