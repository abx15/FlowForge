CREATE TYPE "WorkflowScheduleRunStatus" AS ENUM ('QUEUED', 'DISPATCHED', 'FAILED', 'SKIPPED');

CREATE TABLE "WorkflowSchedule" (
  "id" TEXT NOT NULL,
  "workflowId" TEXT NOT NULL,
  "name" TEXT,
  "cronExpression" TEXT NOT NULL,
  "timezone" TEXT NOT NULL DEFAULT 'UTC',
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "nextRunAt" TIMESTAMP(3) NOT NULL,
  "lastRunAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WorkflowSchedule_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WorkflowSchedule_workflowId_fkey"
    FOREIGN KEY ("workflowId") REFERENCES "Workflow"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "WorkflowScheduleRun" (
  "id" TEXT NOT NULL,
  "scheduleId" TEXT NOT NULL,
  "scheduledFor" TIMESTAMP(3) NOT NULL,
  "status" "WorkflowScheduleRunStatus" NOT NULL DEFAULT 'QUEUED',
  "executionId" TEXT,
  "error" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WorkflowScheduleRun_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WorkflowScheduleRun_scheduleId_fkey"
    FOREIGN KEY ("scheduleId") REFERENCES "WorkflowSchedule"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "WorkflowScheduleRun_executionId_key" ON "WorkflowScheduleRun"("executionId");
CREATE UNIQUE INDEX "WorkflowScheduleRun_scheduleId_scheduledFor_key"
  ON "WorkflowScheduleRun"("scheduleId", "scheduledFor");
CREATE INDEX "WorkflowSchedule_enabled_nextRunAt_idx"
  ON "WorkflowSchedule"("enabled", "nextRunAt");
CREATE INDEX "WorkflowSchedule_workflowId_enabled_idx"
  ON "WorkflowSchedule"("workflowId", "enabled");
CREATE INDEX "WorkflowScheduleRun_status_createdAt_idx"
  ON "WorkflowScheduleRun"("status", "createdAt");
