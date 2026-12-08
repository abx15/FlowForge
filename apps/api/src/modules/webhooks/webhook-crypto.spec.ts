import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { decryptWebhookSecret, encryptWebhookSecret, verifyWebhookSignature } from './webhook-crypto';

test('encrypts and decrypts webhook signing secrets', () => {
  process.env.CREDENTIAL_ENCRYPTION_KEY = 'test-only-master-key-for-flowforge-webhooks';
  const secret = randomBytes(32).toString('base64url');
  const encrypted = encryptWebhookSecret(secret);
  assert.notEqual(encrypted, secret);
  assert.equal(decryptWebhookSecret(encrypted), secret);
});

test('verifies HMAC signatures over timestamp and exact raw body', () => {
  const secret = 'webhook-test-secret';
  const timestamp = String(Math.floor(Date.now() / 1000));
  const body = Buffer.from(JSON.stringify({ event: 'invoice.created', amount: 125 }));
  const signature = createHmac('sha256', secret).update(timestamp).update('.').update(body).digest('hex');
  assert.equal(verifyWebhookSignature(secret, timestamp, body, `sha256=${signature}`), true);
  assert.equal(verifyWebhookSignature(secret, timestamp, Buffer.from('{}'), `sha256=${signature}`), false);
});

test('rejects stale timestamps and malformed signatures', () => {
  const secret = 'webhook-test-secret';
  const body = Buffer.from('{}');
  const stale = String(Math.floor(Date.now() / 1000) - 600);
  const signature = createHmac('sha256', secret).update(stale).update('.').update(body).digest('hex');
  assert.equal(verifyWebhookSignature(secret, stale, body, signature), false);
  assert.equal(verifyWebhookSignature(secret, String(Math.floor(Date.now() / 1000)), body, 'nope'), false);
});
