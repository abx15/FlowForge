import test from 'node:test';
import assert from 'node:assert/strict';
import { sendGmailMessage } from './integrations/gmail';

const credentialJson = JSON.stringify({ client_id: 'client-id', client_secret: 'client-secret', refresh_token: 'refresh-secret' });

test('refreshes OAuth credentials and sends a MIME message through Gmail API', async () => {
  const requests: any[] = [];
  const result = await sendGmailMessage({
    credentialJson, to: 'ops@example.com', subject: 'Workflow completed', body: 'Hello\nYour workflow is complete.',
  }, async (url, init) => {
    requests.push({ url: String(url), init });
    if (requests.length === 1) return new Response(JSON.stringify({ access_token: 'short-lived-token' }), { status: 200 });
    return new Response(JSON.stringify({ id: 'gmail-message-1', threadId: 'thread-1' }), { status: 200 });
  });
  assert.equal(requests[0].url, 'https://oauth2.googleapis.com/token');
  assert.equal(requests[1].url, 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
  assert.equal(requests[1].init.headers.authorization, 'Bearer short-lived-token');
  const raw = JSON.parse(requests[1].init.body).raw;
  const mime = Buffer.from(raw, 'base64url').toString('utf8');
  assert.match(mime, /To: ops@example.com/);
  assert.match(mime, /Subject: Workflow completed/);
  assert.match(mime, /Your workflow is complete\./);
  assert.deepEqual(result, { messageId: 'gmail-message-1', threadId: 'thread-1', recipient: 'ops@example.com' });
  assert.equal(JSON.stringify(result).includes('short-lived-token'), false);
});

test('rejects recipient and subject header injection before sending', async () => {
  await assert.rejects(() => sendGmailMessage({ credentialJson, to: 'bad recipient', subject: 'Hi', body: 'hello' }), /recipient address is invalid/);
  await assert.rejects(() => sendGmailMessage({ credentialJson, to: 'ops@example.com', subject: 'Hi\r\nBcc: attacker@example.com', body: 'hello' }), /line break/);
});
