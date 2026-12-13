# Phase 6 — Security, reliability and operations

## Implemented controls

- Helmet security headers and explicit CORS allow-list.
- Global API rate limit (120 requests/minute/IP).
- Tighter limits on registration, login, refresh, password reset and verification.
- Separate limits on webhook ingress and scheduler dispatch.
- Render reverse-proxy trust configured so rate limiting uses the client IP.
- Global DTO validation with whitelist and forbidden unknown properties.
- Workspace-scoped resource checks and OWNER/ADMIN-only credential/usage-limit management.
- HttpOnly, Secure-in-production, SameSite=Lax access/refresh cookies.
- Refresh-token rotation, per-session revocation and logout-all.
- AES-256-GCM encrypted provider credentials and webhook signing secrets.
- HMAC webhook signatures, timestamp freshness and idempotency.
- CodeQL workflow and weekly Dependabot updates.
- CI applies migrations to disposable PostgreSQL 16, runs unit tests, and builds the monorepo.

## Load smoke test

A k6 smoke test lives at `tests/load/smoke.js`. It refuses production-like hostnames and requires explicit staging confirmation.

Example:

```bash
BASE_URL=https://your-staging-api.example.com LOAD_TEST_CONFIRMATION=yes k6 run tests/load/smoke.js
```

Do not run stress tests against production or free-tier services; they can trigger rate limits, sleep, provider costs, or resource exhaustion.

## PostgreSQL backup and restore runbook

1. Use the provider's managed backup/PITR features when available for the Neon project.
2. Before a destructive migration, create a database branch or export a logical backup.
3. Export from a trusted environment:
   `pg_dump --format=custom --no-owner --no-acl "$DATABASE_URL" > flowforge-backup.dump`
4. Store the dump in encrypted storage with access restricted to workspace owners/operations staff.
5. Restore only into a new isolated database first:
   `pg_restore --clean --if-exists --no-owner --no-acl --dbname "$RESTORE_DATABASE_URL" flowforge-backup.dump`
6. Verify user/workspace counts, workflow versions, executions, execution steps, schedules, webhook deliveries, and credentials.
7. Validate the restored application against staging before any production cutover.

Redis is a queue/coordination layer, not the source of truth. The free Redis instance is volatile; PostgreSQL stores workflow versions, executions, step history, schedules and webhook delivery records. Credential ciphertext is only useful with the matching CREDENTIAL_ENCRYPTION_KEY; back it up separately and securely.

## Remaining before Phase 6 can be complete

- End-to-end tests for authentication, workspace RBAC, platform RBAC, credential isolation, schedule dispatch and webhook replay.
- Concurrency tests for monthly AI budgets and schedule claiming.
- A tested queue-recovery procedure for Redis data loss.
- Restore rehearsal from a real backup and a documented recovery-time objective.
- Production CSP review, dependency vulnerability remediation and independent security review.
- Platform Control Room and platform role hierarchy are implemented; audit log coverage and independent security review remain.
