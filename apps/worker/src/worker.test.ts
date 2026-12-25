import test from 'node:test';
import assert from 'node:assert/strict';
import { isPublicAddress, performHttpRequest } from './http';
import { replayStep } from './replay';

test('blocks private and local addresses', async () => {
  for (const a of ['127.0.0.1', '10.1.2.3', '169.254.169.254', '192.168.0.1', '::1', '::ffff:127.0.0.1', 'fd00::1']) assert.equal(isPublicAddress(a), false, a);
  assert.equal(isPublicAddress('8.8.8.8'), true);
  for (const url of ['http://127.0.0.1', 'http://localhost', 'http://[::1]/', 'http://2130706433/']) {
    await assert.rejects(performHttpRequest({ url, method: 'GET', idempotencyKey: 't' }), /HTTP_BLOCKED/, url);
  }
});

test('replays succeeded steps without running them again', () => {
  const state: Record<string, unknown> = {};
  replayStep('a', 'ai.generate', {}, { outputKey: 'summary', text: 'hi' }, state);
  const { branch } = replayStep('c', 'logic.condition', {}, { passed: false }, state);
  assert.deepEqual(state, { summary: 'hi', 'condition:c': false });
  assert.equal(branch, false);
});
