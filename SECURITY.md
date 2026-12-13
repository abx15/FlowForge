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
