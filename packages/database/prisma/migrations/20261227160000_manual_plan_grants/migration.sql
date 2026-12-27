CREATE TYPE "PlanTier" AS ENUM ('FREE', 'PRO', 'PREMIUM');

ALTER TYPE "AuditAction" ADD VALUE 'PLAN_GRANT_CREATED';
ALTER TYPE "AuditAction" ADD VALUE 'PLAN_GRANT_REVOKED';

CREATE TABLE "PlanGrant" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "grantedById" TEXT NOT NULL,
  "tier" "PlanTier" NOT NULL,
  "reason" TEXT NOT NULL,
  "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "limits" JSONB,
  "features" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PlanGrant_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PlanGrant_userId_startsAt_expiresAt_revokedAt_idx"
  ON "PlanGrant"("userId", "startsAt", "expiresAt", "revokedAt");
CREATE INDEX "PlanGrant_grantedById_createdAt_idx"
  ON "PlanGrant"("grantedById", "createdAt");

ALTER TABLE "PlanGrant"
  ADD CONSTRAINT "PlanGrant_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlanGrant"
  ADD CONSTRAINT "PlanGrant_grantedById_fkey"
  FOREIGN KEY ("grantedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
