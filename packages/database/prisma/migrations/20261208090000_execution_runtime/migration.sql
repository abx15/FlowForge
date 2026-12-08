ALTER TABLE "Execution"
  ADD COLUMN "cancelRequestedAt" TIMESTAMP(3),
  ADD COLUMN "attemptCount" INTEGER NOT NULL DEFAULT 0;

CREATE TYPE "ExecutionStepStatus" AS ENUM ('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED', 'SKIPPED', 'CANCELLED');

CREATE TABLE "ExecutionStep" (
  "id" TEXT NOT NULL,
  "executionId" TEXT NOT NULL,
  "nodeId" TEXT NOT NULL,
  "nodeType" TEXT NOT NULL,
  "stepOrder" INTEGER NOT NULL,
  "attempt" INTEGER NOT NULL DEFAULT 1,
  "status" "ExecutionStepStatus" NOT NULL DEFAULT 'PENDING',
  "input" JSONB,
  "output" JSONB,
  "error" JSONB,
  "startedAt" TIMESTAMP(3),
  "finishedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ExecutionStep_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ExecutionStep_executionId_fkey"
    FOREIGN KEY ("executionId") REFERENCES "Execution"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "ExecutionStep_executionId_nodeId_attempt_key"
  ON "ExecutionStep"("executionId", "nodeId", "attempt");
CREATE INDEX "ExecutionStep_executionId_stepOrder_idx"
  ON "ExecutionStep"("executionId", "stepOrder");
CREATE INDEX "ExecutionStep_status_createdAt_idx"
  ON "ExecutionStep"("status", "createdAt");
