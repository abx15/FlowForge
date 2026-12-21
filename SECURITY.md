# Security Policy

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for a suspected security vulnerability. Report it privately to the maintainers with:

- A clear description of the issue and the affected app, package, or endpoint.
- Step-by-step reproduction instructions and assessed impact.
- Any suggested fix or mitigation (if available).

Never include production secrets, access tokens, encryption keys, or customer data in a report.

---

## Implemented Security Controls

FlowForge applies defense-in-depth across the API, frontends, database, and execution runtime:

- **Authentication & Sessions**: Argon2id password hashing, 15-minute JWT access tokens, SHA-256 hashed refresh sessions stored in PostgreSQL, token rotation on refresh, per-session and logout-all revocation, and `HttpOnly` / `SameSite=Lax` (`Secure` in production) cookies.
- **Authorization & Isolation**: Server-side workspace membership checks (`X-Workspace-Id`) on every tenant-scoped endpoint, strict workspace RBAC (`OWNER`, `ADMIN`, `MEMBER`, `VIEWER`), and layered platform RBAC for the Console — `AccessTokenGuard` (session + suspension), `PlatformRoleGuard`, and `PlatformPermissionGuard` backed by a centralized role→permission map re-resolved from PostgreSQL on every request.
- **Account Suspension & Audit**: Platform staff can suspend users (`User.suspendedAt`), which revokes all refresh sessions and blocks login/API access; role changes, suspensions, and ticket mutations are recorded in `AuditLog`.
- **Input & Transport Protection**: Global NestJS DTO validation (whitelist + forbid unknown properties), Zod schema validation for workflow graphs and sandbox payloads, Helmet security headers, explicit CORS allow-list, and tiered rate limiting (`@nestjs/throttler`) across auth, API, webhook, and scheduler endpoints.
- **Secrets & Cryptography**: AES-256-GCM encryption at rest for workspace provider credentials and webhook signing secrets, masked list responses, secret rotation without read-back endpoints, and HMAC-SHA256 webhook signature verification with 5-minute timestamp freshness and idempotency keys.
- **Execution Safety**: Workflows run against immutable `WorkflowVersion` snapshots inside a separate worker process. Arbitrary code runs only inside the isolated `@flowforge/private-service` sandbox protected by `INTERNAL_SERVICE_SECRET` with payload and timeout caps.
- **CI & Supply Chain**: Automated database migration checks, unit tests, and builds in GitHub Actions (`ci.yml`), CodeQL static analysis (`codeql.yml`), and weekly Dependabot updates.

---

## Production Secrets Checklist

Every production deployment must configure strong, independent values for:

| Secret | Used By | Purpose |
|---|---|---|
| `DATABASE_URL` | API, Worker, Cron | Primary PostgreSQL connection string |
| `DIRECT_URL` | Migrations | Direct (non-pooled) PostgreSQL URL for Prisma migrations |
| `REDIS_URL` | API, Worker, Cron | Redis connection string for BullMQ and rate limits |
| `JWT_ACCESS_SECRET` | API | Signing key for short-lived access tokens |
| `JWT_REFRESH_SECRET` | API | Separate signing key for refresh tokens |
| `CREDENTIAL_ENCRYPTION_KEY` | API, Worker | AES-256-GCM key for credentials and webhook signing secrets |
| `SCHEDULER_SECRET` | API, GitHub Actions | Bearer token protecting `POST /api/v1/schedules/dispatch` |
| `INTERNAL_SERVICE_SECRET` | API, Private Service | Shared secret protecting `POST /internal/sandbox/execute` |

Never commit `.env` files, provider API keys, or backup dumps to version control.

---

## Initial Platform Administrator Bootstrap

All newly registered users receive the `USER` platform role. A trusted database operator must promote the first platform administrator manually after verifying the account owner:

```sql
UPDATE "User"
SET "platformRole" = 'SUPERADMIN'
WHERE lower("email") = lower('verified-admin@example.com');
```

Replace `verified-admin@example.com` with the verified administrator email and run this only inside a trusted database session (never via a public endpoint). Once bootstrapped, a `SUPERADMIN` can assign `PLATFORM_ADMIN`, `ANALYST`, and `SUPPORT_AGENT` roles from the Control Room (`apps/admin-panel`). Only `SUPERADMIN` can modify platform roles.

> **Important:** Platform roles are independent from workspace roles. A workspace `OWNER` does not automatically gain platform administrator access.

See [docs/security/README.md](docs/security/README.md) for the security baseline and [docs/operations/security-and-backups.md](docs/operations/security-and-backups.md) for operational hardening and backup runbooks.
