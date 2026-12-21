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

Copy the template and fill in local-only values (**never commit `.env`**):

```bash
cp .env.example .env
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
| `REQUIRE_EMAIL_VERIFICATION` | Set to `true` to block login until email is verified (6-digit code flow) |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` | SMTP transport for transactional email (e.g. `smtp.gmail.com` / `465` / `true`) |
| `SMTP_USER` / `SMTP_PASS` | SMTP credentials — for Gmail use an app password |
| `EMAIL_FROM` | Verified sender identity (e.g. `FlowForge <no-reply@your-domain.example>`) |
| `RESEND_API_KEY` | Optional Resend fallback when SMTP is not configured |

## 3. Generate Prisma Client & Apply Migrations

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
pnpm --filter @flowforge/cron dev
```

### Default Local Ports

| App | URL | Health Check |
|---|---|---|
| `apps/web-app` | `http://localhost:3000` | — |
| `apps/admin-panel` | `http://localhost:3001` | — |
| `apps/api` | `http://localhost:4000` | `GET http://localhost:4000/health` |
| `apps/worker` | `http://localhost:10000` | `GET http://localhost:10000/health` |
| `apps/cron` | — | One-shot schedule dispatch (also runs via GitHub Actions) |

## Troubleshooting

- **`next` / CLI not found after pulling**: Run `pnpm install` to sync workspace dependencies with `pnpm-lock.yaml`.
- **Worker exits immediately on startup**: Verify `REDIS_URL` is set and Redis is running (`apps/worker` refuses to start without `REDIS_URL`).
- **Prisma client errors**: Re-run `pnpm db:generate` and confirm `DATABASE_URL` (and `DIRECT_URL` if using pooled Postgres) is reachable.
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
