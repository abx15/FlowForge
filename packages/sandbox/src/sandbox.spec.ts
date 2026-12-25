import test from 'node:test';
import assert from 'node:assert/strict';
import { executeSandboxedCode, SANDBOX_LIMITS } from './sandbox';

test('executes pure transform code and captures logs', async () => {
  const res = await executeSandboxedCode({
    code: 'console.log("processing", input.name); return { greeting: `Hello ${input.name}` };',
    input: { name: 'FlowForge' },
  });
  assert.equal(res.ok, true);
  assert.deepEqual(res.result, { greeting: 'Hello FlowForge' });
  assert.deepEqual(res.logs, ['[log] processing FlowForge']);
});

test('blocks access to Node process global', async () => {
  const res = await executeSandboxedCode({
    code: 'return typeof process;',
  });
  assert.equal(res.ok, true);
  assert.equal(res.result, 'undefined');
});

test('enforces execution timeout on infinite loops', async () => {
  const res = await executeSandboxedCode({
    code: 'while (true) {}',
    timeoutMs: 60,
  });
  assert.equal(res.ok, false);
  assert.match(res.error ?? '', /timed out/i);
});

test('clamps timeoutMs to sandbox limits', async () => {
  const res = await executeSandboxedCode({
    code: 'return 1 + 1;',
    timeoutMs: 999_999,
  });
  assert.equal(res.ok, true);
  assert.equal(res.result, 2);
  assert.ok(SANDBOX_LIMITS.maxTimeoutMs <= 5_000);
});

test('blocks filesystem and env access from sandbox globals', async () => {
  const res = await executeSandboxedCode({
    code: 'return [typeof require, typeof process, typeof globalThis.process, typeof fetch].join(",");',
  });
  assert.equal(res.ok, true);
  assert.equal(res.result, 'undefined,undefined,undefined,undefined');
});

test('cannot reach the host realm through constructors', async () => {
  process.env.SANDBOX_TEST_SECRET = 'leak';
  for (const code of [
    'return Object.constructor("return process.env.SANDBOX_TEST_SECRET")()',
    'return console.log.constructor("return process.env.SANDBOX_TEST_SECRET")()',
    'return input.constructor.constructor("return typeof process")()',
  ]) {
    const res = await executeSandboxedCode({ code });
    assert.notEqual(res.result, 'leak');
    assert.notEqual(res.result, 'object');
  }
});

test('enforces the memory limit', async () => {
  const res = await executeSandboxedCode({ code: 'const a = []; while (true) a.push("x".repeat(1e6));', timeoutMs: 5000 });
  assert.equal(res.ok, false);
});
