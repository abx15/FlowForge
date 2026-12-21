# FlowForge

A visual workflow automation platform for building, running, scheduling, and observing multi-step automations.

FlowForge lets teams connect triggers, data transforms, conditional branches, webhooks, scheduled jobs, AI nodes, and sandboxed code execution inside a visual canvas. Workflows are versioned as immutable snapshots, executed asynchronously by a queue-backed worker runtime, and observed through step-level execution history.

---

## Key Features

- **Visual Workflow Editor (`@xyflow/react`)** — Build directed acyclic graphs (DAGs) with typed nodes, conditional `TRUE`/`FALSE` branches, live validation, and draft/publish/pause/archive lifecycle.
- **Immutable Versioning** — Every saved edit creates a new `WorkflowVersion`; executions always run against the exact published version.
- **Queue-Backed Execution Runtime** — Dedicated BullMQ worker with bounded retries, exponential backoff, execution timeouts, cooperative cancellation, branch-aware routing, and per-step attempt history in PostgreSQL.
- **Schedules & Signed Webhooks** — Cron schedules with IANA timezones, transactional claiming, HMAC-SHA256 webhook verification over raw request bodies, timestamp freshness checks, and `Idempotency-Key` deduplication.
- **Encrypted Credential Vault** — Workspace-scoped secrets encrypted at rest with AES-256-GCM, owner/admin CRUD, masked list responses, and rotation without read-back endpoints.
- **AI Nodes & Usage Metering** — `ai.generate` node with `{{key}}` template interpolation, server-side key decryption, 30s timeout, monthly token budgets, and usage tracking.
- **Sandboxed Code Execution** — Isolated `@flowforge/private-service` runtime (`POST /internal/sandbox/execute`) protected by `INTERNAL_SERVICE_SECRET` with payload caps and execution timeouts.
- **Multi-Tenant Auth & RBAC** — Argon2id passwords, 15-minute JWT access tokens, SHA-256 hashed rotating refresh sessions in HttpOnly cookies, email verification, password reset, workspace invitations, workspace roles (`OWNER`, `ADMIN`, `MEMBER`, `VIEWER`), and platform roles (`SUPERADMIN`, `PLATFORM_ADMIN`, `ANALYST`, `SUPPORT_AGENT`, `USER`) enforced by a centralized permission service.
- **Account Suspension** — Platform admins can suspend/reinstate users; suspension revokes all sessions and blocks login and API access immediately.
- **Support Helpdesk** — Platform support agents manage tickets (`OPEN → ASSIGNED → IN_PROGRESS → WAITING_FOR_CUSTOMER → ESCALATED → RESOLVED → CLOSED`) with priorities, assignees, customer replies, and internal notes.
- **Audit Trail** — Role changes, suspensions, and ticket mutations are recorded in `AuditLog` for compliance review.
- **Enterprise Role-Based Console (`apps/admin-panel`)** — Four completely independent dashboards for platform staff: **Super Admin Control Center** (full platform authority), **Platform Admin Operations** (users, orgs, verification, workflow oversight), **Analyst BI** (execution trends, performance, error analytics, custom reports), and **Support Agent Helpdesk** (ticket queues, replies, internal notes, escalations). Every API endpoint enforces role + permission server-side via a centralized permission map; sensitive actions are audit-logged.

---

## Architecture

```mermaid
flowchart LR
  User["Browser (User)"] --> Web["apps/web-app\nNext.js 16 (:3000)"]
  Admin["Browser (Operator)"] --> AdminUI["apps/admin-panel\nNext.js 16 (:3001)"]

  Web -->|"Same-origin proxy / HttpOnly cookies"| API["apps/api\nNestJS 12 (:4000)"]
  AdminUI -->|"Same-origin proxy / HttpOnly cookies"| API

  Hooks["External Webhooks"] -->|"HMAC-SHA256 signed POST"| API
  GHA["GitHub Actions / Cron"] -->|"Bearer SCHEDULER_SECRET"| API

  API --> DB[("PostgreSQL\nPrisma 6.19.3")]
  API --> Redis[("Redis\nBullMQ / Coordination")]
  API -->|"Optional internal secret"| Sandbox["apps/private-service\nNode HTTP (:4010)"]

  Redis --> Worker["apps/worker\nBullMQ Consumer"]
  Worker --> DB
  Cron["apps/cron\nSchedule Runner"] --> DB
  Cron --> Redis
```

PostgreSQL is the durable source of truth for users, workspaces, workflow versions, executions, step logs, schedules, webhook deliveries, encrypted credentials, AI usage, support tickets, and audit logs. Redis is used only for queue transport, locks, rate limits, and short-lived coordination.

### Platform RBAC Request Flow

```mermaid
flowchart LR
  Op["Operator browser"] --> Panel["apps/admin-panel\n/dashboard/&lt;role&gt;"]
  Panel -->|"/api/proxy/* + HttpOnly cookies"| API["apps/api\n/api/v1/platform/admin/*"]
  API --> ATG["AccessTokenGuard\nJWT + session + suspension check"]
  ATG --> PRG["PlatformRoleGuard\n@PlatformRoles"]
  PRG --> PPG["PlatformPermissionGuard\nrole → permission map"]
  PPG --> SVC["PlatformAdminService\nPrisma queries"]
  SVC --> PG[("PostgreSQL")]
  SVC --> AUDIT[("AuditLog")]
```

The operator's `platformRole` is re-read from PostgreSQL on every request — never trusted from the JWT or client. See [Platform Administration & RBAC](docs/architecture/platform-administration.md) for the full permission matrix, endpoint reference, and ticket model.

### Monorepo Structure

| Path | Package | Responsibility |
|---|---|---|
| `apps/web-app` | `@flowforge/web-app` | End-user workspace, visual editor, executions, templates, and settings (Next.js 16, port `3000`) |
| `apps/admin-panel` | `@flowforge/admin-panel` | Platform Control Room for operators (Next.js 16, port `3001`) |
| `apps/api` | `@flowforge/api` | NestJS 12 REST API: auth, RBAC, workflows, schedules, webhooks, credentials, templates, platform admin (port `4000`) |
| `apps/worker` | `@flowforge/worker` | BullMQ job consumer executing immutable workflow versions |
| `apps/cron` | `@flowforge/cron` | Scheduled job dispatch and maintenance runner |
| `apps/private-service` | `@flowforge/private-service` | Isolated internal HTTP sandbox for `code.run` execution (port `4010`) |
| `packages/database` | `@flowforge/database` | Prisma schema (`6.19.3`), migrations, and generated client |
| `packages/workflow-engine` | `@flowforge/workflow-engine` | Shared DAG sorting, condition evaluation, and template interpolation utilities |
| `infrastructure/render/render.yaml` | — | Render Blueprint specification (free-tier Web Service + Key Value) |
| `tests/load/smoke.js` | — | Guarded k6 smoke test for staging environments |
| `.github/workflows/` | — | CI validation (`ci.yml`), CodeQL security scanning (`codeql.yml`), and ops (`flowforge-ops.yml`) |

### Supported Workflow Nodes

| Node Type | Purpose |
|---|---|
| `trigger.manual` | Starts a manual workflow execution |
| `data.set` | Writes a JSON value into execution state |
| `data.get` | Reads a key from execution state and optionally copies it |
| `logic.condition` | Evaluates safe comparisons (`exists`, `equals`, `not_equals`, `contains`, `greater_than`, `less_than`) with `TRUE`/`FALSE` branches |
| `output.log` | Records a structured log entry in execution output |
| `ai.generate` | Calls OpenAI chat completions using a workspace credential with token metering |
| `code.run` | Runs constrained transform code inside the isolated sandbox service |

---

## Tech Stack

- **Monorepo & Tooling**: TypeScript, `pnpm` 10 workspaces, Turborepo, Prettier
- **Frontends**: Next.js 16 (App Router, Turbopack), React 19, `@xyflow/react`
- **Backend & Jobs**: NestJS 12, BullMQ, `ioredis`, `cron-parser`, Zod v4, `class-validator`, Helmet, `@nestjs/throttler`, Argon2id
- **Data Layer**: PostgreSQL (Neon-compatible with `DIRECT_URL`), Prisma 6.19.3, Redis
- **Runtime Requirement**: Node.js `>= 22.0.0`, pnpm `10.x`

---

## Quick Start

### 1. Prerequisites

- Node.js 22 LTS
- pnpm 10 (`packageManager: pnpm@10.26.1`)
- PostgreSQL (local or Neon)
- Redis (local or managed)

### 2. Install & Configure

```bash
pnpm install
cp .env.example .env
```

Update `.env` with local values (see [Local Setup Guide](docs/development/local-setup.md) for the full variable reference):

| Variable | Description |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `DIRECT_URL` | Direct PostgreSQL URL for migrations (recommended for Neon pooled connections) |
| `REDIS_URL` | Redis connection string (e.g. `redis://localhost:6379`) |
| `JWT_ACCESS_SECRET` | High-entropy secret for 15-minute access tokens |
| `JWT_REFRESH_SECRET` | Separate high-entropy secret for refresh tokens |
| `CREDENTIAL_ENCRYPTION_KEY` | Encryption key for AES-256-GCM credentials and webhook secrets (shared by API and worker) |
| `WEB_APP_URL` | Origin of `apps/web-app` (`http://localhost:3000`) |
| `ADMIN_APP_URL` | Origin of `apps/admin-panel` (`http://localhost:3001`) |
| `API_PORT` | API server port (default `4000`) |

### 3. Prepare Database

```bash
pnpm db:generate
pnpm db:deploy
```

### 4. Build, Check & Run

```bash
pnpm build       # Generate Prisma client and build all apps & packages
pnpm typecheck   # Type-check all workspace packages
pnpm test        # Run unit tests
pnpm dev         # Start development servers in parallel
```

| Service | Default Local URL |
|---|---|
| Web App | `http://localhost:3000` |
| Admin Panel | `http://localhost:3001` |
| API Server | `http://localhost:4000` |
| Private Sandbox | `http://localhost:4010` |

---

## Scripts

| Command | Description |
|---|---|
| `pnpm dev` | Starts all workspace dev servers in parallel via Turborepo |
| `pnpm build` | Generates Prisma client and builds all apps and packages |
| `pnpm typecheck` | Runs `tsc --noEmit` across all workspace packages |
| `pnpm test` | Runs unit test suites via Turborepo |
| `pnpm lint` | Runs linting across workspace packages |
| `pnpm format` | Formats repository files with Prettier |
| `pnpm db:generate` | Runs `prisma generate` for `@flowforge/database` |
| `pnpm db:migrate` | Runs `prisma migrate dev` for local schema changes |
| `pnpm db:deploy` | Applies pending Prisma migrations (`prisma migrate deploy`) |
| `pnpm --filter @flowforge/api seed:test` | Seeds demo platform accounts (`demo.*@example.com`), workspaces, 90 days of execution history, AI usage, and support tickets |

---

## Hosting & Infrastructure

- **Frontends (`apps/web-app`, `apps/admin-panel`)**: Designed as separate Vercel projects.
- **Backend (`apps/api`, Redis)**: Defined in [`infrastructure/render/render.yaml`](infrastructure/render/render.yaml) as free-tier Render Web Service + Key Value resources, with PostgreSQL hosted externally (e.g. Neon).
- **Worker & Cron**: Kept compatible with free-tier development via a Render Free Web Service for the worker (when deployed) and GitHub Actions calling `POST /api/v1/schedules/dispatch` with `SCHEDULER_SECRET`.

> The Render Blueprint is an infrastructure specification. Review plans, regions, secrets, and health checks (`/health`) before applying it.

---

## Security Highlights

- Workspace authorization is always enforced server-side via `X-Workspace-Id` and membership checks.
- Access/refresh tokens use HttpOnly cookies with SHA-256 hashed refresh rotation and session revocation.
- Credentials and webhook signing secrets are encrypted at rest with AES-256-GCM and never returned by list endpoints.
- Platform roles are completely separate from workspace roles, resolved server-side into a permission catalog on every request.
- Support tickets, internal notes, and audit events are stored in PostgreSQL — no third-party helpdesk dependency.
- User-supplied code executes only in the isolated sandbox service with strict timeouts and payload limits.

See [SECURITY.md](SECURITY.md) for vulnerability reporting and initial `SUPERADMIN` bootstrap instructions.

---

## Documentation Index

- **Setup & Architecture**
  - [Local Development Setup](docs/development/local-setup.md)
  - [System Architecture](docs/architecture/README.md)
  - [Platform Administration](docs/architecture/platform-administration.md)
  - [ADR 0001 — Monorepo & Modular Runtime](docs/decisions/0001-monorepo-and-modular-runtime.md)
- **Feature Guides**
  - [Identity, Sessions & Workspaces](docs/guides/identity-and-workspaces.md)
  - [Workflow Authoring](docs/guides/workflow-authoring.md)
  - [Execution Runtime](docs/guides/execution-runtime.md)
  - [Schedules, Webhooks & Credentials](docs/guides/triggers-and-credentials.md)
  - [AI Platform & Templates](docs/guides/ai-platform.md)
- **Security & Operations**
  - [Security Policy](SECURITY.md)
  - [Security Baseline](docs/security/README.md)
  - [Security, Reliability & Backups](docs/operations/security-and-backups.md)
  - [Roadmap](docs/roadmap/README.md)
