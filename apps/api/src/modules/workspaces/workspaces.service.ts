import {
  BadRequestException, ForbiddenException, Injectable, NotFoundException,
} from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { PrismaService } from '../database/prisma.module';
import { EmailService } from '../../common/email/email.service';
import { auditEvent } from '../../common/audit';

const hashToken = (value: string) => createHash('sha256').update(value).digest('hex');
const createToken = () => randomBytes(32).toString('base64url');
type WorkspaceRole = 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER';

@Injectable()
export class WorkspacesService {
  constructor(private readonly prisma: PrismaService, private readonly email: EmailService) {}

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
    }).then((workspace) => {
      void auditEvent(this.prisma, userId, 'WORKSPACE_CREATED', 'Workspace', workspace.id, { name: workspace.name });
      return workspace;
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
    const updated = await this.prisma.workspace.update({
      where: { id: workspaceId },
      data: { aiMonthlyTokenLimit: limit },
      select: { id: true, aiMonthlyTokenLimit: true },
    });
    void auditEvent(this.prisma, userId, 'WORKSPACE_AI_LIMIT_CHANGED', 'Workspace', workspaceId, { aiMonthlyTokenLimit: limit });
    return updated;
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
    void auditEvent(this.prisma, userId, 'WORKSPACE_MEMBER_INVITED', 'WorkspaceInvitation', invitation.id, { workspaceId, email, role });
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
    const [membership] = await this.prisma.$transaction([
      this.prisma.membership.upsert({
        where: { userId_workspaceId: { userId, workspaceId: invitation.workspaceId } },
        create: { userId, workspaceId: invitation.workspaceId, role: invitation.role },
        update: { role: invitation.role },
      }),
      this.prisma.workspaceInvitation.update({ where: { id: invitation.id }, data: { acceptedAt: new Date() } }),
    ]);
    void auditEvent(this.prisma, userId, 'WORKSPACE_MEMBER_JOINED', 'Membership', membership.id, { workspaceId: invitation.workspaceId, role: invitation.role });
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
    const updated = await this.prisma.membership.update({ where: { id: membershipId }, data: { role } });
    void auditEvent(this.prisma, actorId, 'WORKSPACE_MEMBER_ROLE_CHANGED', 'Membership', membershipId, { workspaceId, role });
    return updated;
  }

  async removeMember(actorId: string, workspaceId: string, membershipId: string) {
    const actor = await this.assertCanManageMembers(actorId, workspaceId);
    const target = await this.prisma.membership.findFirst({ where: { id: membershipId, workspaceId } });
    if (!target) throw new NotFoundException('Workspace member not found.');
    if (target.role === 'OWNER') throw new ForbiddenException('The workspace owner cannot be removed.');
    if (target.role === 'ADMIN' && actor.role !== 'OWNER') throw new ForbiddenException('Only the owner can remove an admin.');
    await this.prisma.membership.delete({ where: { id: membershipId } });
    void auditEvent(this.prisma, actorId, 'WORKSPACE_MEMBER_REMOVED', 'Membership', membershipId, { workspaceId, removedUserId: target.userId, removedRole: target.role });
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
    void auditEvent(this.prisma, userId, 'WORKSPACE_INVITATION_REVOKED', 'WorkspaceInvitation', invitationId, { workspaceId, email: invitation.email });
    return { success: true };
  }

  /** Transfers ownership to another member; the previous owner becomes an ADMIN. */
  async transferOwnership(actorId: string, workspaceId: string, targetMembershipId: string) {
    const actor = await this.assertMember(actorId, workspaceId);
    if (actor.role !== 'OWNER') throw new ForbiddenException('Only the workspace owner can transfer ownership.');
    const target = await this.prisma.membership.findFirst({
      where: { id: targetMembershipId, workspaceId },
      include: { user: { select: { id: true, email: true } } },
    });
    if (!target) throw new NotFoundException('Workspace member not found.');
    if (target.userId === actorId || target.role === 'OWNER') {
      throw new BadRequestException('Choose a different member to receive ownership.');
    }
    await this.prisma.$transaction([
      this.prisma.membership.update({ where: { id: target.id }, data: { role: 'OWNER' } }),
      this.prisma.membership.update({ where: { id: actor.id }, data: { role: 'ADMIN' } }),
      this.prisma.workspace.update({ where: { id: workspaceId }, data: { ownerId: target.userId } }),
    ]);
    void auditEvent(this.prisma, actorId, 'WORKSPACE_OWNERSHIP_TRANSFERRED', 'Workspace', workspaceId, { fromUserId: actorId, toUserId: target.userId, toEmail: target.user.email });
    return { success: true, ownerId: target.userId };
  }

  async leave(userId: string, workspaceId: string) {
    const membership = await this.assertMember(userId, workspaceId);
    if (membership.role === 'OWNER') {
      throw new BadRequestException('The owner cannot leave the workspace. Delete the workspace instead.');
    }
    await this.prisma.membership.delete({ where: { id: membership.id } });
    void auditEvent(this.prisma, userId, 'WORKSPACE_MEMBER_LEFT', 'Membership', membership.id, { workspaceId });
    return { success: true };
  }

  async rename(userId: string, workspaceId: string, nameInput: string) {
    await this.assertCanManageMembers(userId, workspaceId);
    const name = nameInput.trim();
    if (name.length < 2) throw new BadRequestException('Workspace name must be at least 2 characters.');
    const renamed = await this.prisma.workspace.update({ where: { id: workspaceId }, data: { name }, select: { id: true, name: true, slug: true } });
    void auditEvent(this.prisma, userId, 'WORKSPACE_RENAMED', 'Workspace', workspaceId, { name });
    return renamed;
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
    void auditEvent(this.prisma, userId, 'WORKSPACE_DELETED', 'Workspace', workspaceId, { name: workspace.name });
    return { success: true };
  }

  private async sendInvitationEmail(to: string, workspaceName: string, inviteUrl: string) {
    await this.email.send({
      to,
      subject: `Invitation to join ${workspaceName} on FlowForge`,
      html: `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:auto"><h2>You're invited</h2><p>You have been invited to join <strong>${workspaceName}</strong> on FlowForge.</p><p><a href="${inviteUrl}">Accept invitation</a></p><p style="color:#666;font-size:13px">If you weren't expecting this invitation, you can ignore this email.</p></div>`,
    });
  }
}
