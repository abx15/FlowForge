import { createHash } from 'node:crypto';

export type SlackMessageInput = {
  token: string;
  channel: string;
  text: string;
  clientMsgId: string;
};

export type SlackMessageResult = {
  channel: string;
  timestamp: string;
  messageId: string;
};

export async function sendSlackMessage(
  input: SlackMessageInput,
  fetcher: typeof fetch = fetch,
): Promise<SlackMessageResult> {
  if (!input.token.trim()) throw new Error('Slack credential is empty.');
  if (!input.channel.trim()) throw new Error('Slack message requires a channel.');
  if (!input.text.trim()) throw new Error('Slack message text cannot be empty.');

  const response = await fetcher('https://slack.com/api/chat.postMessage', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${input.token}`,
      'content-type': 'application/json; charset=utf-8',
    },
    body: JSON.stringify({
      channel: input.channel,
      text: input.text,
      client_msg_id: input.clientMsgId,
    }),
    signal: AbortSignal.timeout(20_000),
  });
  let result: any;
  try { result = await response.json(); }
  catch { throw new Error('Slack API returned an invalid response.'); }
  if (!response.ok || result?.ok !== true) {
    const reason = typeof result?.error === 'string' ? result.error : `HTTP ${response.status}`;
    throw new Error(`Slack message failed: ${reason}`);
  }
  if (typeof result.channel !== 'string' || typeof result.ts !== 'string') {
    throw new Error('Slack API response is missing message identifiers.');
  }
  return { channel: result.channel, timestamp: result.ts, messageId: input.clientMsgId };
}

/** Stable UUID-shaped client_msg_id reused across BullMQ retries for the same node execution. */
export function slackClientMessageId(executionId: string, nodeId: string) {
  const bytes = createHash('sha256').update(`flowforge-slack:${executionId}:${nodeId}`).digest().subarray(0, 16);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x50;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
