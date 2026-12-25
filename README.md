# FlowForge

**Visual workflow automation for teams that ship.**

FlowForge is an enterprise-grade SaaS platform for building, running, scheduling, and observing multi-step automations — plus a fully independent operations console for the people who run the platform itself.

Teams connect triggers, data transforms, conditional branches, webhooks, scheduled jobs, AI nodes, and sandboxed code execution on a visual canvas. Workflows are versioned as immutable snapshots, executed asynchronously by a queue-backed worker runtime, and observed through step-level execution history. Platform staff get four role-specific dashboards — Super Admin, Platform Admin, Analyst, and Support Agent — each with its own navigation, widgets, and server-enforced permissions.

---

## What FlowForge Does

```mermaid
flowchart LR
  subgraph Build["1 · Design"]
    Canvas["Visual DAG canvas\n(@xyflow/react)"]
    Nodes["Typed nodes:\ntriggers · data · logic · AI · code · webhooks"]
  end

  subgraph Run["2 · Execute"]
    Queue["BullMQ queue\n(Redis)"]
    Worker["Worker runtime\nimmutable versions · retries · timeouts"]
    Sandbox["Isolated code sandbox\n(@flowforge/sandbox · worker VM)"]
  end

  subgraph Observe["3 · Operate & Analyze"]
    ExecUI["Step-level execution history"]
    Analyst["Analyst BI dashboards\ntrends · errors · KPIs"]
    Support["Helpdesk ticketing\nqueues · SLA · internal notes"]
  end

  Canvas --> Nodes --> Queue --> Worker --> ExecUI
  Worker --> Sandbox
  ExecUI --> Analyst
  Analyst --> Support
```

---

## Key Features

### For Builders (web-app)

- **Visual Workflow Editor (`@xyflow/react`)** — Directed acyclic graphs with typed nodes, conditional `TRUE`/`FALSE` branches, live validation, and draft → publish → pause → archive lifecycle.
- **Immutable Versioning** — Every saved edit creates a new `WorkflowVersion`; executions always run against the exact published snapshot.
- **Queue-Backed Execution Runtime** — Dedicated BullMQ worker with bounded retries, exponential backoff, execution timeouts, cooperative cancellation, branch-aware routing, and per-step attempt history in PostgreSQL.
- **Schedules & Signed Webhooks** — Cron schedules with IANA timezones, transactional claiming, HMAC-SHA256 webhook verification over raw bodies, timestamp freshness checks, and `Idempotency-Key` deduplication.
- **Encrypted Credential Vault** — Workspace-scoped secrets encrypted at rest with AES-256-GCM, masked list responses, and rotation without read-back endpoints.
- **AI Nodes & Usage Metering** — `ai.generate` with `{{key}}` template interpolation, server-side key decryption, 30s timeout, monthly token budgets, and usage tracking.
- **Sandboxed Code Execution** — User code runs in QuickJS (WebAssembly) via `@flowforge/sandbox` — no host objects, with memory, payload and time limits.

### For Platform Staff (admin-panel)

Four **completely independent** dashboards — different layouts, sidebars, widgets, charts, and functionality per role:

| Dashboard | Route | What it does |
|---|---|---|
| **Super Admin — Control Center** | `/dashboard/superadmin` | Full platform authority: user/org/workflow/execution management, role assignment, system health, audit logs, support oversight |
| **Platform Admin — Operations** | `/dashboard/platform-admin` | Day-to-day governance: user verification, suspensions, org & workflow oversight, operational alerts, announcements |
| **Analyst — Business Intelligence** | `/dashboard/analyst` | Deep analytics: execution trends, success/failure ratios, duration histograms, error categories, per-workflow performance, custom date/org filters, CSV export |
| **Support Agent — Helpdesk** | `/dashboard/support` | Enterprise ticketing: status/priority queues, SLA metrics, conversation threads, internal notes, escalations, customer directory, knowledge base |

```mermaid
flowchart TB
  Login["/ · role-aware sign-in"] --> Gate{"platformRole\nresolved from PostgreSQL"}
  Gate --> SA["SUPERADMIN\nControl Center"]
  Gate --> PA["PLATFORM_ADMIN\nOperations"]
  Gate --> AN["ANALYST\nBusiness Intelligence"]
  Gate --> AG["SUPPORT_AGENT\nHelpdesk"]
  Gate -.->|"USER → web-app only"| Web["apps/web-app\n/workspace"]
```

### Platform-wide

- **Centralized RBAC** — `AccessTokenGuard` → `PlatformRoleGuard` → `PlatformPermissionGuard`, with a role→permission map re-resolved from PostgreSQL on every request. Hiding a menu is never the security boundary.
- **Account Suspension** — Suspend/reinstate users; all sessions revoked instantly, login and API access blocked.
- **Audit Trail** — Role changes, suspensions, and ticket mutations recorded in `AuditLog`.
- **Multi-Tenant Auth** — Argon2id passwords, 15-minute JWT access tokens, SHA-256 hashed rotating refresh sessions in HttpOnly cookies, email verification, password reset, workspace invitations.

---

## Architecture

```mermaid
flowchart LR
  User["Browser (User)"] --> Web["apps/web-app\nNext.js 16 (:3000)"]
  Admin["Browser (Operator)"] --> AdminUI["apps/admin-panel\nNext.js 16 (:3001)"]

  Web -->|"Same-origin proxy / HttpOnly cookies"| API["apps/api\nNestJS 12 (:4000)"]
  AdminUI -->|"Same-origin proxy / HttpOnly cookies"| API

  Hooks["External Webhooks"] -->|"HMAC-SHA256 signed POST"| API
  API -.->|"every SCHEDULER_INTERVAL_MS"| Sched["In-Process Scheduler\n(due schedules + maintenance)"]

  API --> DB[("PostgreSQL\nPrisma 6.19.3")]
  API --> Redis[("Redis\nBullMQ / Coordination")]
  Worker -->|"code.run · isolated VM"| Sandbox["Sandboxed execution\n(@flowforge/sandbox)"]

  Redis --> Worker["apps/worker\nBullMQ Consumer"]
  Worker --> DB
  Sched --> DB
  Sched --> Redis
```

PostgreSQL is the durable source of truth — users, workspaces, workflow versions, executions, step logs, schedules, webhook deliveries, encrypted credentials, AI usage, **support tickets, and audit logs**. Redis holds only queue transport, locks, rate limits, and short-lived coordination.

### RBAC Enforcement Path

```mermaid
flowchart LR
  Op["Operator browser"] --> Panel["/dashboard/&lt;role&gt;"]
  Panel -->|"/api/proxy/*"| API["/api/v1/platform/admin/*"]
  API --> G1["AccessTokenGuard\nJWT + session + suspension"]
  G1 -->|"platformRole from DB"| G2["PlatformRoleGuard"]
  G2 --> G3["PlatformPermissionGuard\nrole → permissions"]
  G3 --> SVC["PlatformAdminService"]
  SVC --> AUDIT[("AuditLog")]
```

### Monorepo Structure

| Path | Package | Responsibility |
|---|---|---|
| `apps/web-app` | `@flowforge/web-app` | End-user workspace, visual editor, executions, templates, settings (Next.js 16, `:3000`) |
| `apps/admin-panel` | `@flowforge/admin-panel` | Enterprise console — 4 role dashboards (Next.js 16, `:3001`) |
| `apps/api` | `@flowforge/api` | NestJS 12 REST API: auth, RBAC, workflows, schedules, webhooks, credentials, platform admin (`:4000`) |
| `apps/worker` | `@flowforge/worker` | BullMQ job consumer executing immutable workflow versions |
| `apps/api` (scheduler) | `SchedulerRunnerService` — in-process cron: due schedule dispatch + maintenance every `SCHEDULER_INTERVAL_MS` |
| `packages/sandbox` | `@flowforge/sandbox` | QuickJS (WebAssembly) sandbox for `code.run` nodes, executed in-process by the worker |
| `packages/database` | `@flowforge/database` | Prisma schema (`6.19.3`), migrations, generated client |
| `packages/workflow-engine` | `@flowforge/workflow-engine` | DAG sorting, condition evaluation, template interpolation |
| `infrastructure/render/render.yaml` | — | Render Blueprint (free-tier Web Service + Key Value) |
| `tests/load/smoke.js` | — | Guarded k6 smoke test for staging |
| `.github/workflows/` | — | CI (`ci.yml`), CodeQL (`codeql.yml`), ops (`flowforge-ops.yml`) |

### Supported Workflow Nodes

| Node Type | Purpose |
|---|---|
| `trigger.manual` | Starts a manual workflow execution |
| `data.set` / `data.get` | Write / read keys in execution state |
| `logic.condition` | Safe comparisons (`exists`, `equals`, `contains`, `greater_than`, `less_than`) with `TRUE`/`FALSE` branches |
| `output.log` | Structured log entry in execution output |
| `ai.generate` | OpenAI chat completions via workspace credential + token metering |
| `code.run` | Constrained transforms inside the isolated sandbox |
| `http.request` | Calls a public HTTP API (private addresses blocked, 10s timeout, 256 KB response cap) |

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Monorepo** | TypeScript, pnpm 10 workspaces, Turborepo, Prettier |
| **Frontends** | Next.js 16 (App Router, Turbopack), React 19, `@xyflow/react`, hand-rolled SVG charts |
| **Backend & Jobs** | NestJS 12, BullMQ, `ioredis`, `cron-parser`, Zod v4, `class-validator`, Helmet, `@nestjs/throttler`, Argon2id |
| **Data** | PostgreSQL (Neon-compatible), Prisma 6.19.3, Redis |
| **Runtime** | Node.js `>= 22`, pnpm `10.x` |

---

## Quick Start

### 1 · Prerequisites

- Node.js 22 LTS · pnpm 10 · PostgreSQL · Redis

### 2 · Install & Configure

```bash
pnpm install
cp .env.example .env   # fill in DATABASE_URL, REDIS_URL, JWT secrets, etc.
```

Full variable reference: [Local Setup Guide](docs/development/local-setup.md)

### 3 · Database

```bash
pnpm db:generate && pnpm db:deploy
```

### 4 · Run

```bash
pnpm dev        # all services in parallel
pnpm seed:test  # optional: demo accounts + 90d of data (see below)
```

| Service | URL |
|---|---|
| Web App (users) | http://localhost:3000 |
| Admin Panel (operators) | http://localhost:3001 |
| API | http://localhost:4000 (`/health`) |
| Sandbox | http://localhost:4010 |

### 5 · Try the demo accounts

`pnpm --filter @flowforge/api seed:test` creates:

| Email | Role | Lands on |
|---|---|---|
| `demo.superadmin@example.com` | SUPERADMIN | Control Center |
| `demo.platformadmin@example.com` | PLATFORM_ADMIN | Operations |
| `demo.analyst@example.com` | ANALYST | Business Intelligence |
| `demo.support@example.com` | SUPPORT_AGENT | Helpdesk |

Password is set by `TEST_PASSWORD` in the seed script — never hardcode it in UI or docs beyond the seed file.

---

## Scripts

| Command | Description |
|---|---|
| `pnpm dev` / `build` / `typecheck` / `test` / `lint` / `format` | Standard workspace lifecycle via Turborepo |
| `pnpm db:generate` / `db:migrate` / `db:deploy` | Prisma client & migrations |
| `pnpm --filter @flowforge/api seed:test` | Idempotent demo data: 4 platform accounts, workspaces, 90d execution history, AI usage, 10 tickets |

---

## Security Highlights

- Tenant authorization enforced server-side via `X-Workspace-Id` + membership checks on every request.
- HttpOnly cookie sessions with hashed refresh rotation, per-session revocation, and suspension support.
- Credentials & webhook secrets encrypted at rest (AES-256-GCM), never returned by list endpoints.
- Platform roles resolved from PostgreSQL per request; layered role + permission guards on every console endpoint.
- Audit logging for role changes, suspensions, and ticket mutations.
- Arbitrary code executes only in the isolated sandbox with timeouts and payload caps.
- Helmet headers, explicit CORS allow-list, tiered rate limiting, Zod-validated graphs.

See [SECURITY.md](SECURITY.md) for reporting and SUPERADMIN bootstrap.

---

## Documentation

- **Start here** → [Local Development Setup](docs/development/local-setup.md)
- **How the platform works** → [System Architecture](docs/architecture/README.md) · [Platform Administration & RBAC](docs/architecture/platform-administration.md)
- **Feature guides** → [Identity & Workspaces](docs/guides/identity-and-workspaces.md) · [Workflow Authoring](docs/guides/workflow-authoring.md) · [Execution Runtime](docs/guides/execution-runtime.md) · [Triggers & Credentials](docs/guides/triggers-and-credentials.md) · [AI Platform](docs/guides/ai-platform.md)
- **Security & ops** → [Security Policy](SECURITY.md) · [Security Baseline](docs/security/README.md) · [Backups & Ops](docs/operations/security-and-backups.md) · [Roadmap](docs/roadmap/README.md)
