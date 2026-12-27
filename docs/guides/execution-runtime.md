# Execution Runtime

FlowForge runs published workflow versions asynchronously via a BullMQ worker process while keeping PostgreSQL as the durable source of truth.

## Runtime Architecture

- Transactional PostgreSQL outbox: execution creation and dispatch intent commit atomically before Redis is contacted.
- Durable BullMQ execution queue with bounded retries and exponential backoff.
- Outbox publisher retries transient Redis failures with capped exponential backoff and moves exhausted events to a DEAD state after 12 attempts.
- Deterministic BullMQ job IDs (execution IDs) make the publish-after-crash window safe to replay while the queue job still exists.
- Persistent `Execution` and `ExecutionStep` records in PostgreSQL (separate records per retry attempt).
- Step-level input, output, error, order, status, and timestamps.
- Branch-aware condition routing with explicit skipped-step records.
- Execution-wide timeout budgets and cooperative cancellation between steps.
- Workspace-scoped execution history, detail, and cancellation endpoints.
- Pre-execution graph validation (cycles, dangling edges, duplicate IDs, oversized graphs).
- Shared DAG utilities in `@flowforge/workflow-engine` with unit tests in both `packages/workflow-engine` and `apps/worker`.

## Supported Node Operations

| Node Type | Behavior |
|---|---|
| `trigger.manual` | Starts a manual execution |
| `data.set` | Writes a JSON value into execution state |
| `data.get` | Reads a value from execution state and optionally copies it to another key |
| `logic.condition` | Evaluates safe comparisons (`exists`, `equals`, `not_equals`, `contains`, `greater_than`, `less_than`) |
| `output.log` | Appends a structured log entry to execution output |
| `ai.generate` | Executes an OpenAI completion with workspace credentials and token metering |
| `code.run` | Executes constrained code in an isolated QuickJS WebAssembly runtime via `@flowforge/sandbox` inside the worker |

## Runtime Invariants

1. Every execution pins to one immutable `WorkflowVersion`.
2. Each retry attempt writes separate `ExecutionStep` records so history is never overwritten.
3. Every history/detail/cancel request is authorized against the workspace boundary.
4. Cancellation is cooperative for running jobs (halts cleanly at the next step boundary).
5. PostgreSQL is the durable record; Redis is only queue transport and coordination.
6. `apps/worker` and the API queue refuse to start without `REDIS_URL`.
7. PostgreSQL outbox rows are the durable dispatch intent; the API scheduler republishes due PENDING rows in bounded batches.
8. The scheduler reconciles older QUEUED executions against BullMQ; if a PUBLISHED outbox event has no corresponding queue job, it is returned to PENDING and safely republished.
9. Reconciliation never duplicates RUNNING executions and applies a minimum 90-second age threshold before considering a queued job missing.
10. BullMQ stalled-job detection is enabled; jobs that lose their worker lock can be reclaimed up to the configured stalled limit.

## Planned Enhancements

- Replace 2-second detail-page polling with Server-Sent Events (SSE) for realtime updates.
- Add end-to-end and concurrency tests against live PostgreSQL and Redis.
- Add operator-facing dead-letter inspection and controlled replay tooling.
- Add recovery policy for RUNNING executions orphaned by prolonged worker loss, with lease/heartbeat evidence before any requeue.
- Expand node-level timeout controls for future async integration nodes.


## Dead-letter operations

- Outbox events move to `DEAD` after the configured dispatch-attempt limit; their executions are marked `FAILED` with `OUTBOX_DISPATCH_EXHAUSTED`.
- SUPERADMIN-only endpoints expose dead-letter records at `GET /api/v1/platform/admin/executions/dead-letter` and allow an explicit replay at `POST /api/v1/platform/admin/executions/dead-letter/:id/replay`.
- Replay is transactional: it claims only a `DEAD` event whose execution failed specifically from outbox dispatch exhaustion, resets its retry metadata, restores the execution to `QUEUED`, and writes an `EXECUTION_OUTBOX_REPLAYED` audit record.
- Queue publication happens after the database transaction. If Redis is unavailable, the durable `PENDING` event remains eligible for scheduler retry; deterministic execution job IDs make repeated publication safe.
- The audit enum addition is included as a Prisma migration and must be deployed through the normal migration pipeline before the new endpoint is used.


## Execution trace inspection

- SUPERADMIN, PLATFORM_ADMIN, and ANALYST can read a workflow execution trace through `GET /api/v1/platform/admin/executions/:id/trace`.
- The response includes workflow/workspace context and ordered step records across attempts, including step status, timestamps, output, and error details.
- Credential-like fields (passwords, secrets, tokens, authorization headers, API keys, credentials, cookies, and private keys) are redacted recursively before returning JSON payloads. String, array, object-key, and nesting limits bound response size.
- The Superadmin execution monitor exposes a trace inspector that refreshes while open. This is polling, not a WebSocket stream; the worker does not send sensitive payloads to the browser directly.
