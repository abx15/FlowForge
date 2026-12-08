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
- Workflow editor includes a schedule management panel for cron expression, timezone, enable/pause, and delete operations.

## Required configuration before schedule dispatch can run

Set the same high-entropy `SCHEDULER_SECRET` value in:
1. Render API environment variable `SCHEDULER_SECRET`.
2. GitHub repository Actions secret `SCHEDULER_SECRET`.

Do not put the secret in source code or commit it. Until both values are configured, the GitHub Actions schedule step intentionally skips dispatch.

## API

- `GET /api/v1/workflows/:workflowId/schedules`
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
