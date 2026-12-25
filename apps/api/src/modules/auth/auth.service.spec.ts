import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { AuthService } from './auth.service';

const hashCode = (userId: string, code: string) => createHash('sha256').update(`${userId}:${code}`).digest('hex');

const makeService = (overrides: Record<string, any> = {}) => {
  const prisma = {
    refreshSession: { findUnique: async () => null, updateMany: async () => ({ count: 0 }), create: async () => ({}) },
    emailVerificationToken: { findUnique: async () => null, findFirst: async () => null, update: async () => ({}), updateMany: async () => ({ count: 0 }) },
    passwordResetToken: { findUnique: async () => null, findFirst: async () => null, update: async () => ({}), updateMany: async () => ({ count: 0 }) },
    user: { findUnique: async () => null, update: async () => ({}) },
    auditLog: { create: async () => ({}) },
    $transaction: async (callback: any) => callback(prisma),
    ...overrides,
  };
  const jwt = { verifyAsync: async () => ({ sub: 'user-1', sid: 'session-1' }), signAsync: async () => 'signed-token' };
  const email = { send: async () => undefined };
  return { service: new AuthService(prisma as any, jwt as any, email as any), prisma, jwt };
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

test('changePassword rejects a wrong current password', async () => {
  const hash = await argon2.hash('correct-password-1', { type: argon2.argon2id });
  const { service } = makeService({ user: { findUnique: async () => ({ id: 'user-1', passwordHash: hash }), update: async () => ({}) } });
  await assert.rejects(() => service.changePassword('user-1', 'session-1', 'wrong-password-1', 'brand-new-password-2'), UnauthorizedException);
});

test('changePassword rejects reusing the current password', async () => {
  const hash = await argon2.hash('correct-password-1', { type: argon2.argon2id });
  const { service } = makeService({ user: { findUnique: async () => ({ id: 'user-1', passwordHash: hash }), update: async () => ({}) } });
  await assert.rejects(() => service.changePassword('user-1', 'session-1', 'correct-password-1', 'correct-password-1'), BadRequestException);
});

test('changePassword updates the hash and revokes every other session but keeps the current one', async () => {
  const hash = await argon2.hash('correct-password-1', { type: argon2.argon2id });
  let updatedHash = '';
  let revokeWhere: any;
  const { service } = makeService({
    user: { findUnique: async () => ({ id: 'user-1', passwordHash: hash }), update: async ({ data }: any) => { updatedHash = data.passwordHash; return {}; } },
    refreshSession: { updateMany: async ({ where }: any) => { revokeWhere = where; return { count: 2 }; } },
  });
  const result = await service.changePassword('user-1', 'session-1', 'correct-password-1', 'brand-new-password-2');
  assert.equal(result.success, true);
  assert.ok(await argon2.verify(updatedHash, 'brand-new-password-2'));
  assert.deepEqual(revokeWhere.id, { not: 'session-1' });
  assert.equal(revokeWhere.userId, 'user-1');
});

test('updateProfile trims the name and rejects too-short names', async () => {
  let saved = '';
  const { service } = makeService({ user: {
    update: async ({ data }: any) => { saved = data.name; return {}; },
    findUnique: async () => ({ id: 'user-1', email: 'a@b.co', name: 'Ada Lovelace', emailVerifiedAt: null, platformRole: 'USER', createdAt: new Date() }),
  } });
  const me = await service.updateProfile('user-1', { name: '  Ada Lovelace  ' });
  assert.equal(saved, 'Ada Lovelace');
  assert.equal(me.name, 'Ada Lovelace');
  await assert.rejects(() => service.updateProfile('user-1', { name: ' a ' }), BadRequestException);
});

test('verifyEmailWithCode rejects an invalid code', async () => {
  const { service } = makeService({
    user: { findUnique: async () => ({ id: 'user-1', email: 'a@b.co' }) },
    emailVerificationToken: { findFirst: async () => ({ id: 'vt-1', userId: 'user-1', tokenHash: hashCode('user-1', '654321'), attempts: 0, consumedAt: null, expiresAt: new Date(Date.now() + 60_000) }), update: async () => ({}) },
  });
  await assert.rejects(() => service.verifyEmailWithCode('a@b.co', '000000'), BadRequestException);
});

test('verifyEmailWithCode rejects when no active code exists', async () => {
  const { service } = makeService({
    user: { findUnique: async () => ({ id: 'user-1', email: 'a@b.co' }) },
    emailVerificationToken: { findFirst: async () => null },
  });
  await assert.rejects(() => service.verifyEmailWithCode('a@b.co', '123456'), BadRequestException);
});

test('verifyEmailWithCode verifies the user and consumes the code', async () => {
  const updates: string[] = [];
  const prisma: any = {
    user: { findUnique: async () => ({ id: 'user-1', email: 'a@b.co' }), update: async () => { updates.push('user'); return {}; } },
    emailVerificationToken: {
      findFirst: async () => ({ id: 'vt-1', userId: 'user-1', tokenHash: hashCode('user-1', '123456'), attempts: 0, consumedAt: null, expiresAt: new Date(Date.now() + 60_000) }),
      update: async () => ({}),
      updateMany: async () => ({ count: 1 }),
    },
    auditLog: { create: async () => ({}) },
    $transaction: async (cb: any) => cb(prisma),
  };
  const { service } = makeService(prisma);
  const result = await service.verifyEmailWithCode('a@b.co', '123456');
  assert.equal(result.emailVerified, true);
  assert.ok(updates.includes('user'));
});

test('resetPasswordWithCode rejects an invalid code', async () => {
  const { service } = makeService({
    user: { findUnique: async () => ({ id: 'user-1', email: 'a@b.co' }) },
    passwordResetToken: { findFirst: async () => ({ id: 'rt-1', userId: 'user-1', tokenHash: hashCode('user-1', '111111'), attempts: 0, consumedAt: null, expiresAt: new Date(Date.now() + 60_000) }), update: async () => ({}) },
  });
  await assert.rejects(() => service.resetPasswordWithCode('a@b.co', '999999', 'a-long-enough-password'), BadRequestException);
});
