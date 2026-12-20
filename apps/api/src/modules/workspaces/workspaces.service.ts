import {
  BadRequestException, ForbiddenException, Injectable, NotFoundException,
} from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { PrismaService } from '../database/prisma.module';

const hashToken = (value: string) => createHash('sha256').update(value).digest('hex');
const createToken = () => randomBytes(32).toString('base64url');
type WorkspaceRole = 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER';

@Injectable()
export class WorkspacesService {
  constructor(private readonly prisma: PrismaService) {}

  listForUser(userId: string) {
    return this.prisma.membership.findMany({
      where: { userId }, include: { workspace: true }, orderBy: { createdAt: 'asc' },
    }).then((rows) => rows.map(({ workspace, role }) => ({ ...workspace, role })));
  }

  async create(userId: string, name: string) {
    const slugBase = name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 35) || 'workspace';
    return this.prisma.$transaction(async (tx) => {
      const workspace = await tx.workspace.create({
        data: { name: name.trim(), slug: `${slugBase}-${randomUUID().slice(0, 8)}`, ownerId: userId },
      });
      await tx.membership.create({ data: { userId, workspaceId: workspace.id, role: 'OWNER' } });
      return { ...workspace, role: 'OWNER' };
    });
  }

  async assertMember(userId: string, workspaceId: string) {
    const membership = await this.prisma.membership.findUnique({ where: { userId_workspaceId: { userId, workspaceId } } });
    if (!membership) throw new NotFoundException('Workspace not found.');
    return membership;
  }

  async assertCanEdit(userId: string, workspaceId: string) {
    const membership = await this.assertMember(userId, workspaceId);
    if (membership.role === 'VIEWER') throw new ForbiddenException('You do not have permission to modify this workspace.');
    return membership;
  }

  async assertCanManageMembers(userId: string, workspaceId: string) {
    const membership = await this.assertMember(userId, workspaceId);
    if (membership.role !== 'OWNER' && membership.role !== 'ADMIN') {
      throw new ForbiddenException('Only workspace owners and admins can manage members.');
    }
    return membership;
  }

  async assertCanManageCredentials(userId: string, workspaceId: string) {
    const membership = await this.assertMember(userId, workspaceId);
    if (membership.role !== 'OWNER' && membership.role !== 'ADMIN') {
      throw new ForbiddenException('Only workspace owners and admins can manage credentials.');
    }
    return membership;
  }

  async getAiUsage(userId: string, workspaceId: string) {
    await this.assertMember(userId, workspaceId);
    const monthStart = new Date();
    monthStart.setUTCDate(1); monthStart.setUTCHours(0, 0, 0, 0);
    const [workspace, usage] = await Promise.all([
      this.prisma.workspace.findUnique({ where: { id: workspaceId }, select: { aiMonthlyTokenLimit: true } }),
      this.prisma.aIUsageRecord.aggregate({
        where: { workspaceId, createdAt: { gte: monthStart } },
        _sum: { totalTokens: true, inputTokens: true, outputTokens: true },
      }),
    ]);
    const usedTokens = usage._sum.totalTokens ?? 0;
    const limit = workspace?.aiMonthlyTokenLimit ?? 0;
    return {
      monthStart,
      usedTokens,
      inputTokens: usage._sum.inputTokens ?? 0,
      outputTokens: usage._sum.outputTokens ?? 0,
      monthlyTokenLimit: limit,
      remainingTokens: limit > 0 ? Math.max(0, limit - usedTokens) : null,
      unlimited: limit === 0,
    };
  }

  async setAiMonthlyTokenLimit(userId: string, workspaceId: string, limit: number) {
    await this.assertCanManageMembers(userId, workspaceId);
    if (!Number.isInteger(limit) || limit < 0 || limit > 10_000_000) {
      throw new BadRequestException('Monthly AI token limit must be between 0 and 10,000,000. Use 0 for unlimited.');
    }
    return this.prisma.workspace.update({
      where: { id: workspaceId },
      data: { aiMonthlyTokenLimit: limit },
      select: { id: true, aiMonthlyTokenLimit: true },
    });
  }

  async invite(userId: string, workspaceId: string, emailInput: string, role: Exclude<WorkspaceRole, 'OWNER'>) {
    const actor = await this.assertCanManageMembers(userId, workspaceId);
    if (role === 'ADMIN' && actor.role !== 'OWNER') throw new ForbiddenException('Only the workspace owner can invite admins.');
    const email = emailInput.trim().toLowerCase();
    const [workspace, existingUser] = await Promise.all([
      this.prisma.workspace.findUnique({ where: { id: workspaceId }, select: { name: true } }),
      this.prisma.user.findUnique({ where: { email }, select: { id: true } }),
    ]);
    if (!workspace) throw new NotFoundException('Workspace not found.');
    if (existingUser && await this.prisma.membership.findUnique({ where: { userId_workspaceId: { userId: existingUser.id, workspaceId } } })) {
      throw new BadRequestException('This user is already a workspace member.');
    }
    // A newer invitation replaces any older pending one for the same email, so stale links stop working.
    await this.prisma.workspaceInvitation.deleteMany({ where: { workspaceId, email, acceptedAt: null } });
    const token = createToken();
    const invitation = await this.prisma.workspaceInvitation.create({
      data: {
        workspaceId, email, role, tokenHash: hashToken(token), invitedById: userId,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });
    const inviteUrl = `${process.env.WEB_APP_URL ?? 'http://localhost:3000'}/accept-invitation?token=${encodeURIComponent(token)}`;
    await this.sendInvitationEmail(email, workspace.name, inviteUrl);
    return {
      id: invitation.id, email: invitation.email, role: invitation.role,
      expiresAt: invitation.expiresAt,
      ...(process.env.NODE_ENV !== 'production' ? { developmentInvitationToken: token } : {}),
    };
  }

  async acceptInvitation(userId: string, token: string) {
    const invitation = await this.prisma.workspaceInvitation.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!invitation || invitation.acceptedAt || invitation.expiresAt <= new Date()) {
      throw new BadRequestException('Invitation is invalid, expired, or already accepted.');
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    if (!user || user.email.toLowerCase() !== invitation.email.toLowerCase()) {
      throw new ForbiddenException('Sign in with the email address that received this invitation.');
    }
    await this.prisma.$transaction([
      this.prisma.membership.upsert({
        where: { userId_workspaceId: { userId, workspaceId: invitation.workspaceId } },
        create: { userId, workspaceId: invitation.workspaceId, role: invitation.role },
        update: { role: invitation.role },
      }),
      this.prisma.workspaceInvitation.update({ where: { id: invitation.id }, data: { acceptedAt: new Date() } }),
    ]);
    return { success: true, workspaceId: invitation.workspaceId, role: invitation.role };
  }

  async listMembers(userId: string, workspaceId: string) {
    await this.assertMember(userId, workspaceId);
    return this.prisma.membership.findMany({
      where: { workspaceId },
      select: { id: true, role: true, createdAt: true, user: { select: { id: true, name: true, email: true, emailVerifiedAt: true } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  async updateMemberRole(actorId: string, workspaceId: string, membershipId: string, role: Exclude<WorkspaceRole, 'OWNER'>) {
    const actor = await this.assertCanManageMembers(actorId, workspaceId);
    const target = await this.prisma.membership.findFirst({ where: { id: membershipId, workspaceId } });
    if (!target) throw new NotFoundException('Workspace member not found.');
    if (target.role === 'OWNER') throw new ForbiddenException('Workspace ownership cannot be changed through member role updates.');
    if (target.role === 'ADMIN' && actor.role !== 'OWNER') throw new ForbiddenException('Only the owner can modify an admin.');
    if (role === 'ADMIN' && actor.role !== 'OWNER') throw new ForbiddenException('Only the owner can promote a member to admin.');
    return this.prisma.membership.update({ where: { id: membershipId }, data: { role } });
  }

  async removeMember(actorId: string, workspaceId: string, membershipId: string) {
    const actor = await this.assertCanManageMembers(actorId, workspaceId);
    const target = await this.prisma.membership.findFirst({ where: { id: membershipId, workspaceId } });
    if (!target) throw new NotFoundException('Workspace member not found.');
    if (target.role === 'OWNER') throw new ForbiddenException('The workspace owner cannot be removed.');
    if (target.role === 'ADMIN' && actor.role !== 'OWNER') throw new ForbiddenException('Only the owner can remove an admin.');
    await this.prisma.membership.delete({ where: { id: membershipId } });
    return { success: true };
  }

  async listInvitations(userId: string, workspaceId: string) {
    await this.assertCanManageMembers(userId, workspaceId);
    return this.prisma.workspaceInvitation.findMany({
      where: { workspaceId, acceptedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, email: true, role: true, createdAt: true, expiresAt: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async revokeInvitation(userId: string, workspaceId: string, invitationId: string) {
    const actor = await this.assertCanManageMembers(userId, workspaceId);
    const invitation = await this.prisma.workspaceInvitation.findFirst({ where: { id: invitationId, workspaceId, acceptedAt: null } });
    if (!invitation) throw new NotFoundException('Invitation not found.');
    if (invitation.role === 'ADMIN' && actor.role !== 'OWNER') throw new ForbiddenException('Only the owner can revoke an admin invitation.');
    await this.prisma.workspaceInvitation.delete({ where: { id: invitationId } });
    return { success: true };
  }

  async leave(userId: string, workspaceId: string) {
    const membership = await this.assertMember(userId, workspaceId);
    if (membership.role === 'OWNER') {
      throw new BadRequestException('The owner cannot leave the workspace. Delete the workspace instead.');
    }
    await this.prisma.membership.delete({ where: { id: membership.id } });
    return { success: true };
  }

  async rename(userId: string, workspaceId: string, nameInput: string) {
    await this.assertCanManageMembers(userId, workspaceId);
    const name = nameInput.trim();
    if (name.length < 2) throw new BadRequestException('Workspace name must be at least 2 characters.');
    return this.prisma.workspace.update({ where: { id: workspaceId }, data: { name }, select: { id: true, name: true, slug: true } });
  }

  async deleteWorkspace(userId: string, workspaceId: string, confirmName: string) {
    const membership = await this.assertMember(userId, workspaceId);
    if (membership.role !== 'OWNER') throw new ForbiddenException('Only the workspace owner can delete the workspace.');
    const workspace = await this.prisma.workspace.findUnique({ where: { id: workspaceId }, select: { name: true } });
    if (!workspace) throw new NotFoundException('Workspace not found.');
    if (confirmName.trim() !== workspace.name) {
      throw new BadRequestException('Type the exact workspace name to confirm deletion.');
    }
    await this.prisma.workspace.delete({ where: { id: workspaceId } });
    return { success: true };
  }

  private async sendInvitationEmail(to: string, workspaceName: string, inviteUrl: string) {
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.EMAIL_FROM;
    if (!apiKey || !from) {
      if (process.env.NODE_ENV === 'production') console.warn('Invitation email delivery is not configured; set RESEND_API_KEY and EMAIL_FROM.');
      return;
    }
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject: `Invitation to join ${workspaceName} on FlowForge`, html: `<p>You have been invited to join ${workspaceName}.</p><p><a href="${inviteUrl}">Accept invitation</a></p>` }),
    });
    if (!response.ok) console.error('Invitation email delivery failed:', response.status, (await response.text()).slice(0, 300));
  }
}
