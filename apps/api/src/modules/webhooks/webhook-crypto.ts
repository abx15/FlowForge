import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export const hashWebhookToken = (token: string) => createHash('sha256').update(token).digest('hex');

function encryptionKey() {
  const masterKey = process.env.CREDENTIAL_ENCRYPTION_KEY;
  if (!masterKey) throw new Error('CREDENTIAL_ENCRYPTION_KEY is required to manage webhook signing secrets.');
  return scryptSync(masterKey, 'flowforge-webhook-signing-secret-v1', 32);
}

export function encryptWebhookSecret(secret: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, encrypted].map((part) => part.toString('base64url')).join('.');
}

export function decryptWebhookSecret(value: string) {
  const [ivValue, tagValue, encryptedValue] = value.split('.');
  if (!ivValue || !tagValue || !encryptedValue) throw new Error('Stored webhook signing secret is malformed.');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(ivValue, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagValue, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(encryptedValue, 'base64url')), decipher.final()]).toString('utf8');
}

export function verifyWebhookSignature(secret: string, timestamp: string, rawBody: Buffer, signature: string) {
  const expectedTimestamp = Number(timestamp);
  if (!Number.isInteger(expectedTimestamp) || Math.abs(Math.floor(Date.now() / 1000) - expectedTimestamp) > 300) {
    return false;
  }
  const expected = createHmac('sha256', secret).update(timestamp).update('.').update(rawBody).digest();
  const providedHex = signature.replace(/^sha256=/i, '');
  if (!/^[a-f0-9]{64}$/i.test(providedHex)) return false;
  const provided = Buffer.from(providedHex, 'hex');
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}
