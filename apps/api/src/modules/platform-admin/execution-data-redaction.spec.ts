import test from 'node:test';
import assert from 'node:assert/strict';
import { redactExecutionData } from './execution-data-redaction';

test('redacts credential-like keys recursively without altering safe fields', () => {
  assert.deepEqual(
    redactExecutionData({
      status: 'FAILED',
      input: { prompt: 'hello', apiKey: 'sk-secret', nested: { access_token: 'secret', count: 2 } },
    }),
    {
      status: 'FAILED',
      input: { prompt: 'hello', apiKey: '[REDACTED]', nested: { access_token: '[REDACTED]', count: 2 } },
    },
  );
});

test('bounds large strings, arrays, object keys, and nesting depth', () => {
  const long = 'x'.repeat(4_500);
  const result = redactExecutionData({ long, list: Array.from({ length: 120 }, (_, i) => i) }) as any;
  assert.ok(result.long.endsWith('[TRUNCATED]'));
  assert.equal(result.list.length, 100);
  let nested: any = { value: true };
  for (let i = 0; i < 10; i++) nested = { child: nested };
  assert.equal((redactExecutionData(nested) as any).child.child.child.child.child.child.child.child.child, '[TRUNCATED]');
});
