CREATE TABLE "WorkspaceCredential" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "secretCiphertext" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WorkspaceCredential_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WorkspaceCredential_workspaceId_fkey"
    FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "WorkspaceCredential_workspaceId_name_key"
  ON "WorkspaceCredential"("workspaceId", "name");
CREATE INDEX "WorkspaceCredential_workspaceId_provider_idx"
  ON "WorkspaceCredential"("workspaceId", "provider");
