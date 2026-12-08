import test from 'node:test';
import assert from 'node:assert/strict';
import { encryptCredentialSecret, decryptCredentialSecret } from './credential-crypto';

test('credential vault encrypts and decrypts secrets without storing plaintext', () => {
  process.env.CREDENTIAL_ENCRYPTION_KEY = 'test-only-master-key-for-flowforge-vault';
  const secret = 'sk-test-never-store-in-plaintext';
  const ciphertext = encryptCredentialSecret(secret);
  assert.notEqual(ciphertext, secret);
  assert.equal(ciphertext.includes(secret), false);
  assert.equal(decryptCredentialSecret(ciphertext), secret);
});

test('credential vault rejects malformed ciphertext', () => {
  process.env.CREDENTIAL_ENCRYPTION_KEY = 'test-only-master-key-for-flowforge-vault';
  assert.throws(() => decryptCredentialSecret('broken-value'));
});
