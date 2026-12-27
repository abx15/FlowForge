# Schedules, Signed Webhooks & Credential Vault

FlowForge supports automated workflow triggering via timezone-aware cron schedules and cryptographically signed inbound webhooks, backed by an encrypted workspace credential vault.

## Cron Schedules

- Durable `WorkflowSchedule` records linked to published `ACTIVE` workflows.
- Cron expression and IANA timezone validation using `cron-parser` and `Intl.DateTimeFormat`.
- Transactional claiming of due occurrences guarded by unique `(scheduleId, scheduledFor)` constraints.
- Executions run against the immutable latest published `WorkflowVersion`; queue dispatch failures are recorded on `WorkflowScheduleRun`.
- In-process `SchedulerRunnerService` inside `apps/api` ticks every `SCHEDULER_INTERVAL_MS` (default 60s), dispatching due schedules and running bounded maintenance — no external cron needed.
- Protected `POST /api/v1/schedules/dispatch` endpoint authenticated via bearer `SCHEDULER_SECRET` remains available for manual or external scheduler triggers (e.g. GitHub Actions).
- Workflow editor UI for managing cron expressions, timezones, pause/enable, delete, and occurrence history.

## Signed Inbound Webhooks

- AES-256-GCM encrypted signing secrets (displayed once at creation, never returned by list APIs).
- Public ingress (`POST /api/v1/webhooks/:token`) verifies HMAC-SHA256 signatures over the **exact raw request body**.
- 5-minute timestamp freshness check (`X-FlowForge-Timestamp`) and `Idempotency-Key` deduplication.
- Persistent `WebhookDelivery` history, endpoint disable controls, and manual retry for terminal failed deliveries in the workflow editor.
- Delivery state machine: `RECEIVED → PROCESSING → DISPATCHED` (or `FAILED` after 10 failed dispatch attempts).
- The API scheduler retries `RECEIVED` deliveries and reclaims `PROCESSING` rows whose 2-minute lease expired.
- Execution creation, execution outbox creation, and webhook-delivery-to-execution linking happen in one PostgreSQL transaction. If the API crashes after the transaction, recovery resumes the linked execution instead of creating a duplicate.
- Idempotency-key retries can resume a previously received delivery; queue outages remain durable through the execution outbox.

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
| `SCHEDULER_SECRET` | API (& external callers) | Authenticates manual `POST /schedules/dispatch` calls |
| `SCHEDULER_INTERVAL_MS` | API | In-process scheduler tick interval (default `60000`) |
| `SCHEDULER_DISABLED` | API | Set `true` to disable the in-process scheduler |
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
  - `POST /api/v1/workflows/:workflowId/webhooks/:endpointId/deliveries/:deliveryId/retry` (workspace edit permission; only `FAILED` deliveries)
  - `POST /api/v1/webhooks/:token` (signed public ingress)
- **Credentials**:
  - `GET /api/v1/credentials`
  - `POST /api/v1/credentials`
  - `PATCH /api/v1/credentials/:id`
  - `DELETE /api/v1/credentials/:id` (`OWNER`/`ADMIN` only)

## Planned Enhancements

- OAuth credential lifecycle and additional outbound integration nodes (HTTP/email).
- Operator-facing delivery replay/retry controls from the UI for terminal `FAILED` deliveries.
- Integration tests covering timezone/DST edge cases and webhook replay protection.
