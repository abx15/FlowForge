# Security, Reliability & Operations

Operational controls, load testing guidance, and PostgreSQL backup/restore procedures for FlowForge.

## Implemented Controls

- **Headers & CORS**: Helmet security headers and explicit origin allow-list (`WEB_APP_URL`, `ADMIN_APP_URL`).
- **Rate Limiting**: Global API limit (`120 req/min/IP`), tighter limits on auth routes (register, login, refresh, reset, verify), and dedicated limits on webhook ingress and scheduler dispatch. Reverse-proxy trust configured for Render.
- **Validation & RBAC**: Global DTO validation (whitelist + forbid unknown properties), Zod schema validation, workspace-scoped authorization, and separate database-backed platform RBAC.
- **Sessions & Crypto**: `HttpOnly`, `SameSite=Lax` (`Secure` in production) cookies, Argon2id passwords, SHA-256 hashed rotating refresh sessions, AES-256-GCM encrypted credentials and webhook signing secrets, and HMAC-SHA256 webhook verification.
- **CI & Supply Chain**: GitHub Actions CI applies Prisma migrations against disposable PostgreSQL 16, runs tests, and builds the monorepo. CodeQL (`codeql.yml`) and weekly Dependabot updates are configured.

## Code Execution Safety

The current private-service runner uses Node's `vm` module. Node explicitly does not treat `vm` as a security mechanism, so the private-service returns HTTP 503 for code execution when `NODE_ENV=production`. Do not enable untrusted code execution in production until the runner is replaced with an OS-isolated sandbox and has passed an independent security review.

For a production worker deployment, configure `PRIVATE_SERVICE_URL` and set the same high-entropy `INTERNAL_SERVICE_SECRET` on the worker and private-service. Keep the private-service off public access where the hosting platform supports private networking. These settings do not make Node `vm` a secure sandbox.

## Load Smoke Test (Staging Only)

A guarded k6 smoke test lives at [`tests/load/smoke.js`](../../tests/load/smoke.js). It refuses production-like hostnames and requires explicit staging confirmation:

```bash
BASE_URL=https://your-staging-api.example.com LOAD_TEST_CONFIRMATION=yes k6 run tests/load/smoke.js
```

> Do not run stress or load tests against production or free-tier services.

## PostgreSQL Backup & Restore Runbook

1. Use managed backups / PITR in Neon when available.
2. Before destructive migrations, create a database branch or take a logical backup:
   ```bash
   pg_dump --format=custom --no-owner --no-acl "$DATABASE_URL" > flowforge-backup.dump
   ```
3. Store backups in encrypted storage with restricted access.
4. Always restore into an isolated database first:
   ```bash
   pg_restore --clean --if-exists --no-owner --no-acl --dbname "$RESTORE_DATABASE_URL" flowforge-backup.dump
   ```
5. Verify row counts across users, workspaces, workflow versions, executions, steps, schedules, webhook deliveries, and credentials.
6. Validate the restored database against staging before any cutover.

> Redis is volatile coordination storage, not the source of truth. Credential ciphertexts require the matching `CREDENTIAL_ENCRYPTION_KEY` — back it up separately and securely.

## Hardening Backlog

- End-to-end tests for auth, workspace RBAC, platform RBAC, credential isolation, schedule dispatch, and webhook replay.
- Concurrency tests for monthly AI budgets and schedule claiming.
- Tested queue-recovery procedure for Redis data loss.
- Full backup restore rehearsal with documented RTO/RPO.
- Production CSP review, expanded audit log coverage, and independent security review.
