import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';

const makeService = (overrides: Record<string, any> = {}) => {
  const prisma = {
    refreshSession: { findUnique: async () => null, updateMany: async () => ({ count: 0 }), create: async () => ({}) },
    emailVerificationToken: { findUnique: async () => null, updateMany: async () => ({ count: 0 }) },
    passwordResetToken: { findUnique: async () => null, updateMany: async () => ({ count: 0 }) },
    user: { update: async () => ({}) },
    $transaction: async (callback: any) => callback(prisma),
    ...overrides,
  };
  const jwt = { verifyAsync: async () => ({ sub: 'user-1', sid: 'session-1' }), signAsync: async () => 'signed-token' };
  return { service: new AuthService(prisma as any, jwt as any), prisma, jwt };
};

test('refresh rejects a session when atomic consumption loses a race', async () => {
  const { service, prisma } = makeService({
    refreshSession: {
      findUnique: async () => ({
        id: 'session-1', userId: 'user-1', revokedAt: null, expiresAt: new Date(Date.now() + 60_000),
        user: { id: 'user-1', email: 'user@example.com', name: 'User', platformRole: 'USER', memberships: [] },
      }),
      updateMany: async () => ({ count: 0 }),
      create: async () => ({}),
    },
  });
  await assert.rejects(() => service.refresh('a-valid-long-refresh-token', {}), UnauthorizedException);
  assert.equal(prisma.refreshSession.create, undefined);
});

test('email verification rejects an already-consumed token atomically', async () => {
  const { service } = makeService({
    emailVerificationToken: {
      findUnique: async () => ({ id: 'verify-1', userId: 'user-1', consumedAt: null, expiresAt: new Date(Date.now() + 60_000) }),
      updateMany: async () => ({ count: 0 }),
    },
  });
  await assert.rejects(() => service.verifyEmail('a-valid-verification-token'), BadRequestException);
});

test('password reset rejects an already-consumed token atomically', async () => {
  const { service } = makeService({
    passwordResetToken: {
      findUnique: async () => ({ id: 'reset-1', userId: 'user-1', consumedAt: null, expiresAt: new Date(Date.now() + 60_000) }),
      updateMany: async () => ({ count: 0 }),
    },
  });
  await assert.rejects(() => service.resetPassword('a-valid-reset-token', 'a-long-enough-password'), BadRequestException);
});
