# Phase 3 — Execution runtime

## Scope

Phase 3 builds the durable execution lifecycle on top of the immutable workflow versions from Phase 2.

- Queue execution jobs through BullMQ with bounded retries and exponential backoff.
- Persist execution attempts and per-node step records in PostgreSQL.
- Record step input/output/error, order, status, and timestamps.
- Support cancellation before execution and cooperative cancellation between nodes.
- Expose workspace-scoped execution history, detail, and cancellation endpoints.
- Validate graph structure before runtime ordering and reject cycles, missing endpoints, duplicate node IDs, and oversized graphs.
- Keep the worker process independent from the API process; PostgreSQL remains the source of truth and Redis is only the queue/coordination layer.

## Current supported node operations

| Node type | Behavior |
|---|---|
| `trigger.manual` | Starts a manual execution |
| `data.set` | Writes a JSON value into execution state |
| `data.get` | Reads a value from execution state and optionally copies it to another key |
| `logic.condition` | Evaluates a safe, fixed set of comparisons and stores the boolean result |
| `output.log` | Adds a structured log entry to execution output |

No arbitrary JavaScript or user-provided code is evaluated in the worker.

## Runtime invariants

1. An execution always references a specific immutable `WorkflowVersion`.
2. Each attempt writes separate step history, so retries do not overwrite previous attempt records.
3. The API authorizes every history/detail/cancel request against the workspace boundary.
4. Cancellation is cooperative for active jobs; a running node is allowed to finish before the worker stops at the next step boundary.
5. Redis is not the durable record of execution status; PostgreSQL stores the execution and step history.
6. The worker refuses to start without `REDIS_URL`; the API execution queue does the same.

## Remaining Phase 3 work

- Add node-level timeouts when asynchronous integration nodes are introduced.
- Replace two-second detail-page polling with server-sent execution updates.
- Add end-to-end and concurrency tests against PostgreSQL and Redis.
- Add dead-letter/recovery handling for jobs whose Redis state is lost while the database remains queued/running.

Branch-aware routing and explicit skipped-step records are implemented. Execution-wide timeout budgets, cancellation checks, attempt-specific step records, and worker unit tests for graph ordering/condition routing are in place.

Phase 3 is not complete until those items are implemented and validated.
