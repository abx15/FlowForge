import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import * as argon2 from 'argon2';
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


test('register maps a concurrent unique-email conflict to HTTP 409', async () => {
  const duplicate = Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
  const { service } = makeService({
    user: {
      findUnique: async () => null,
      create: async () => { throw duplicate; },
    },
  });
  await assert.rejects(
    () => service.register({
      email: ' Person@Example.com ',
      password: 'a-strong-password-123',
      name: 'Example Person',
      workspaceName: 'Example Workspace',
    }, {}),
    ConflictException,
  );
});
