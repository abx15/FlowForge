import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@flowforge/database';
import { PrismaService } from '../database/prisma.module';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { encryptCredentialSecret } from './credential-crypto';
import { auditEvent } from '../../common/audit';

type CredentialInput = { name?: string; provider?: string; secret?: string };

@Injectable()
export class CredentialsService {
  constructor(private readonly prisma: PrismaService, private readonly workspaces: WorkspacesService) { }

  async list(userId: string, workspaceId: string) {
    await this.workspaces.assertMember(userId, workspaceId);
    return this.prisma.workspaceCredential.findMany({
      where: { workspaceId },
      orderBy: { updatedAt: 'desc' },
      select: { id: true, name: true, provider: true, createdAt: true, updatedAt: true },
    });
  }

  async create(userId: string, workspaceId: string, input: { name: string; provider: string; secret: string }) {
    await this.workspaces.assertCanManageCredentials(userId, workspaceId);
    const name = input.name.trim();
    if (name.length < 2) throw new BadRequestException('Credential name must contain at least two characters.');
    let secretCiphertext: string;
    try { secretCiphertext = encryptCredentialSecret(input.secret); }
    catch { throw new ServiceUnavailableException('Credential encryption is not configured. Set CREDENTIAL_ENCRYPTION_KEY.'); }
    try {
      const created = await this.prisma.workspaceCredential.create({
        data: { workspaceId, name, provider: input.provider, secretCiphertext },
        select: { id: true, name: true, provider: true, createdAt: true, updatedAt: true },
      });
      void auditEvent(this.prisma, userId, 'CREDENTIAL_CREATED', 'WorkspaceCredential', created.id, { workspaceId, name: created.name, provider: created.provider });
      return created;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('A credential with this name already exists in the workspace.');
      }
      throw error;
    }
  }

  async update(userId: string, workspaceId: string, credentialId: string, input: CredentialInput) {
    await this.workspaces.assertCanManageCredentials(userId, workspaceId);
    const current = await this.prisma.workspaceCredential.findFirst({ where: { id: credentialId, workspaceId }, select: { id: true } });
    if (!current) throw new NotFoundException('Credential not found.');
    if (input.name !== undefined && input.name.trim().length < 2) throw new BadRequestException('Credential name must contain at least two characters.');
    let secretCiphertext: string | undefined;
    if (input.secret !== undefined) {
      try { secretCiphertext = encryptCredentialSecret(input.secret); }
      catch { throw new ServiceUnavailableException('Credential encryption is not configured. Set CREDENTIAL_ENCRYPTION_KEY.'); }
    }
    try {
      const updated = await this.prisma.workspaceCredential.update({
        where: { id: credentialId },
        data: { name: input.name?.trim(), provider: input.provider, secretCiphertext },
        select: { id: true, name: true, provider: true, createdAt: true, updatedAt: true },
      });
      void auditEvent(this.prisma, userId, 'CREDENTIAL_UPDATED', 'WorkspaceCredential', credentialId, { workspaceId, name: updated.name, provider: updated.provider, secretRotated: input.secret !== undefined });
      return updated;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('A credential with this name already exists in the workspace.');
      }
      throw error;
    }
  }

  async remove(userId: string, workspaceId: string, credentialId: string) {
    await this.workspaces.assertCanManageCredentials(userId, workspaceId);
    const credential = await this.prisma.workspaceCredential.findFirst({ where: { id: credentialId, workspaceId }, select: { id: true, name: true } });
    if (!credential) throw new NotFoundException('Credential not found.');
    await this.prisma.workspaceCredential.delete({ where: { id: credentialId } });
    void auditEvent(this.prisma, userId, 'CREDENTIAL_DELETED', 'WorkspaceCredential', credentialId, { workspaceId, name: credential.name });
    return { success: true };
  }
}
