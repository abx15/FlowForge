# Identity, Sessions, and Workspace Access

FlowForge provides persistent multi-device sessions, account recovery, email verification, workspace invitations, and server-side RBAC.

## Database Migrations

The auth sessions and workspace invitations migration lives at:

`packages/database/prisma/migrations/20261206190000_auth_sessions_and_workspace_invitations`

- The migration history starts with an idempotent baseline (`CREATE TABLE IF NOT EXISTS`) followed by additive auth and workspace migrations.
- `apps/api`'s `start:prod` script runs `prisma migrate deploy` before starting NestJS.
- GitHub Actions CI applies all migrations against a disposable PostgreSQL 16 service on every PR and push to `main`.

> Do not run `prisma migrate reset` against a production database.

## Environment Variables

| Variable | Description |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string (Neon or local) |
| `JWT_ACCESS_SECRET` | High-entropy secret for 15-minute access tokens |
| `JWT_REFRESH_SECRET` | Separate high-entropy secret for refresh tokens |
| `WEB_APP_URL` | Origin used to construct verification, reset, and invite links |
| `REQUIRE_EMAIL_VERIFICATION` | Set to `true` to require verified email before login |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` | SMTP transport for transactional email (e.g. Gmail `smtp.gmail.com`/`465`/`true`) |
| `SMTP_USER` / `SMTP_PASS` | SMTP credentials — for Gmail use a 16-character app password |

| `EMAIL_FROM` | Verified sender identity (e.g. `FlowForge <no-reply@your-domain.example>`) |

Verification and password reset use **6-digit one-time codes** (10-minute expiry, hashed at rest, single-use) delivered through SMTP only; magic links containing the same code are also included. Email-change confirmation also uses SMTP. If SMTP is not configured or delivery fails, the API logs an error and the email is not delivered. Codes are exposed in API responses only when `NODE_ENV !== 'production'`. Configure and test SMTP before enabling `REQUIRE_EMAIL_VERIFICATION=true`. Resend is not used or supported.

## Auth API (`/api/v1/auth`)

| Method & Path | Purpose |
|---|---|
| `POST /register` | Create user account and initial owner workspace |
| `POST /login` | Verify credentials and create a persisted refresh session |
| `POST /refresh` | Rotate refresh token atomically (revokes previous session) |
| `POST /logout` | Revoke the current session |
| `POST /logout-all` | Revoke all active sessions for the user |
| `GET /me` | Return current authenticated user |
| `GET /sessions` | List active sessions |
| `DELETE /sessions/:id` | Revoke a specific session |
| `POST /verify-email` | Verify email using one-time token (legacy links) |
| `POST /verify-email/code` | Verify email using the 6-digit code sent by email |
| `POST /resend-verification` | Request a fresh verification code |
| `POST /forgot-password` | Email a 6-digit password reset code |
| `POST /reset-password` | Reset password with one-time token (legacy links) |
| `POST /reset-password/code` | Reset password with the emailed 6-digit code |

### Security Details

- Passwords are hashed with **Argon2id**.
- Access tokens expire after **15 minutes**.
- Refresh tokens are stored in PostgreSQL only as **SHA-256 hashes** and rotated atomically on use (preventing race-condition reuse).
- Revoked and expired sessions are rejected by the API guard.

## Workspace API (`/api/v1/workspaces`)

| Method & Path | Purpose |
|---|---|
| `GET /` | List workspaces the user belongs to |
| `POST /` | Create a new workspace |
| `GET /:workspaceId/members` | List workspace members |
| `POST /:workspaceId/invitations` | Invite a user by email (`ADMIN`, `MEMBER`, or `VIEWER`) |
| `POST /invitations/accept` | Accept an invitation while signed in with the invited email |
| `PATCH /:workspaceId/members/:membershipId` | Update a member's role |
| `DELETE /:workspaceId/members/:membershipId` | Remove a member from the workspace |

### Permission Rules

- All workspace-scoped requests must send the `X-Workspace-Id` header; the server always verifies membership.
- Only `OWNER` and `ADMIN` can manage members and invitations.
- Only `OWNER` can grant the `ADMIN` role.
- The `OWNER` membership cannot be removed or downgraded through member-management endpoints.

## Deployment Checklist

1. Configure required API environment variables without exposing secret values.
2. Apply additive Prisma migrations (`pnpm db:deploy`).
3. Deploy the API after CI passes.
4. Configure SMTP and verify email delivery before setting `REQUIRE_EMAIL_VERIFICATION=true`.
5. Smoke-test registration, login, refresh rotation, logout/revocation, password reset, workspace invites, and role-denied requests with a non-production test account.
