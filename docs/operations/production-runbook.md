# Production deployment runbook

## Canonical service topology

- Vercel hosts the user app and admin panel.
- Render hosts `flowforge-api` and `flowforge-worker` as separate Node web services.
- Neon PostgreSQL is the durable system of record.
- Redis is the BullMQ transport and coordination layer. It must use `maxmemory-policy=noeviction`.
- The API and worker must deploy from the same Git commit on the `main` branch. The worker build must not reference the removed `@flowforge/cron` package; scheduling runs inside the API.

The repository-root `render.yaml` is the canonical Blueprint. Do not maintain a second independent Render service definition.

## Existing Render service settings

For the existing services, verify these settings in the Render Dashboard before applying changes:

| Setting | API | Worker |
|---|---|---|
| Service type | Web Service | Web Service |
| Branch | `main` | `main` |
| Runtime | Node | Node |
| Build command | `npm install -g pnpm@10.26.1 && pnpm install --no-frozen-lockfile && pnpm --filter @flowforge/database generate && pnpm --filter @flowforge/api build` | `npm install -g pnpm@10.26.1 && pnpm install --no-frozen-lockfile && pnpm --filter @flowforge/database generate && pnpm --filter @flowforge/worker build` |
| Start command | `pnpm --filter @flowforge/api start:prod` | `pnpm --filter @flowforge/worker start:prod` |
| Health check | `/health/ready` | `/health` |

Do not change the worker branch until this PR has been reviewed and merged. The worker currently runs an older branch; switching it to `main` is a production deployment and should be done as a coordinated API/worker rollout.

## Required environment variables

API: `DATABASE_URL`, `DIRECT_URL`, `REDIS_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CREDENTIAL_ENCRYPTION_KEY`, `WEB_APP_URL`, `ADMIN_APP_URL`, `API_PUBLIC_URL`. Configure mail variables and `SCHEDULER_SECRET` if those features are enabled.

Worker: `DATABASE_URL`, `DIRECT_URL`, `REDIS_URL`, `CREDENTIAL_ENCRYPTION_KEY`, `WORKER_CONCURRENCY`, `EXECUTION_TIMEOUT_MS`.

Use the exact same database and Redis instances for API and worker. Never commit secret values or copy them into CI logs.

## Redis queue safety

BullMQ requires Redis not to evict queue keys. Configure the Redis instance with:

```text
maxmemory-policy noeviction
```

Do not use `allkeys_lru` or another eviction policy for the queue database. If application caching needs eviction, isolate it from the BullMQ Redis instance. Monitor memory and provision enough headroom; `noeviction` turns memory pressure into visible write errors rather than silently evicting queue state.

This repository Blueprint deliberately accepts `REDIS_URL` as a manually managed secret instead of creating a second Redis database or silently switching the production queue to a new instance.

## Observed live Redis configuration (2026-12-27)

The connected Render workspace currently has a Key Value service named `flowforge-redis` on the Free plan with `maxmemoryPolicy=allkeys_lru` and `persistenceMode=off`. This does **not** meet BullMQ's recommended queue configuration. Treat this as a production reliability blocker, not as a documentation-only setting.

The available Render connection can inspect this Key Value service but cannot update its eviction policy in place. Do not simply change the API/worker `REDIS_URL` to a newly created Redis instance: queued jobs and locks in the old instance would not be migrated. Plan a controlled queue cutover:

1. Pause new workflow triggers/schedules and wait for active executions to finish; inspect queued, active, delayed and failed jobs.
2. Provision a replacement Redis instance configured with `noeviction` (and persistence if supported by the selected plan/provider).
3. Update API and worker `REDIS_URL` to the same replacement instance in one coordinated maintenance window.
4. Deploy/restart both services, verify readiness and worker connectivity, then run a test workflow.
5. Keep the old Redis instance temporarily for rollback only after confirming no jobs are still being processed from it; delete it only after the rollback window.

Do not perform this cutover until queue-drain status and replacement capacity are verified. The current Free Key Value instance is non-persistent, so it should be treated as best-effort queue infrastructure rather than durable storage.

## Rollout checklist

1. Merge the infrastructure PR after CI passes.
2. In Render, update the worker branch to `main`; remove the obsolete `@flowforge/cron build` segment and use the worker build command above.
3. Set API health check to `/health/ready` and worker health check to `/health`.
4. Confirm both services use the same `DATABASE_URL`, `DIRECT_URL`, and `REDIS_URL`; verify Redis reports `noeviction`.
5. Deploy API and worker from the same main commit. Confirm both deploys are live before testing.
6. Check `/health/ready` and worker `/health`; then run one manual workflow and one scheduled workflow and confirm execution/step records update.
7. Inspect Render logs for worker startup, Redis connection errors, stalled jobs, and repeated retries.

## Free-tier expectations

Render Free web services can sleep when idle and cold-start on the next request. The scheduled GitHub Actions pings are best-effort availability workarounds, not an uptime guarantee. Do not interpret a successful health ping as proof that a workflow completed; verify the execution record and worker logs.


## Queue and worker liveness telemetry

- The worker publishes `flowforge:worker:heartbeat` to Redis every 15 seconds with a 60-second TTL.
- The API system-health endpoint checks Redis connectivity, reads the heartbeat age, and reports BullMQ waiting, active, failed, and delayed counts.
- The Superadmin System Health panel displays Redis status and worker heartbeat status alongside PostgreSQL and API status.
- A stale worker heartbeat means no worker heartbeat has been observed in the last 60 seconds; it is a liveness signal, not proof of a failed job. Inspect worker logs and execution records before taking recovery action.
- If Redis is unavailable, queue counts are reported as unavailable and overall system health becomes degraded.
