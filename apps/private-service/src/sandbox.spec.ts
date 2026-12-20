import test from 'node:test';
import assert from 'node:assert/strict';
import { executeSandboxedCode, isCodeExecutionAllowed } from './sandbox';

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


test('disables Node vm code execution in production', () => {
  assert.equal(isCodeExecutionAllowed('production'), false);
  assert.equal(isCodeExecutionAllowed('development'), true);
  assert.equal(isCodeExecutionAllowed('test'), true);
});
