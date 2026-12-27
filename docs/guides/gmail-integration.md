# Gmail send workflow integration

The `gmail.message.send` node sends a plain-text email through the Gmail API using a stored OAuth refresh-token credential.

## Setup

1. Create a Google Cloud project and enable the Gmail API.
2. Configure an OAuth consent screen and create an OAuth client.
3. Complete an authorization flow that requests the `https://www.googleapis.com/auth/gmail.send` scope and obtains an offline refresh token.
4. In FlowForge → Workspace Settings → Credential Vault, create a credential with provider **Gmail OAuth JSON**. Paste JSON with `client_id`, `client_secret`, and `refresh_token`.
5. Add a **Send Gmail message** node and configure recipient, subject, and message body. Templates can interpolate workflow state.

The worker refreshes a short-lived access token for each send operation. OAuth secrets and access tokens remain server-side.

## Limits and validation

- Recipient must be a valid email address up to 254 characters.
- Subject must be 1–998 characters and cannot contain CR/LF header breaks.
- Plain-text body is limited to 50,000 characters.
- The node output contains Gmail message ID, thread ID, and recipient only.

## Delivery semantics

Sending email is an external side effect and is at-least-once. If Gmail accepts a message but the worker loses its lease before persisting the step result, a workflow retry may send a duplicate. Do not use this node for exactly-once delivery guarantees.
