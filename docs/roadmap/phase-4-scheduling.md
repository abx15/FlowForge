# Phase 4 — Workflow schedules

## Implemented in this development branch

- Durable schedule records linked to a workflow.
- Cron expression and IANA timezone validation using `cron-parser` and `Intl.DateTimeFormat`.
- Schedule create/list/update/delete APIs scoped to workspace membership and write permissions.
- Schedules can only be created for published ACTIVE workflows.
- Each due occurrence is claimed transactionally and protected by a unique `(scheduleId, scheduledFor)` key.
- Dispatch creates executions from the immutable latest published workflow version.
- Failed queue dispatches are recorded against the schedule occurrence.
- A protected `POST /api/v1/schedules/dispatch` endpoint accepts a bearer `SCHEDULER_SECRET`.
- GitHub Actions scheduled operations can call the dispatch endpoint every ten minutes, keeping the scheduler within the free-tier architecture.
- Workflow editor includes a schedule management panel for cron expression, timezone, enable/pause, delete, and occurrence history.
- Workflow editor includes signed webhook creation, one-time credential display, endpoint disabling, and delivery history.
- Signed inbound webhook endpoints with AES-256-GCM encrypted signing secrets, HMAC-SHA256 signatures, five-minute timestamp freshness, and idempotency keys.
- Webhook delivery records and workspace-scoped endpoint/delivery management APIs.
- Public ingress uses the exact raw request body for signature verification; arbitrary unsigned requests are rejected.
- Workspace credential vault with AES-256-GCM encrypted API secrets, owner/admin-only CRUD, masked list responses, and secret rotation without a read-back endpoint.
- Credential vault UI supports adding, rotating, and deleting provider credentials.

## Required configuration before schedule dispatch can run

Set the same high-entropy `SCHEDULER_SECRET` value in:
1. Render API environment variable `SCHEDULER_SECRET`.
2. GitHub repository Actions secret `SCHEDULER_SECRET`.

For webhook endpoint creation and the credential vault, configure `API_PUBLIC_URL` to the public API origin and keep `CREDENTIAL_ENCRYPTION_KEY` available to the API. Webhook signing secrets and provider credentials are encrypted at rest and never returned by list APIs.

Do not put secrets in source code or commit them. Until both scheduler-secret values are configured, the GitHub Actions schedule step intentionally skips dispatch.

## Webhook signature contract

Create a webhook endpoint through the authenticated workflow API. The response returns the webhook URL and signing secret once; store the signing secret securely. The database stores only an encrypted copy of the secret, and list APIs never return it.

For each POST request, send:
- `X-FlowForge-Timestamp`: Unix timestamp in seconds.
- `X-FlowForge-Signature`: `sha256=<hex HMAC-SHA256>`.
- `Idempotency-Key`: unique request key (8–200 characters).
- JSON request body.

The HMAC input is the UTF-8 timestamp, a literal dot, then the exact raw HTTP request body. Timestamps older/newer than five minutes are rejected. Reusing an idempotency key returns the original delivery rather than creating another execution.

Node.js signing example:

```ts
import { createHmac } from 'node:crypto';

const timestamp = String(Math.floor(Date.now() / 1000));
const rawBody = Buffer.from(JSON.stringify({ event: 'order.created', orderId: 'ord_123' }));
const signature = createHmac('sha256', signingSecret)
  .update(timestamp).update('.').update(rawBody).digest('hex');

// Send rawBody unchanged with:
// X-FlowForge-Timestamp: timestamp
// X-FlowForge-Signature: sha256=signature
// Idempotency-Key: a unique request ID
```

## API

- `GET /api/v1/workflows/:workflowId/webhooks`
- `POST /api/v1/workflows/:workflowId/webhooks`
- `DELETE /api/v1/workflows/:workflowId/webhooks/:endpointId` (disables endpoint)
- `GET /api/v1/workflows/:workflowId/webhooks/:endpointId/deliveries`
- `POST /api/v1/webhooks/:token` (signed public ingress)
- `GET /api/v1/workflows/:workflowId/schedules`
- `GET /api/v1/credentials`
- `POST /api/v1/credentials`
- `PATCH /api/v1/credentials/:id`
- `DELETE /api/v1/credentials/:id` (workspace owner/admin only)
- `POST /api/v1/workflows/:workflowId/schedules`
- `PATCH /api/v1/workflows/:workflowId/schedules/:scheduleId`
- `DELETE /api/v1/workflows/:workflowId/schedules/:scheduleId`
- `GET /api/v1/workflows/:workflowId/schedules/:scheduleId/runs`
- `POST /api/v1/schedules/dispatch` (scheduler secret required)

## Remaining Phase 4 work

- Add schedule editor UI and per-occurrence execution detail links.
- Add signed inbound webhook endpoints with replay protection and idempotency.
- Add credential vault/OAuth lifecycle and integration nodes.
- Add delivery retry/replay controls and integration tests for timezone/DST edge cases.
