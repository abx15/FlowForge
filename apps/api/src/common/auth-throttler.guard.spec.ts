import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildThrottleKey } from './auth-throttler.guard';

test('auth routes are keyed by ip and normalised email', () => {
  const a = buildThrottleKey({ ip: '1.1.1.1', originalUrl: '/api/v1/auth/login', body: { email: ' A@X.com ' } });
  const b = buildThrottleKey({ ip: '1.1.1.1', originalUrl: '/api/v1/auth/login', body: { email: 'b@x.com' } });
  assert.equal(a, '1.1.1.1|a@x.com');
  assert.notEqual(a, b);
});

test('same account from same ip shares a bucket regardless of email casing', () => {
  const a = buildThrottleKey({ ip: '2.2.2.2', originalUrl: '/api/v1/auth/login', body: { email: 'User@X.com' } });
  const b = buildThrottleKey({ ip: '2.2.2.2', originalUrl: '/api/v1/auth/login', body: { email: 'user@x.com' } });
  assert.equal(a, b);
});

test('non-auth routes and missing emails fall back to ip', () => {
  assert.equal(buildThrottleKey({ ip: '3.3.3.3', originalUrl: '/api/v1/workflows', body: { email: 'a@x.com' } }), '3.3.3.3');
  assert.equal(buildThrottleKey({ ip: '3.3.3.3', originalUrl: '/api/v1/auth/login', body: {} }), '3.3.3.3');
  assert.equal(buildThrottleKey({ originalUrl: '/x' }), 'unknown');
});
