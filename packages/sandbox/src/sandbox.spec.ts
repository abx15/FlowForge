import test from 'node:test';
import assert from 'node:assert/strict';
import { executeSandboxedCode, SANDBOX_LIMITS } from './sandbox';

test('executes pure transform code and captures logs', () => {
  const res = executeSandboxedCode({
    code: 'console.log("processing", input.name); return { greeting: `Hello ${input.name}` };',
    input: { name: 'FlowForge' },
  });
  assert.equal(res.ok, true);
  assert.deepEqual(res.result, { greeting: 'Hello FlowForge' });
  assert.deepEqual(res.logs, ['[log] processing FlowForge']);
});

test('blocks access to Node process global', () => {
  const res = executeSandboxedCode({
    code: 'return typeof process;',
  });
  assert.equal(res.ok, true);
  assert.equal(res.result, 'undefined');
});

test('enforces execution timeout on infinite loops', () => {
  const res = executeSandboxedCode({
    code: 'while (true) {}',
    timeoutMs: 60,
  });
  assert.equal(res.ok, false);
  assert.match(res.error ?? '', /timed out/i);
});

test('clamps timeoutMs to sandbox limits', () => {
  const res = executeSandboxedCode({
    code: 'return 1 + 1;',
    timeoutMs: 999_999,
  });
  assert.equal(res.ok, true);
  assert.equal(res.result, 2);
  assert.ok(SANDBOX_LIMITS.maxTimeoutMs <= 5_000);
});

test('blocks filesystem and env access from sandbox globals', () => {
  const res = executeSandboxedCode({
    code: 'return [typeof require, typeof process, typeof globalThis.process, typeof fetch].join(",");',
  });
  assert.equal(res.ok, true);
  assert.equal(res.result, 'undefined,undefined,undefined,undefined');
});
