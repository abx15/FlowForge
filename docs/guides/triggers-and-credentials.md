# Schedules, Signed Webhooks & Credential Vault

FlowForge supports automated workflow triggering via timezone-aware cron schedules and cryptographically signed inbound webhooks, backed by an encrypted workspace credential vault.

## Cron Schedules

- Durable `WorkflowSchedule` records linked to published `ACTIVE` workflows.
- Cron expression and IANA timezone validation using `cron-parser` and `Intl.DateTimeFormat`.
- Transactional claiming of due occurrences guarded by unique `(scheduleId, scheduledFor)` constraints.
- Executions run against the immutable latest published `WorkflowVersion`; queue dispatch failures are recorded on `WorkflowScheduleRun`.
- Protected `POST /api/v1/schedules/dispatch` endpoint authenticated via bearer `SCHEDULER_SECRET` (called every 10 minutes by GitHub Actions on the free tier).
- Workflow editor UI for managing cron expressions, timezones, pause/enable, delete, and occurrence history.

## Signed Inbound Webhooks

- AES-256-GCM encrypted signing secrets (displayed once at creation, never returned by list APIs).
- Public ingress (`POST /api/v1/webhooks/:token`) verifies HMAC-SHA256 signatures over the **exact raw request body**.
- 5-minute timestamp freshness check (`X-FlowForge-Timestamp`) and `Idempotency-Key` deduplication.
- Persistent `WebhookDelivery` history and endpoint disable controls in the workflow editor.

### Webhook Signature Contract

For each `POST /api/v1/webhooks/:token` request, send:

- `X-FlowForge-Timestamp`: Unix timestamp in seconds (must be within ±5 minutes).
- `X-FlowForge-Signature`: `sha256=<hex HMAC-SHA256>`.
- `Idempotency-Key`: Unique request key (`8–200` characters).
- Raw JSON body (unchanged bytes).

The signed payload is `<timestamp>.<exact raw body>`:

```ts
import { createHmac } from 'node:crypto';

const timestamp = String(Math.floor(Date.now() / 1000));
const rawBody = Buffer.from(JSON.stringify({ event: 'order.created', orderId: 'ord_123' }));
const signature = createHmac('sha256', signingSecret)
  .update(timestamp)
  .update('.')
  .update(rawBody)
  .digest('hex');

// Headers:
// X-FlowForge-Timestamp: timestamp
// X-FlowForge-Signature: sha256=${signature}
// Idempotency-Key: <unique-id>
```

## Encrypted Credential Vault

- Workspace-scoped `WorkspaceCredential` records encrypted with AES-256-GCM.
- `OWNER`/`ADMIN`-only CRUD, masked list responses, and secret rotation without any read-back endpoint.
- Credential Vault settings UI at `/settings/credentials`.

## Required Environment Variables

| Variable | Where | Purpose |
|---|---|---|
| `SCHEDULER_SECRET` | API & GitHub Actions Secrets | Authenticates scheduled dispatch calls |
| `API_PUBLIC_URL` | API | Public base URL for generated webhook URLs |
| `CREDENTIAL_ENCRYPTION_KEY` | API & Worker | Encrypts/decrypts webhook secrets and credentials |

## API Summary

- **Schedules**:
  - `GET /api/v1/workflows/:workflowId/schedules`
  - `POST /api/v1/workflows/:workflowId/schedules`
  - `PATCH /api/v1/workflows/:workflowId/schedules/:scheduleId`
  - `DELETE /api/v1/workflows/:workflowId/schedules/:scheduleId`
  - `GET /api/v1/workflows/:workflowId/schedules/:scheduleId/runs`
  - `POST /api/v1/schedules/dispatch` (requires `SCHEDULER_SECRET`)
- **Webhooks**:
  - `GET /api/v1/workflows/:workflowId/webhooks`
  - `POST /api/v1/workflows/:workflowId/webhooks`
  - `DELETE /api/v1/workflows/:workflowId/webhooks/:endpointId`
  - `GET /api/v1/workflows/:workflowId/webhooks/:endpointId/deliveries`
  - `POST /api/v1/webhooks/:token` (signed public ingress)
- **Credentials**:
  - `GET /api/v1/credentials`
  - `POST /api/v1/credentials`
  - `PATCH /api/v1/credentials/:id`
  - `DELETE /api/v1/credentials/:id` (`OWNER`/`ADMIN` only)

## Planned Enhancements

- OAuth credential lifecycle and additional outbound integration nodes (HTTP/email).
- Delivery replay/retry controls from the UI.
- Integration tests covering timezone/DST edge cases and webhook replay protection.
