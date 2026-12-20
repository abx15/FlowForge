import test from 'node:test';
import assert from 'node:assert/strict';
import { ForbiddenException } from '@nestjs/common';
import { PlatformRoleGuard } from './platform-role.guard';

function makeContext(platformRole?: string) {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => ({ user: platformRole ? { platformRole } : {} }) }),
  } as any;
}

test('platform guard allows each configured Control Room role', () => {
  const required = ['SUPERADMIN', 'PLATFORM_ADMIN', 'ANALYST', 'SUPPORT_AGENT'];
  const guard = new PlatformRoleGuard({ getAllAndOverride: () => required } as any);
  for (const role of required) assert.equal(guard.canActivate(makeContext(role)), true);
});

test('platform guard denies regular users and unauthenticated requests', () => {
  const required = ['SUPERADMIN', 'PLATFORM_ADMIN', 'ANALYST', 'SUPPORT_AGENT'];
  const guard = new PlatformRoleGuard({ getAllAndOverride: () => required } as any);
  assert.throws(() => guard.canActivate(makeContext('USER')), ForbiddenException);
  assert.throws(() => guard.canActivate(makeContext()), ForbiddenException);
});

test('platform guard permits routes without role metadata', () => {
  const guard = new PlatformRoleGuard({ getAllAndOverride: () => undefined } as any);
  assert.equal(guard.canActivate(makeContext('USER')), true);
});
