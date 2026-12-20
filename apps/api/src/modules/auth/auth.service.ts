import {
  BadRequestException, ConflictException, Injectable, UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../database/prisma.module';
import * as argon2 from 'argon2';
import { createHash, randomBytes, randomUUID } from 'node:crypto';

type ClientMeta = { userAgent?: string; ipAddress?: string };
const hashToken = (value: string) => createHash('sha256').update(value).digest('hex');
const opaqueToken = () => randomBytes(32).toString('base64url');
const ACCESS_TTL_SECONDS = 15 * 60;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService, private readonly jwt: JwtService) {}

  async register(input: { email: string; password: string; name: string; workspaceName: string }, meta: ClientMeta) {
    const email = input.email.trim().toLowerCase();
    if (await this.prisma.user.findUnique({ where: { email }, select: { id: true } })) {
      throw new ConflictException('An account with this email already exists.');
    }
    const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
    const slugBase = input.workspaceName.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 35) || 'workspace';
    let user: any;
    try {
      user = await this.prisma.$transaction(async (tx) => {
        const created = await tx.user.create({ data: { email, name: input.name.trim(), passwordHash } });
        const workspace = await tx.workspace.create({
          data: { name: input.workspaceName.trim(), slug: `${slugBase}-${randomUUID().slice(0, 8)}`, ownerId: created.id },
        });
        await tx.membership.create({ data: { userId: created.id, workspaceId: workspace.id, role: 'OWNER' } });
        return { ...created, memberships: [{ workspace, role: 'OWNER' }] };
      });
    } catch (error) {
      // The preflight lookup improves the common path; the unique index remains
      // authoritative when two registrations race for the same email address.
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
        throw new ConflictException('An account with this email already exists.');
      }
      throw error;
    }
    const verificationToken = await this.createVerificationToken(user.id);
    await this.sendEmail(email, 'Verify your FlowForge email', this.verificationUrl(verificationToken));
    const session = await this.createSession(user, meta);
    return {
      ...session,
      emailVerified: false,
      verificationRequired: process.env.REQUIRE_EMAIL_VERIFICATION === 'true',
      ...(process.env.NODE_ENV !== 'production' ? { developmentVerificationToken: verificationToken } : {}),
    };
  }

  async login(input: { email: string; password: string }, meta: ClientMeta) {
    const user = await this.prisma.user.findUnique({
      where: { email: input.email.trim().toLowerCase() },
      include: { memberships: { include: { workspace: true }, orderBy: { createdAt: 'asc' } } },
    });
    if (!user || !(await argon2.verify(user.passwordHash, input.password))) {
      throw new UnauthorizedException('Invalid email or password.');
    }
    if (process.env.REQUIRE_EMAIL_VERIFICATION === 'true' && !user.emailVerifiedAt) {
      throw new UnauthorizedException('Please verify your email before signing in.');
    }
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
    let developmentVerificationToken: string | undefined;
    if (user && !user.emailVerifiedAt) {
      developmentVerificationToken = await this.createVerificationToken(user.id);
      await this.sendEmail(email, 'Verify your FlowForge email', this.verificationUrl(developmentVerificationToken));
    }
    return {
      success: true,
      message: 'If the account exists and needs verification, an email will be sent.',
      ...(process.env.NODE_ENV !== 'production' && developmentVerificationToken ? { developmentVerificationToken } : {}),
    };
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
    return { success: true, emailVerified: true };
  }

  async requestPasswordReset(emailInput: string) {
    const email = emailInput.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (user) {
      const token = opaqueToken();
      await this.prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 60 * 60 * 1000) } });
      await this.sendEmail(email, 'Reset your FlowForge password', this.resetUrl(token));
      return {
        success: true,
        message: 'If the account exists, a password reset email will be sent.',
        ...(process.env.NODE_ENV !== 'production' ? { developmentResetToken: token } : {}),
      };
    }
    return { success: true, message: 'If the account exists, a password reset email will be sent.' };
  }

  async resetPassword(token: string, password: string) {
    const record = await this.prisma.passwordResetToken.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!record || record.consumedAt || record.expiresAt <= new Date()) throw new BadRequestException('Password reset link is invalid or expired.');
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
    return { success: true, message: 'Password updated. Please sign in again.' };
  }

  /** Changes the password for a signed-in user and signs out every other session. */
  async changePassword(userId: string, currentSessionId: string | undefined, currentPassword: string, newPassword: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, passwordHash: true } });
    if (!user) throw new UnauthorizedException('Account not found.');
    if (!(await argon2.verify(user.passwordHash, currentPassword))) {
      throw new UnauthorizedException('Current password is incorrect.');
    }
    if (currentPassword === newPassword) {
      throw new BadRequestException('Choose a new password that is different from your current password.');
    }
    const passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id });
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { passwordHash } });
      await tx.refreshSession.updateMany({
        where: { userId, revokedAt: null, ...(currentSessionId ? { id: { not: currentSessionId } } : {}) },
        data: { revokedAt: new Date() },
      });
    });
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

  private async createVerificationToken(userId: string) {
    const token = opaqueToken();
    await this.prisma.emailVerificationToken.updateMany({ where: { userId, consumedAt: null }, data: { consumedAt: new Date() } });
    await this.prisma.emailVerificationToken.create({ data: { userId, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) } });
    return token;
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

  private verificationUrl(token: string) {
    return `${process.env.WEB_APP_URL ?? 'http://localhost:3000'}/verify-email?token=${encodeURIComponent(token)}`;
  }

  private resetUrl(token: string) {
    return `${process.env.WEB_APP_URL ?? 'http://localhost:3000'}/reset-password?token=${encodeURIComponent(token)}`;
  }

  private async sendEmail(to: string, subject: string, actionUrl: string) {
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.EMAIL_FROM;
    if (!apiKey || !from) {
      if (process.env.NODE_ENV === 'production') console.warn('Email delivery is not configured; set RESEND_API_KEY and EMAIL_FROM.');
      return;
    }
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject, html: `<p>Use the secure link below. It expires automatically.</p><p><a href="${actionUrl}">${subject}</a></p>` }),
    });
    if (!response.ok) {
      const detail = await response.text();
      console.error('Transactional email delivery failed:', response.status, detail.slice(0, 300));
    }
  }
}
