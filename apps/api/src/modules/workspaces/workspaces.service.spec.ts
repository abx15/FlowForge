import test from 'node:test';
import assert from 'node:assert/strict';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { WorkspacesService } from './workspaces.service';

const serviceWithMembership = (membership: any) => new WorkspacesService({
  membership: { findUnique: async () => membership },
} as any);

test('workspace viewer cannot edit workspace resources', async () => {
  const service = serviceWithMembership({ id: 'm-1', role: 'VIEWER', userId: 'u-1', workspaceId: 'w-1' });
  await assert.rejects(() => service.assertCanEdit('u-1', 'w-1'), ForbiddenException);
});

test('workspace member cannot manage members', async () => {
  const service = serviceWithMembership({ id: 'm-1', role: 'MEMBER', userId: 'u-1', workspaceId: 'w-1' });
  await assert.rejects(() => service.assertCanManageMembers('u-1', 'w-1'), ForbiddenException);
});

test('workspace membership lookup does not reveal inaccessible workspaces', async () => {
  const service = serviceWithMembership(null);
  await assert.rejects(() => service.assertMember('u-1', 'w-foreign'), NotFoundException);
});
