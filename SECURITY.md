# Security policy

## Reporting a vulnerability

Please do not open a public issue for a suspected security vulnerability. Contact the maintainers privately with:
- A clear description and affected component.
- Reproduction steps and impact.
- Any suggested mitigation.

Do not include production secrets, access tokens, or customer data in a report.

## Security controls

FlowForge uses workspace-scoped authorization, HttpOnly session cookies, refresh-session revocation, request validation, Helmet security headers, API rate limiting, encrypted workspace credentials, signed webhook requests, idempotency keys, and CI migration/build checks.

Production deployments must set strong independent JWT secrets, CREDENTIAL_ENCRYPTION_KEY, and SCHEDULER_SECRET. Never commit environment files or provider API keys.


## Initial platform administrator bootstrap

New users receive the `USER` platform role. A trusted database operator must promote the first platform administrator manually after verifying the account owner:

```sql
UPDATE "User"
SET "platformRole" = 'SUPERADMIN'
WHERE lower("email") = lower('verified-admin@example.com');
```

Replace the example email with the verified administrator account. Run this only through a trusted database session, never from the public API. After bootstrap, SUPERADMIN can assign PLATFORM_ADMIN, ANALYST, and SUPPORT_AGENT roles in the Control Room. Only SUPERADMIN can change platform roles.

Platform roles are separate from workspace roles. A workspace OWNER does not automatically become a platform administrator.
