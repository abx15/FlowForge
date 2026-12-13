CREATE TYPE "PlatformRole" AS ENUM ('USER', 'SUPERADMIN', 'PLATFORM_ADMIN', 'ANALYST', 'SUPPORT_AGENT');
ALTER TABLE "User" ADD COLUMN "platformRole" "PlatformRole" NOT NULL DEFAULT 'USER';
CREATE INDEX "User_platformRole_createdAt_idx" ON "User"("platformRole", "createdAt");
