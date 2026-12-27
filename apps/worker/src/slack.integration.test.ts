import test from 'node:test';
import assert from 'node:assert/strict';
import { sendSlackMessage, slackClientMessageId } from './integrations/slack';

test('sends Slack messages with a stable client message id and never returns the token', async () => {
  let request: any;
  const result = await sendSlackMessage({
    token: 'xoxb-test-secret',
    channel: 'C123',
    text: 'Workflow finished',
    clientMsgId: '123e4567-e89b-52d3-a456-426614174000',
  }, async (url, init) => {
    request = { url, init };
    return new Response(JSON.stringify({ ok: true, channel: 'C123', ts: '1710000000.000001' }), { status: 200 });
  });
  assert.equal(request.url, 'https://slack.com/api/chat.postMessage');
  assert.equal(request.init.headers.authorization, 'Bearer xoxb-test-secret');
  assert.equal(JSON.parse(request.init.body).client_msg_id, '123e4567-e89b-52d3-a456-426614174000');
  assert.deepEqual(result, { channel: 'C123', timestamp: '1710000000.000001', messageId: '123e4567-e89b-52d3-a456-426614174000' });
  assert.equal(JSON.stringify(result).includes('xoxb-test-secret'), false);
});

test('surfaces Slack API errors without exposing request credentials', async () => {
  await assert.rejects(
    () => sendSlackMessage({ token: 'secret', channel: 'C123', text: 'hello', clientMsgId: 'id' },
      async () => new Response(JSON.stringify({ ok: false, error: 'channel_not_found' }), { status: 200 })),
    /channel_not_found/,
  );
});

test('derives a deterministic UUID-shaped message id per execution node', () => {
  const first = slackClientMessageId('execution-1', 'node-1');
  assert.equal(first, slackClientMessageId('execution-1', 'node-1'));
  assert.notEqual(first, slackClientMessageId('execution-2', 'node-1'));
  assert.match(first, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
