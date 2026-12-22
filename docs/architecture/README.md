# Architecture

FlowForge is organized as a modular monorepo that separates tenant UIs, platform administration, API ingress, asynchronous execution, scheduling, and sandboxed code evaluation.

## System Topology

```mermaid
flowchart TB
  subgraph Frontends["Frontends (Vercel)"]
    Web["apps/web-app\nUser Workspace & Editor (:3000)"]
    Admin["apps/admin-panel\nPlatform Control Room (:3001)"]
  end

  subgraph Backend["Backend Services (Render / Node 22)"]
    API["apps/api\nNestJS 12 REST API (:4000)"]
    Worker["apps/worker\nBullMQ Execution Consumer"]
    Scheduler["In-Process Scheduler\n(apps/api)"]
    Sandbox["packages/sandbox\nIsolated VM Sandbox"]
  end

  subgraph Data["Data & Coordination"]
    PG[("PostgreSQL\nSource of Truth")]
    Redis[("Redis\nQueues, Locks, Rate Limits, Response Cache")]
  end

  Web -->|"/api/proxy/*"| API
  Admin -->|"/api/proxy/*"| API
  API --> PG
  API --> Redis
  Worker -->|"code.run"| Sandbox
  Worker --> Redis
  Worker --> PG
  Scheduler --> PG
  Scheduler --> Redis
```

## Service Boundaries

| Service | Responsibility | Notes |
|---|---|---|
| `apps/web-app` | User authentication, dashboard, React Flow editor, templates, execution views, credential/team/usage settings | Next.js 16 (App Router) with same-origin API proxy and HttpOnly cookies |
| `apps/admin-panel` | Enterprise console with four independent role dashboards: Super Admin Control Center, Platform Admin Operations, Analyst BI, Support Agent Helpdesk | Separate Next.js 16 app with its own cookie names, role-guarded routes, and API proxy |
| `apps/api` | Identity, sessions, workspace/platform RBAC, workflow CRUD & validation, schedules, webhook ingress, credentials, AI usage | NestJS 12; never runs long-running nodes inside request handlers |
| `apps/worker` | Consumes BullMQ jobs, executes immutable workflow versions, records per-step attempts, decrypts credentials server-side | Independent process; refuses to start without `REDIS_URL` |
| `apps/api` (scheduler) | In-process `SchedulerRunnerService` evaluates due schedules and runs bounded maintenance every `SCHEDULER_INTERVAL_MS` (default 60s) | `POST /api/v1/schedules/dispatch` (Bearer `SCHEDULER_SECRET`) forces an immediate tick |
| `packages/sandbox` | Executes constrained JavaScript transform snippets in an isolated V8 VM context inside the worker | Shared package; no Node globals, payload caps, timeouts |
| `packages/database` | Prisma schema (`6.19.3`), migrations, and exported client | Shared by API and worker |
| `packages/workflow-engine` | DAG topological ordering, condition evaluation, and `{{key}}` template interpolation | Pure TypeScript shared package |

## Execution Lifecycle

```mermaid
sequenceDiagram
  participant T as Trigger (Manual / Cron / Webhook)
  participant A as apps/api
  participant P as PostgreSQL
  participant R as Redis (BullMQ)
  participant W as apps/worker

  T->>A: Request / signed event
  A->>A: Validate payload & workspace access
  A->>P: Resolve immutable published WorkflowVersion
  A->>P: Create Execution record (QUEUED)
  A->>R: Enqueue execution job
  R->>W: Deliver job
  W->>P: Verify cancellation status & load graph
  loop Each topological node (branch-aware)
    W->>P: Persist ExecutionStep (attempt, input, output, status)
  end
  W->>P: Finalize Execution status & timestamps
```

## Core Data Model

The Prisma schema (`packages/database/prisma/schema.prisma`) groups tables into five domains:

- **Identity & Sessions**: `User`, `RefreshSession`, `EmailVerificationToken`, `PasswordResetToken` (`PlatformRole` enum)
- **Workspaces & RBAC**: `Workspace`, `Membership`, `WorkspaceInvitation` (`WorkspaceRole` enum)
- **Workflows**: `Workflow`, `WorkflowVersion` (`WorkflowStatus` enum)
- **Executions**: `Execution`, `ExecutionStep` (`ExecutionStatus`, `ExecutionStepStatus` enums)
- **Automation, Secrets & AI**: `WorkflowSchedule`, `WorkflowScheduleRun`, `WebhookEndpoint`, `WebhookDelivery`, `WorkspaceCredential`, `AIUsageRecord`
- **Platform RBAC & Support**: `SupportTicket`, `TicketMessage` (helpdesk conversations + internal notes), `AuditLog` (sensitive-action trail), `User.suspendedAt` (account suspension)

## Architectural Invariants

1. **Tenant Isolation**: Every tenant-owned row is scoped by `workspaceId` and enforced by API guards and services.
2. **Immutable Versions**: Published `WorkflowVersion` records are never mutated; edits create a new draft version.
3. **Version-Pinned Runs**: Every `Execution` references one exact `WorkflowVersion`.
4. **Separate Durable & Ephemeral State**: PostgreSQL is the durable source of truth; Redis holds only queues, locks, rate limits, short-lived response cache entries, and coordination state. The `CacheService` fails open — cache misses or Redis outages fall back to Postgres.
5. **Bounded Retries & Timeouts**: Retries use exponential backoff and write separate step records per attempt.
6. **Server-Side Secret Resolution**: Provider credentials and webhook secrets are decrypted only inside trusted backend paths, never returned to browsers or written to logs.
7. **Isolated Code Execution**: User-supplied code executes only inside the `@flowforge/sandbox` V8 VM context in the worker process — never inside API request handlers — with payload caps and strict timeouts.
8. **Server-Verified Platform Roles**: Platform `platformRole` is re-read from PostgreSQL on every request; route-level role + permission guards (`PlatformRoleGuard`, `PlatformPermissionGuard`) enforce access independently of any client state.

## Hosting Topology

- **Vercel**: `apps/web-app` and `apps/admin-panel` as separate projects.
- **Render**: `apps/api` and Redis (`flowforge-redis`) defined in [`infrastructure/render/render.yaml`](../../infrastructure/render/render.yaml).
- **PostgreSQL**: Neon PostgreSQL (with `DATABASE_URL` and `DIRECT_URL` for migrations).
- **Scheduled Dispatch**: In-process `SchedulerRunnerService` inside `apps/api` (every `SCHEDULER_INTERVAL_MS`, default 60s). `POST /api/v1/schedules/dispatch` remains for manual/external triggers.

## Related Docs

- [Platform Administration](platform-administration.md)
- [ADR 0001 — Monorepo & Modular Runtime](../decisions/0001-monorepo-and-modular-runtime.md)
- [Security Baseline](../security/README.md)
