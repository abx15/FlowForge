import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { WorkspacesService } from './workspaces.service';

const stubEmail = { send: async () => undefined } as any;
const serviceWithMembership = (membership: any) => new WorkspacesService({
  membership: { findUnique: async () => membership },
} as any, stubEmail);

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

const make = (role: string, extra: Record<string, any> = {}) => {
  const calls: Record<string, any[]> = {};
  const rec = (name: string, result: any = {}) => async (arg?: any) => { (calls[name] ||= []).push(arg); return typeof result === 'function' ? result(arg) : result; };
  const prisma = {
    membership: { findUnique: async () => ({ id: 'm-1', role, userId: 'u-1', workspaceId: 'w-1' }), delete: rec('membership.delete') },
    workspace: { findUnique: async () => ({ name: 'Acme' }), update: rec('workspace.update', { id: 'w-1', name: 'New', slug: 's' }), delete: rec('workspace.delete') },
    workspaceInvitation: { findMany: rec('inv.findMany', []), findFirst: async () => null, delete: rec('inv.delete'), deleteMany: rec('inv.deleteMany') },
    ...extra,
  };
  return { service: new WorkspacesService(prisma as any, stubEmail), calls };
};

test('only owners and admins can list pending invitations', async () => {
  await assert.rejects(() => make('MEMBER').service.listInvitations('u-1', 'w-1'), ForbiddenException);
  const { service, calls } = make('ADMIN');
  await service.listInvitations('u-1', 'w-1');
  assert.equal(calls['inv.findMany']![0].where.acceptedAt, null);
});

test('an admin cannot revoke an invitation that grants the admin role', async () => {
  const { service } = make('ADMIN', { workspaceInvitation: { findFirst: async () => ({ id: 'i-1', role: 'ADMIN' }), delete: async () => ({}) } });
  await assert.rejects(() => service.revokeInvitation('u-1', 'w-1', 'i-1'), ForbiddenException);
});

test('revoking an unknown invitation returns not found', async () => {
  await assert.rejects(() => make('OWNER').service.revokeInvitation('u-1', 'w-1', 'missing'), NotFoundException);
});

test('the owner cannot leave, other members can', async () => {
  await assert.rejects(() => make('OWNER').service.leave('u-1', 'w-1'), BadRequestException);
  const { service, calls } = make('MEMBER');
  await service.leave('u-1', 'w-1');
  assert.deepEqual(calls['membership.delete']![0], { where: { id: 'm-1' } });
});

test('rename needs owner/admin and a valid name', async () => {
  await assert.rejects(() => make('VIEWER').service.rename('u-1', 'w-1', 'Fine'), ForbiddenException);
  await assert.rejects(() => make('ADMIN').service.rename('u-1', 'w-1', ' a '), BadRequestException);
  const { service, calls } = make('OWNER');
  await service.rename('u-1', 'w-1', '  New  ');
  assert.equal(calls['workspace.update']![0].data.name, 'New');
});

test('deleting a workspace is owner-only and requires the exact name', async () => {
  await assert.rejects(() => make('ADMIN').service.deleteWorkspace('u-1', 'w-1', 'Acme'), ForbiddenException);
  await assert.rejects(() => make('OWNER').service.deleteWorkspace('u-1', 'w-1', 'acme'), BadRequestException);
  const { service, calls } = make('OWNER');
  await service.deleteWorkspace('u-1', 'w-1', 'Acme');
  assert.equal(calls['workspace.delete']!.length, 1);
});
