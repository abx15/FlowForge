-- CreateTable
CREATE TABLE "EmailChangeRequest" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "newEmail" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailChangeRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EmailChangeRequest_tokenHash_key" ON "EmailChangeRequest"("tokenHash");

-- CreateIndex
CREATE INDEX "EmailChangeRequest_userId_consumedAt_idx" ON "EmailChangeRequest"("userId", "consumedAt");

-- CreateIndex
CREATE INDEX "EmailChangeRequest_expiresAt_idx" ON "EmailChangeRequest"("expiresAt");

-- AddForeignKey
ALTER TABLE "EmailChangeRequest" ADD CONSTRAINT "EmailChangeRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'WORKSPACE_MEMBER_JOINED';

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'EMAIL_CHANGED';

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'ACCOUNT_DELETED';

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'CREDENTIAL_CREATED';

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'CREDENTIAL_UPDATED';

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'CREDENTIAL_DELETED';
