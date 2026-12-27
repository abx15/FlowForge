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
