# Architecture

FlowForge is organized as a modular monorepo that separates tenant UIs, platform administration, API ingress, asynchronous execution, scheduling, and sandboxed code evaluation.

## System Topology

```mermaid
flowchart TB
  subgraph Frontends["Frontends (Vercel)"]
    Web["apps/web-app\nUser Workspace & Editor"]
    Admin["apps/admin-panel\nPlatform Control Room"]
  end
  subgraph Backend["Backend Services (Render / Node)"]
    API["apps/api\nNestJS REST API"]
    Worker["apps/worker\nBullMQ Execution Consumer"]
    Scheduler["In-Process Scheduler\n(apps/api)"]
    Sandbox["packages/sandbox\nIsolated code runtime"]
  end
  subgraph Data["Data & Coordination"]
    PG[("Neon PostgreSQL")]
    Redis[("Redis\nBullMQ queues, locks, coordination")]
  end
  Web --> API
  Admin --> API
  API --> PG
  API --> Redis
  Worker --> Redis
  Worker --> PG
  Worker --> Sandbox
  Scheduler --> PG
  Scheduler --> Redis
```

## Service boundaries

| Service | Responsibility |
|---|---|
| `apps/web-app` | User authentication, workspace dashboard, visual workflow editor, templates, execution views, credentials and team settings |
| `apps/admin-panel` | Independent Super Admin, Platform Admin, Analyst and Support Agent dashboards |
| `apps/api` | Identity, sessions, RBAC, workflow CRUD, schedules, webhook ingress, credentials, AI usage and support APIs |
| `apps/worker` | Consumes BullMQ jobs, executes immutable workflow versions, records per-step attempts and resolves credentials server-side |
| `packages/sandbox` | Isolated execution of user-supplied code inside the worker |
| `packages/database` | Prisma schema, migrations and shared database client |
| `packages/workflow-engine` | DAG ordering, condition evaluation and template interpolation |

## Execution invariants

1. PostgreSQL is the durable source of truth; Redis is queue transport and coordination.
2. Published workflow versions are immutable; every execution is pinned to one exact version.
3. API and worker must run compatible code from the same `main` commit.
4. BullMQ Redis must use `maxmemory-policy=noeviction`; do not share its eviction domain with cache workloads.
5. User-supplied code runs only in the sandbox package inside the worker.
6. Provider credentials are decrypted only in trusted backend paths and must never be logged or returned to browsers.

## Health checks

- API liveness: `GET /health`.
- API readiness: `GET /health/ready` (checks PostgreSQL and Redis).
- Worker readiness: `GET /health` (checks the Redis connection).

## Deployment

The repository-root [Render Blueprint](../../render.yaml) is the single canonical Render service definition. Operational settings, environment variables, rollout order and verification steps are documented in the [production runbook](../operations/production-runbook.md).
