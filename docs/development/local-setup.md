# Local Development Setup

This guide covers setting up, building, testing, and running FlowForge locally.

## Prerequisites

- **Node.js**: 22 LTS (`>= 22.0.0`)
- **pnpm**: 10 (`pnpm@10.26.1` via Corepack or npm)
- **PostgreSQL**: Local PostgreSQL 16+ or a Neon development branch
- **Redis**: Local Redis instance or managed Redis URL

## 1. Install Dependencies

```bash
pnpm install
```

## 2. Configure Environment Variables

Each app reads its own `.env` file from its package directory (never commit `.env` files — they are gitignored):

| File | Loaded by |
|---|---|
| `.env` / `.env.production` (repo root) | Shared reference / scripts |
| `apps/api/.env` | NestJS API (`ConfigModule`) |
| `apps/worker/.env` | BullMQ worker (`process.loadEnvFile`) |
| `apps/web-app/.env` | Next.js user app |
| `apps/admin-panel/.env` | Next.js admin panel |
| `packages/database/.env` | Prisma CLI (migrate/generate) |

File precedence mirrors Next.js — first match wins per variable:
`.env.<NODE_ENV>.local` → `.env.local` → `.env.<NODE_ENV>` → `.env`.
So `.env.production` is used automatically when `NODE_ENV=production`
(e.g. `next build`, `NODE_ENV=production pnpm --filter @flowforge/api start:prod`).

To start from scratch:

```bash
cp .env.example .env
cp .env.example apps/api/.env
cp .env.example apps/worker/.env
cp .env.example packages/database/.env
```

Then trim each file to the variables that app needs (see table below). For the
Next.js apps create `apps/web-app/.env` and `apps/admin-panel/.env` with:

```dotenv
NODE_ENV=development
API_BASE_URL=http://localhost:4000
# web-app only:
NEXT_PUBLIC_APP_URL=http://localhost:3000
NEXT_PUBLIC_ADMIN_URL=http://localhost:3001
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

### Core Variables (`.env.example`)

| Variable | Example | Required By |
|---|---|---|
| `NODE_ENV` | `development` | All apps |
| `API_PORT` | `4000` | `apps/api` |
| `WEB_APP_URL` | `http://localhost:3000` | `apps/api` (CORS, email links) |
| `ADMIN_APP_URL` | `http://localhost:3001` | `apps/api` (CORS) |
| `DATABASE_URL` | `postgresql://postgres:postgres@localhost:5432/flowforge?schema=public` | API, Worker, Cron, Prisma |
| `DIRECT_URL` | `postgresql://postgres:postgres@localhost:5432/flowforge?schema=public` | Prisma migrations (Neon direct URL) |
| `REDIS_URL` | `redis://localhost:6379` | API, Worker, Cron |
| `JWT_ACCESS_SECRET` | `<long-random-secret>` | `apps/api` |
| `JWT_REFRESH_SECRET` | `<different-long-random-secret>` | `apps/api` |
| `CREDENTIAL_ENCRYPTION_KEY` | `<32-byte-secret>` | `apps/api`, `apps/worker` |

### Optional Feature Variables

| Variable | Purpose |
|---|---|
| `API_PUBLIC_URL` | Public base URL used when generating webhook endpoint URLs |
| `SCHEDULER_SECRET` | Bearer secret required by `POST /api/v1/schedules/dispatch` |
| `SCHEDULER_INTERVAL_MS` | In-process scheduler tick inside `apps/api` (default `60000`) |
| `SCHEDULER_DISABLED` | Set `true` to disable the in-process scheduler |
| `REQUIRE_EMAIL_VERIFICATION` | Set to `true` to block login until email is verified (6-digit code flow) |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` | SMTP transport for transactional email (e.g. `smtp.gmail.com` / `465` / `true`) |
| `SMTP_USER` / `SMTP_PASS` | SMTP credentials — for Gmail use an app password |
| `EMAIL_FROM` | Verified sender identity (e.g. `FlowForge <no-reply@your-domain.example>`) |


FlowForge sends verification, password-reset, and email-change messages through SMTP only. There is no Resend fallback. Configure all SMTP variables on the API service before enabling `REQUIRE_EMAIL_VERIFICATION=true`.\n\n## 3. Generate Prisma Client & Apply Migrations

```bash
pnpm db:generate
pnpm db:deploy
```

> Do not run `prisma migrate reset` against shared or production databases.

## 4. Build, Typecheck & Test

```bash
pnpm build
pnpm typecheck
pnpm test
```

## 5. Run Services Locally

Run everything in parallel with Turborepo:

```bash
pnpm dev
```

Or start individual apps when debugging:

```bash
pnpm --filter @flowforge/api start
pnpm --filter @flowforge/worker dev
pnpm --filter @flowforge/web-app dev
pnpm --filter @flowforge/admin-panel dev
```

> Scheduling runs **inside the API**: `SchedulerRunnerService` ticks every
> `SCHEDULER_INTERVAL_MS` (default 60s), dispatches due workflow schedules and
> runs bounded maintenance — no separate cron process or external ping needed.
> `POST /api/v1/schedules/dispatch` (Bearer `SCHEDULER_SECRET`) forces an
> immediate tick for manual or external triggers.

### Default Local Ports

| App | URL | Health Check |
|---|---|---|
| `apps/web-app` | `http://localhost:3000` | — |
| `apps/admin-panel` | `http://localhost:3001` | — |
| `apps/api` | `http://localhost:4000` | `GET http://localhost:4000/health` |
| `apps/worker` | `http://localhost:10000` | `GET http://localhost:10000/health` |
| `apps/api` scheduler | — | In-process cron inside the API (`SchedulerRunnerService`) |

## Troubleshooting

- **`next` / CLI not found after pulling**: Run `pnpm install` to sync workspace dependencies with `pnpm-lock.yaml`.
- **Worker exits immediately on startup**: Verify `REDIS_URL` is set and Redis is running (`apps/worker` refuses to start without `REDIS_URL`).
- **Prisma client errors**: Re-run `pnpm db:generate` and confirm `DATABASE_URL` (and `DIRECT_URL` if using pooled Postgres) is reachable.\n- **SMTP emails are not arriving**: Check API service logs, verify SMTP host/port/security settings, and use a provider-generated app password rather than your normal account password.
- **Need a platform admin locally**: Register a user normally, then promote it via SQL using the instructions in [SECURITY.md](../../SECURITY.md#initial-platform-administrator-bootstrap).

## 6. Seed Demo Data (Optional)

For a fully populated development environment — four platform-role accounts, two workspaces, sample workflows with 90 days of execution history, AI usage records, and support tickets:

```bash
pnpm --filter @flowforge/api seed:test
```

| Account | Platform role | Console URL |
|---|---|---|
| `demo.superadmin@example.com` | `SUPERADMIN` | `/dashboard/superadmin` |
| `demo.platformadmin@example.com` | `PLATFORM_ADMIN` | `/dashboard/platform-admin` |
| `demo.analyst@example.com` | `ANALYST` | `/dashboard/analyst` |
| `demo.support@example.com` | `SUPPORT_AGENT` | `/dashboard/support` |
| `admin@example.com`, `member@example.com`, `viewer@example.com`, `owner@example.com` | `USER` (workspace roles) | web-app only |

All seeded accounts share the password printed by the seed script (`TEST_PASSWORD` in `apps/api/scripts/seed-test-data.ts`). The seed is idempotent — safe to re-run.
