# Security Baseline

Every FlowForge service and pull request should uphold these security invariants:

## Identity & Access Control
- Enforce authentication and workspace authorization in API guards and services — never rely solely on UI checks.
- Scope every tenant-owned database query by `workspaceId`.
- Keep platform roles (`PlatformRole`) completely separate from workspace roles (`WorkspaceRole`), and reload the current platform role from PostgreSQL during token validation.
- Enforce platform access with both `PlatformRoleGuard` and `PlatformPermissionGuard` — hiding UI navigation is never sufficient.
- Honor `User.suspendedAt` in login and token validation; suspension must revoke refresh sessions.

## Secrets & Data Protection
- Encrypt provider credentials and webhook signing secrets at rest with AES-256-GCM (`CREDENTIAL_ENCRYPTION_KEY`) and support secret rotation without read-back endpoints.
- Store refresh tokens only as SHA-256 hashes; hash passwords with Argon2id.
- Redact tokens, passwords, webhook secrets, API keys, and sensitive payloads from logs and API responses.

## Input Validation & Execution Safety
- Validate all DTOs (`whitelist` + forbid unknown properties) and workflow graphs (Zod schemas, DAG acyclicity, node/edge limits) on the server.
- Never evaluate arbitrary user code inside `apps/api`; inside `apps/worker` it must run only through the `@flowforge/sandbox` V8 VM context.
- Run user-supplied code only via `@flowforge/sandbox` with payload caps, log limits, and execution timeouts; the VM context exposes no Node globals, filesystem, process, or network access.

## Network, Webhooks & Operations
- Apply Helmet security headers, explicit CORS allow-lists, and tiered per-IP/per-endpoint rate limits.
- Verify inbound webhook HMAC-SHA256 signatures over the exact raw body, enforce 5-minute timestamp freshness, and deduplicate with `Idempotency-Key`.
- Record security-relevant actions (`AuditLog`: role changes, suspensions, ticket mutations) and keep CI migrations, unit tests, CodeQL, and Dependabot enabled.

See [SECURITY.md](../../SECURITY.md) for reporting and `SUPERADMIN` bootstrap instructions, and [Security, Reliability & Operations](../operations/security-and-backups.md) for runbooks.
