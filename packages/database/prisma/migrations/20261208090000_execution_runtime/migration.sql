ALTER TABLE "Execution"
  ADD COLUMN IF NOT EXISTS "cancelRequestedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "attemptCount" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS "ExecutionStep" (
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
  CONSTRAINT "ExecutionStep_pkey" PRIMARY KEY ("id")
);

DO $$ BEGIN
  CREATE TYPE "ExecutionStepStatus" AS ENUM ('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED', 'SKIPPED', 'CANCELLED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "ExecutionStep_executionId_nodeId_attempt_key"
  ON "ExecutionStep"("executionId", "nodeId", "attempt");
CREATE INDEX IF NOT EXISTS "ExecutionStep_executionId_stepOrder_idx"
  ON "ExecutionStep"("executionId", "stepOrder");
CREATE INDEX IF NOT EXISTS "ExecutionStep_status_createdAt_idx"
  ON "ExecutionStep"("status", "createdAt");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ExecutionStep_executionId_fkey') THEN
    ALTER TABLE "ExecutionStep" ADD CONSTRAINT "ExecutionStep_executionId_fkey"
      FOREIGN KEY ("executionId") REFERENCES "Execution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
