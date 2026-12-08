import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';

function getCredentialKey() {
  const masterKey = process.env.CREDENTIAL_ENCRYPTION_KEY;
  if (!masterKey) throw new Error('CREDENTIAL_ENCRYPTION_KEY is required for the credential vault.');
  return scryptSync(masterKey, 'flowforge-workspace-credential-v1', 32);
}

export function encryptSecret(secret: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', getCredentialKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map((part) => part.toString('base64url')).join('.');
}

export function decryptSecret(value: string) {
  const [iv, tag, ciphertext] = value.split('.');
  if (!iv || !tag || !ciphertext) throw new Error('Stored credential is malformed.');
  const decipher = createDecipheriv('aes-256-gcm', getCredentialKey(), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64url')), decipher.final()]).toString('utf8');
}
