ALTER TABLE "Workspace" ADD COLUMN "aiMonthlyTokenLimit" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "AIUsageRecord" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "executionId" TEXT NOT NULL,
  "nodeId" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "inputTokens" INTEGER NOT NULL DEFAULT 0,
  "outputTokens" INTEGER NOT NULL DEFAULT 0,
  "totalTokens" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AIUsageRecord_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AIUsageRecord_workspaceId_fkey"
    FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "AIUsageRecord_executionId_nodeId_key"
  ON "AIUsageRecord"("executionId", "nodeId");
CREATE INDEX "AIUsageRecord_workspaceId_createdAt_idx"
  ON "AIUsageRecord"("workspaceId", "createdAt");
