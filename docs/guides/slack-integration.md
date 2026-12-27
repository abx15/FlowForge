# Slack workflow integration

FlowForge supports a `slack.message.send` action node for posting workflow messages to a Slack channel.

## Setup

1. Create a Slack app/bot in the target workspace and grant it `chat:write`.
2. Install the bot in the workspace and invite it to the target channel.
3. In FlowForge, open Workspace Settings → Credential Vault and create a credential with provider **Slack Bot Token**. Store the bot token as the secret; it is encrypted at rest and never returned by list APIs.
4. Add a **Send Slack message** node, select the Slack credential, enter the channel name/ID, and write the message. Message templates support workflow state placeholders such as `{{orderId}}`.

## Delivery semantics

- The worker sends messages through Slack `chat.postMessage` using a stable UUID-shaped `client_msg_id` derived from execution ID and node ID. BullMQ retries therefore reuse the same client message ID.
- Slack's client message ID is a deduplication aid, not a guarantee of exactly-once external side effects. Workflow integrations remain at-least-once if the provider does not guarantee idempotency.
- The credential token is never included in step output or logs. The node output contains only channel, timestamp, and the client message ID.
- Slack API errors fail the node and are recorded as bounded error messages in the execution trace.

## Limits

- Channel field: up to 200 characters.
- Message text: up to 40,000 characters.
- Request timeout: 20 seconds.
