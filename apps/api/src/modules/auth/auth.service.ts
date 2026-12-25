import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../database/prisma.module';
import { EmailService } from '../../common/email/email.service';
import { AuditAction, Prisma } from '@flowforge/database';
import { assertPasswordPolicy } from '../../common/password-policy';
import * as argon2 from 'argon2';
import { createHash, randomInt, randomUUID } from 'node:crypto';

type ClientMeta = { userAgent?: string; ipAddress?: string };
const hashToken = (value: string) => createHash('sha256').update(value).digest('hex');
const generateCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');
const hashCode = (userId: string, code: string) => hashToken(`${userId}:${code}`);
const safeEqual = (a: string, b: string) => {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
};
const ACCESS_TTL_SECONDS = 15 * 60;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_CODE_ATTEMPTS = 5;
const MAX_LOGIN_ATTEMPTS = 10;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService, private readonly jwt: JwtService, private readonly email: EmailService) {}

  async register(input: { email: string; password: string; name: string; workspaceName: string }, meta: ClientMeta) {
    const email = input.email.trim().toLowerCase();
    if (await this.prisma.user.findUnique({ where: { email }, select: { id: true } })) {
      throw new ConflictException('An account with this email already exists.');
    }
    assertPasswordPolicy(input.password, [input.email, input.name]);
    const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
    const slugBase = input.workspaceName.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 35) || 'workspace';
    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({ data: { email, name: input.name.trim(), passwordHash } });
      const workspace = await tx.workspace.create({
        data: { name: input.workspaceName.trim(), slug: `${slugBase}-${randomUUID().slice(0, 8)}`, ownerId: created.id },
      });
      await tx.membership.create({ data: { userId: created.id, workspaceId: workspace.id, role: 'OWNER' } });
      return { ...created, memberships: [{ workspace, role: 'OWNER' }] };
    });
    const verification = await this.createVerificationChallenge(user.id);
    // Don't block signup on SMTP — delivery is best-effort and EmailService never throws.
    void this.sendVerificationEmail(email, verification.code).catch(() => undefined);
    const session = await this.createSession(user, meta);
    return {
      ...session,
      emailVerified: false,
      verificationRequired: process.env.REQUIRE_EMAIL_VERIFICATION === 'true',
      ...(process.env.NODE_ENV !== 'production' ? { developmentVerificationCode: verification.code } : {}),
    };
  }

  async login(input: { email: string; password: string }, meta: ClientMeta) {
    const email = input.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { memberships: { include: { workspace: true }, orderBy: { createdAt: 'asc' } } },
    });
    if (!user) {
      void this.audit(undefined, 'LOGIN_FAILED', 'User', email, { reason: 'unknown_email' });
      throw new UnauthorizedException('Invalid email or password.');
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      void this.audit(user.id, 'LOGIN_FAILED', 'User', user.id, { reason: 'locked' });
      throw new UnauthorizedException('Too many failed sign-in attempts. Try again in a few minutes.');
    }
    if (!(await argon2.verify(user.passwordHash, input.password))) {
      const attempts = user.failedLoginAttempts + 1;
      const locked = attempts >= MAX_LOGIN_ATTEMPTS;
      await this.prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: locked ? 0 : attempts, lockedUntil: locked ? new Date(Date.now() + LOGIN_LOCKOUT_MS) : null },
      });
      void this.audit(user.id, 'LOGIN_FAILED', 'User', user.id, { attempts, locked });
      throw new UnauthorizedException('Invalid email or password.');
    }
    if (user.failedLoginAttempts > 0 || user.lockedUntil) {
      await this.prisma.user.update({ where: { id: user.id }, data: { failedLoginAttempts: 0, lockedUntil: null } });
    }
    if (user.suspendedAt) {
      throw new UnauthorizedException('This account has been suspended. Contact support.');
    }
    if (process.env.REQUIRE_EMAIL_VERIFICATION === 'true' && !user.emailVerifiedAt) {
      throw new UnauthorizedException('Please verify your email before signing in.');
    }
    void this.audit(user.id, 'LOGIN_SUCCEEDED', 'User', user.id, {});
    return this.createSession(user, meta);
  }

  async refresh(rawToken: string, meta: ClientMeta) {
    if (!rawToken) throw new UnauthorizedException('Refresh token is required.');
    const tokenHash = hashToken(rawToken);
    const existing = await this.prisma.refreshSession.findUnique({ where: { tokenHash }, include: { user: { include: { memberships: { include: { workspace: true }, orderBy: { createdAt: 'asc' } } } } } });
    if (!existing || existing.revokedAt || existing.expiresAt <= new Date()) {
      throw new UnauthorizedException('Refresh token is invalid or expired.');
    }
    const refreshSecret = this.refreshSecret();
    try {
      const payload = await this.jwt.verifyAsync<{ sub: string; sid: string }>(rawToken, { secret: refreshSecret });
      if (payload.sub !== existing.userId || payload.sid !== existing.id) throw new Error('Token/session mismatch');
    } catch {
      await this.prisma.refreshSession.update({ where: { id: existing.id }, data: { revokedAt: new Date() } });
      throw new UnauthorizedException('Refresh token is invalid or expired.');
    }
    // Rotate atomically: only one concurrent request may consume a refresh session.
    const consumed = await this.prisma.refreshSession.updateMany({
      where: { id: existing.id, revokedAt: null, expiresAt: { gt: new Date() } },
      data: { revokedAt: new Date() },
    });
    if (consumed.count !== 1) {
      throw new UnauthorizedException('Refresh token has already been used or expired.');
    }
    return this.createSession(existing.user, meta);
  }

  async logout(sessionId?: string) {
    if (sessionId) await this.prisma.refreshSession.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
    return { success: true };
  }

  async logoutWithRefreshToken(rawToken: string) {
    if (rawToken) {
      await this.prisma.refreshSession.updateMany({
        where: { tokenHash: hashToken(rawToken), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return { success: true };
  }

  async logoutAll(userId: string) {
    await this.prisma.refreshSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    return { success: true };
  }

  async listSessions(userId: string, currentSessionId?: string) {
    const sessions = await this.prisma.refreshSession.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, userAgent: true, ipAddress: true, createdAt: true, expiresAt: true },
      orderBy: { createdAt: 'desc' },
    });
    return sessions.map((session) => ({ ...session, current: session.id === currentSessionId }));
  }

  async revokeSession(userId: string, sessionId: string) {
    const result = await this.prisma.refreshSession.updateMany({ where: { id: sessionId, userId, revokedAt: null }, data: { revokedAt: new Date() } });
    if (!result.count) throw new BadRequestException('Session not found or already revoked.');
    return { success: true };
  }

  async requestEmailVerification(emailInput: string) {
    const email = emailInput.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    let developmentVerificationCode: string | undefined;
    if (user && !user.emailVerifiedAt) {
      const challenge = await this.createVerificationChallenge(user.id);
      developmentVerificationCode = challenge.code;
      await this.sendVerificationEmail(email, challenge.code);
    }
    return {
      success: true,
      message: 'If the account exists and needs verification, a code will be sent to your email.',
      ...(process.env.NODE_ENV !== 'production' && developmentVerificationCode ? { developmentVerificationCode } : {}),
    };
  }

  async verifyEmailWithCode(emailInput: string, code: string) {
    const email = emailInput.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    const record = user
      ? await this.prisma.emailVerificationToken.findFirst({
          where: { userId: user.id, consumedAt: null, expiresAt: { gt: new Date() } },
          orderBy: { createdAt: 'desc' },
        })
      : null;
    if (!user || !record) {
      throw new BadRequestException('Verification code is invalid or expired.');
    }
    if (!safeEqual(record.tokenHash, hashCode(user.id, code.trim()))) {
      await this.registerFailedCodeAttempt('emailVerificationToken', record.id, record.attempts);
      throw new BadRequestException('Verification code is invalid or expired.');
    }
    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.emailVerificationToken.updateMany({
        where: { id: record.id, consumedAt: null, expiresAt: { gt: new Date() } },
        data: { consumedAt: new Date() },
      });
      if (consumed.count !== 1) {
        throw new BadRequestException('Verification code is invalid, expired, or already used.');
      }
      await tx.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } });
      await tx.emailVerificationToken.updateMany({
        where: { userId: user.id, id: { not: record.id }, consumedAt: null },
        data: { consumedAt: new Date() },
      });
    });
    void this.audit(user.id, 'EMAIL_VERIFIED', 'User', user.id, { method: 'code' });
    return { success: true, emailVerified: true };
  }

  async verifyEmail(token: string) {
    const record = await this.prisma.emailVerificationToken.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!record || record.consumedAt || record.expiresAt <= new Date()) throw new BadRequestException('Verification link is invalid or expired.');
    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.emailVerificationToken.updateMany({
        where: { id: record.id, consumedAt: null, expiresAt: { gt: new Date() } },
        data: { consumedAt: new Date() },
      });
      if (consumed.count !== 1) {
        throw new BadRequestException('Verification link is invalid, expired, or already used.');
      }
      await tx.user.update({ where: { id: record.userId }, data: { emailVerifiedAt: new Date() } });
      await tx.emailVerificationToken.updateMany({
        where: { userId: record.userId, id: { not: record.id }, consumedAt: null },
        data: { consumedAt: new Date() },
      });
    });
    void this.audit(record.userId, 'EMAIL_VERIFIED', 'User', record.userId, { method: 'link' });
    return { success: true, emailVerified: true };
  }

  async requestPasswordReset(emailInput: string) {
    const email = emailInput.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (user) {
      const challenge = await this.createPasswordResetChallenge(user.id);
      await this.sendPasswordResetEmail(email, challenge.code);
      return {
        success: true,
        message: 'If the account exists, a password reset code will be sent to your email.',
        ...(process.env.NODE_ENV !== 'production' ? { developmentResetCode: challenge.code } : {}),
      };
    }
    return { success: true, message: 'If the account exists, a password reset code will be sent to your email.' };
  }

  async resetPasswordWithCode(emailInput: string, code: string, password: string) {
    const email = emailInput.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    const record = user
      ? await this.prisma.passwordResetToken.findFirst({
          where: { userId: user.id, consumedAt: null, expiresAt: { gt: new Date() } },
          orderBy: { createdAt: 'desc' },
        })
      : null;
    if (!user || !record) {
      throw new BadRequestException('Password reset code is invalid or expired.');
    }
    if (!safeEqual(record.tokenHash, hashCode(user.id, code.trim()))) {
      await this.registerFailedCodeAttempt('passwordResetToken', record.id, record.attempts);
      throw new BadRequestException('Password reset code is invalid or expired.');
    }
    assertPasswordPolicy(password, [user.email, user.name]);
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.passwordResetToken.updateMany({
        where: { id: record.id, consumedAt: null, expiresAt: { gt: new Date() } },
        data: { consumedAt: new Date() },
      });
      if (consumed.count !== 1) {
        throw new BadRequestException('Password reset code is invalid, expired, or already used.');
      }
      await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
      await tx.passwordResetToken.updateMany({
        where: { userId: user.id, id: { not: record.id }, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      await tx.refreshSession.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });
    void this.audit(user.id, 'PASSWORD_RESET', 'User', user.id, { method: 'code' });
    return { success: true, message: 'Password updated. Please sign in again.' };
  }

  async resetPassword(token: string, password: string) {
    const record = await this.prisma.passwordResetToken.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!record || record.consumedAt || record.expiresAt <= new Date()) throw new BadRequestException('Password reset link is invalid or expired.');
    const owner = await this.prisma.user.findUnique({ where: { id: record.userId }, select: { email: true, name: true } });
    assertPasswordPolicy(password, [owner?.email, owner?.name]);
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.passwordResetToken.updateMany({
        where: { id: record.id, consumedAt: null, expiresAt: { gt: new Date() } },
        data: { consumedAt: new Date() },
      });
      if (consumed.count !== 1) {
        throw new BadRequestException('Password reset link is invalid, expired, or already used.');
      }
      await tx.user.update({ where: { id: record.userId }, data: { passwordHash } });
      await tx.passwordResetToken.updateMany({
        where: { userId: record.userId, id: { not: record.id }, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      await tx.refreshSession.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });
    void this.audit(record.userId, 'PASSWORD_RESET', 'User', record.userId, { method: 'link' });
    return { success: true, message: 'Password updated. Please sign in again.' };
  }

  /** Changes the password for a signed-in user and signs out every other session. */
  async changePassword(userId: string, currentSessionId: string | undefined, currentPassword: string, newPassword: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, name: true, passwordHash: true } });
    if (!user) throw new UnauthorizedException('Account not found.');
    if (!(await argon2.verify(user.passwordHash, currentPassword))) {
      throw new UnauthorizedException('Current password is incorrect.');
    }
    if (currentPassword === newPassword) {
      throw new BadRequestException('Choose a new password that is different from your current password.');
    }
    assertPasswordPolicy(newPassword, [user.email, user.name]);
    const passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id });
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { passwordHash } });
      await tx.refreshSession.updateMany({
        where: { userId, revokedAt: null, ...(currentSessionId ? { id: { not: currentSessionId } } : {}) },
        data: { revokedAt: new Date() },
      });
    });
    void this.audit(userId, 'PASSWORD_CHANGED', 'User', userId, {});
    return { success: true, message: 'Password updated. Other devices have been signed out.' };
  }

  async updateProfile(userId: string, input: { name: string }) {
    const name = input.name.trim();
    if (name.length < 2) throw new BadRequestException('Name must be at least 2 characters.');
    await this.prisma.user.update({ where: { id: userId }, data: { name } });
    return this.me(userId);
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, name: true, emailVerifiedAt: true, platformRole: true, createdAt: true } });
    if (!user) throw new UnauthorizedException('Account not found.');
    return { ...user, emailVerified: Boolean(user.emailVerifiedAt) };
  }

  /** Permanently deletes the account. Workspaces solely owned by the user are deleted too. */
  async deleteAccount(userId: string, password: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, passwordHash: true, platformRole: true },
    });
    if (!user) throw new UnauthorizedException('Account not found.');
    if (user.platformRole === 'SUPERADMIN') {
      throw new ForbiddenException('Superadmin accounts cannot self-delete. Ask another superadmin to change your role first.');
    }
    if (!(await argon2.verify(user.passwordHash, password))) {
      throw new UnauthorizedException('Password is incorrect.');
    }
    const owned = await this.prisma.workspace.findMany({
      where: { ownerId: userId },
      select: { id: true, name: true, _count: { select: { memberships: true } } },
    });
    const shared = owned.filter((workspace) => workspace._count.memberships > 1);
    if (shared.length) {
      throw new BadRequestException(
        `You own workspace(s) with other members (${shared.map((w) => w.name).join(', ')}). Remove the other members first.`,
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.auditLog.create({
        data: { actorId: userId, action: 'ACCOUNT_DELETED', entityType: 'User', entityId: userId, metadata: { email: user.email } },
      });
      // Tickets the user reported are removed; tickets assigned to them are unassigned.
      await tx.supportTicket.deleteMany({ where: { customerId: userId } });
      await tx.supportTicket.updateMany({ where: { assigneeId: userId }, data: { assigneeId: null } });
      await tx.workspace.deleteMany({ where: { ownerId: userId } });
      await tx.user.delete({ where: { id: userId } });
    });
    return { success: true };
  }

  /** GDPR-style export of everything we store about the user. */
  async exportData(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true, email: true, name: true, platformRole: true, emailVerifiedAt: true, createdAt: true,
        memberships: { include: { workspace: { select: { id: true, name: true, slug: true, createdAt: true } } } },
        refreshSessions: { where: { revokedAt: null }, select: { userAgent: true, ipAddress: true, createdAt: true, expiresAt: true } },
        sentInvitations: { select: { email: true, role: true, expiresAt: true, acceptedAt: true, createdAt: true } },
      },
    });
    if (!user) throw new UnauthorizedException('Account not found.');
    const tickets = await this.prisma.supportTicket.findMany({
      where: { OR: [{ customerId: userId }, { assigneeId: userId }] },
      select: { id: true, ticketNumber: true, subject: true, status: true, priority: true, createdAt: true, resolvedAt: true, closedAt: true },
      orderBy: { createdAt: 'desc' },
    });
    return {
      exportedAt: new Date().toISOString(),
      profile: {
        id: user.id, email: user.email, name: user.name, platformRole: user.platformRole,
        emailVerified: Boolean(user.emailVerifiedAt), createdAt: user.createdAt,
      },
      memberships: user.memberships.map((m) => ({ workspace: m.workspace, role: m.role, joinedAt: m.createdAt })),
      sessions: user.refreshSessions,
      sentInvitations: user.sentInvitations,
      supportTickets: tickets,
    };
  }

  /** Starts an email change: sends a 6-digit code to the NEW address. */
  async requestEmailChange(userId: string, newEmailInput: string) {
    const newEmail = newEmailInput.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    if (!user) throw new UnauthorizedException('Account not found.');
    if (newEmail === user.email.toLowerCase()) {
      throw new BadRequestException('This is already your email address.');
    }
    if (await this.prisma.user.findUnique({ where: { email: newEmail }, select: { id: true } })) {
      throw new ConflictException('This email address is already in use.');
    }
    const code = generateCode();
    await this.prisma.emailChangeRequest.updateMany({ where: { userId, consumedAt: null }, data: { consumedAt: new Date() } });
    await this.prisma.emailChangeRequest.create({
      data: { userId, newEmail, tokenHash: hashToken(`${userId}:${newEmail}:${code}`), expiresAt: new Date(Date.now() + CODE_TTL_MS) },
    });
    await this.sendEmailChangeEmail(newEmail, code).catch(() => undefined);
    return {
      success: true,
      message: `A verification code was sent to ${newEmail}.`,
      ...(process.env.NODE_ENV !== 'production' ? { developmentEmailChangeCode: code } : {}),
    };
  }

  /** Confirms an email change with the code sent to the new address. */
  async confirmEmailChange(userId: string, newEmailInput: string, code: string) {
    const newEmail = newEmailInput.trim().toLowerCase();
    const record = await this.prisma.emailChangeRequest.findFirst({
      where: { userId, newEmail, consumedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!record || !safeEqual(record.tokenHash, hashToken(`${userId}:${record.newEmail}:${code.trim()}`))) {
      if (record) {
        const attempts = record.attempts + 1;
        await this.prisma.emailChangeRequest.update({
          where: { id: record.id },
          data: { attempts, ...(attempts >= MAX_CODE_ATTEMPTS ? { consumedAt: new Date() } : {}) },
        });
      }
      throw new BadRequestException('Verification code is invalid or expired.');
    }
    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.emailChangeRequest.updateMany({
        where: { id: record.id, consumedAt: null, expiresAt: { gt: new Date() } },
        data: { consumedAt: new Date() },
      });
      if (consumed.count !== 1) {
        throw new BadRequestException('Verification code is invalid, expired, or already used.');
      }
      const taken = await tx.user.findUnique({ where: { email: record.newEmail }, select: { id: true } });
      if (taken) throw new ConflictException('This email address is already in use.');
      await tx.user.update({ where: { id: userId }, data: { email: record.newEmail } });
      await tx.emailChangeRequest.updateMany({
        where: { userId, id: { not: record.id }, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      await tx.auditLog.create({
        data: { actorId: userId, action: 'EMAIL_CHANGED', entityType: 'User', entityId: userId, metadata: { newEmail: record.newEmail } },
      });
    });
    return { success: true, email: record.newEmail };
  }

  /** Counts a wrong code entry; after MAX_CODE_ATTEMPTS the challenge is burned. */
  private async registerFailedCodeAttempt(tokenModel: 'emailVerificationToken' | 'passwordResetToken', id: string, attempts: number) {
    const next = attempts + 1;
    const data = { attempts: next, ...(next >= MAX_CODE_ATTEMPTS ? { consumedAt: new Date() } : {}) };
    if (tokenModel === 'emailVerificationToken') {
      await this.prisma.emailVerificationToken.update({ where: { id }, data });
    } else {
      await this.prisma.passwordResetToken.update({ where: { id }, data });
    }
  }

  private audit(actorId: string | undefined, action: AuditAction, entityType: string, entityId: string, metadata?: Record<string, unknown>) {
    return Promise.resolve()
      .then(() => this.prisma.auditLog.create({
        data: { actorId, action, entityType, entityId, metadata: metadata as Prisma.InputJsonValue | undefined },
      }))
      .catch(() => undefined);
  }

  private async createVerificationChallenge(userId: string) {
    const code = generateCode();
    await this.prisma.emailVerificationToken.updateMany({ where: { userId, consumedAt: null }, data: { consumedAt: new Date() } });
    await this.prisma.emailVerificationToken.create({ data: { userId, tokenHash: hashCode(userId, code), expiresAt: new Date(Date.now() + CODE_TTL_MS) } });
    return { code };
  }

  private async createPasswordResetChallenge(userId: string) {
    const code = generateCode();
    await this.prisma.passwordResetToken.updateMany({ where: { userId, consumedAt: null }, data: { consumedAt: new Date() } });
    await this.prisma.passwordResetToken.create({ data: { userId, tokenHash: hashCode(userId, code), expiresAt: new Date(Date.now() + CODE_TTL_MS) } });
    return { code };
  }


  private async createSession(user: { id: string; email: string; name: string | null; platformRole: string; memberships: Array<{ workspace: { id: string; name: string; slug: string }; role: string }> }, meta: ClientMeta) {
    const refreshSecret = this.refreshSecret();
    const sessionId = randomUUID();
    const refreshToken = await this.jwt.signAsync({ sub: user.id, sid: sessionId, typ: 'refresh' }, { secret: refreshSecret, expiresIn: '30d' });
    await this.prisma.refreshSession.create({
      data: {
        id: sessionId, userId: user.id, tokenHash: hashToken(refreshToken),
        userAgent: meta.userAgent?.slice(0, 500), ipAddress: meta.ipAddress?.slice(0, 64),
        expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
      },
    });
    const accessToken = await this.jwt.signAsync({ sub: user.id, email: user.email, sid: sessionId }, { expiresIn: ACCESS_TTL_SECONDS });
    return {
      accessToken, refreshToken, tokenType: 'Bearer', expiresIn: ACCESS_TTL_SECONDS,
      user: { id: user.id, email: user.email, name: user.name, platformRole: user.platformRole },
      workspaces: user.memberships.map((membership) => ({ ...membership.workspace, role: membership.role })),
      sessionId,
    };
  }

  private refreshSecret() {
    const secret = process.env.JWT_REFRESH_SECRET ?? (process.env.NODE_ENV === 'production' ? undefined : 'local-refresh-only-change-me');
    if (!secret) throw new Error('JWT_REFRESH_SECRET must be configured.');
    return secret;
  }

  private async sendVerificationEmail(to: string, code: string) {
    const appUrl = process.env.WEB_APP_URL ?? 'http://localhost:3000';
    const link = `${appUrl}/verify-email?email=${encodeURIComponent(to)}&code=${encodeURIComponent(code)}`;
    await this.email.send({
      to,
      subject: 'Verify your FlowForge email',
      html: `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:auto">
        <h2>Verify your email</h2>
        <p>Enter this verification code in FlowForge to confirm your email address:</p>
        <p style="font-size:32px;font-weight:700;letter-spacing:8px;margin:24px 0">${code}</p>
        <p style="color:#666;font-size:13px">This code expires in 10 minutes. If you didn't create a FlowForge account, you can ignore this email.</p>
        <p><a href="${link}">Or verify with one click</a></p>
      </div>`,
    });
  }

  private async sendEmailChangeEmail(to: string, code: string) {
    await this.email.send({
      to,
      subject: 'Confirm your new FlowForge email',
      html: `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:auto">
        <h2>Confirm your new email</h2>
        <p>Enter this code in FlowForge to finish changing your account email:</p>
        <p style="font-size:32px;font-weight:700;letter-spacing:8px;margin:24px 0">${code}</p>
        <p style="color:#666;font-size:13px">This code expires in 10 minutes. If you didn't request an email change, you can ignore this email.</p>
      </div>`,
    });
  }

  private async sendPasswordResetEmail(to: string, code: string) {
    const appUrl = process.env.WEB_APP_URL ?? 'http://localhost:3000';
    const link = `${appUrl}/reset-password?email=${encodeURIComponent(to)}&code=${encodeURIComponent(code)}`;
    await this.email.send({
      to,
      subject: 'Reset your FlowForge password',
      html: `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:auto">
        <h2>Reset your password</h2>
        <p>Enter this code in FlowForge to choose a new password:</p>
        <p style="font-size:32px;font-weight:700;letter-spacing:8px;margin:24px 0">${code}</p>
        <p style="color:#666;font-size:13px">This code expires in 10 minutes. If you didn't request a reset, you can ignore this email.</p>
        <p><a href="${link}">Or reset with one click</a></p>
      </div>`,
    });
  }
}
