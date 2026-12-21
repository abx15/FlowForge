import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { PrismaService } from '../database/prisma.module';

export type AuthenticatedRequest = Request & { user: { sub: string; email: string; sid?: string; platformRole?: string } };
@Injectable()
export class AccessTokenGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly prisma: PrismaService) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const [scheme, token] = (request.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) throw new UnauthorizedException('A valid access token is required.');
    try {
      const payload = await this.jwt.verifyAsync<AuthenticatedRequest['user']>(token);
      if (!payload.sub || !payload.sid) throw new UnauthorizedException('Session is invalid. Please sign in again.');
      const session = await this.prisma.refreshSession.findUnique({
        where: { id: payload.sid },
        select: { userId: true, revokedAt: true, expiresAt: true, user: { select: { emailVerifiedAt: true, platformRole: true, suspendedAt: true } } },
      });
      if (!session || session.userId !== payload.sub || session.revokedAt || session.expiresAt <= new Date()) {
        throw new UnauthorizedException('Session has expired or been revoked.');
      }
      if (process.env.REQUIRE_EMAIL_VERIFICATION === 'true' && !session.user.emailVerifiedAt) {
        throw new UnauthorizedException('Please verify your email before using FlowForge.');
      }
      if (session.user.suspendedAt) {
        throw new ForbiddenException('This account has been suspended. Contact support.');
      }
      request.user = { ...payload, platformRole: session.user.platformRole };
      return true;
    } catch (error) {
      if (error instanceof UnauthorizedException || error instanceof ForbiddenException) throw error;
      throw new UnauthorizedException('Access token is invalid or expired.');
    }
  }
}
