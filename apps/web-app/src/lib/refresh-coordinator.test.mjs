import test from 'node:test';
import assert from 'node:assert/strict';
import { createRefreshCoordinator } from './refresh-coordinator.ts';

const tokens = { accessToken: 'a2', refreshToken: 'r2' };

test('concurrent refreshes with the same token trigger a single upstream call', async () => {
  const c = createRefreshCoordinator();
  let calls = 0;
  const doRefresh = async () => { calls += 1; await new Promise((r) => setTimeout(r, 20)); return tokens; };
  const results = await Promise.all([c.refresh('r1', doRefresh), c.refresh('r1', doRefresh), c.refresh('r1', doRefresh)]);
  assert.equal(calls, 1);
  assert.deepEqual(results, [tokens, tokens, tokens]);
});

test('a request arriving shortly after reuses the rotated tokens', async () => {
  let t = 1_000;
  const c = createRefreshCoordinator(() => t);
  let calls = 0;
  const doRefresh = async () => { calls += 1; return tokens; };
  await c.refresh('r1', doRefresh);
  t += 5_000;
  assert.deepEqual(await c.refresh('r1', doRefresh), tokens);
  assert.equal(calls, 1);
});

test('the cached result expires after the reuse window', async () => {
  let t = 1_000;
  const c = createRefreshCoordinator(() => t);
  let calls = 0;
  const doRefresh = async () => { calls += 1; return tokens; };
  await c.refresh('r1', doRefresh);
  t += 25_000;
  await c.refresh('r1', doRefresh);
  assert.equal(calls, 2);
});

test('failures are not cached and thrown errors resolve to null', async () => {
  const c = createRefreshCoordinator();
  assert.equal(await c.refresh('r1', async () => null), null);
  assert.equal(await c.refresh('r1', async () => { throw new Error('boom'); }), null);
  assert.equal(c.size(), 0);
  assert.deepEqual(await c.refresh('r1', async () => tokens), tokens);
});

test('different refresh tokens never share a result', async () => {
  const c = createRefreshCoordinator();
  const a = await c.refresh('rA', async () => ({ accessToken: 'aA', refreshToken: 'rA2' }));
  const b = await c.refresh('rB', async () => ({ accessToken: 'aB', refreshToken: 'rB2' }));
  assert.notDeepEqual(a, b);
});
