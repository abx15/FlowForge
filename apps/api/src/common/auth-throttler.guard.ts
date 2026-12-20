import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

type ThrottleRequest = { ip?: string; path?: string; originalUrl?: string; body?: { email?: unknown } };

/**
 * Builds the rate-limit key. Auth endpoints are called server-to-server by the Vercel apps, so many
 * different users share one egress IP. Keying auth routes by IP + email stops one busy IP from
 * locking out everybody while still throttling brute force against a single account.
 */
export function buildThrottleKey(req: ThrottleRequest): string {
  const ip = req.ip ?? 'unknown';
  const url = req.originalUrl ?? req.path ?? '';
  const email = req.body?.email;
  if (url.includes('/auth/') && typeof email === 'string' && email.trim()) {
    return `${ip}|${email.trim().toLowerCase().slice(0, 254)}`;
  }
  return ip;
}

@Injectable()
export class AuthAwareThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    return buildThrottleKey(req);
  }
}
