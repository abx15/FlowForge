# Phase 2 — Identity, sessions, and workspace access

This phase extends the initial authentication scaffold with persistent sessions, account recovery, email verification, workspace invitations, and API-enforced membership permissions.

## Database migration

The migration is in `packages/database/prisma/migrations/20261206190000_auth_sessions_and_workspace_invitations`.

Before deploying the API, verify that the existing Neon database already contains the Phase 1 tables (`User`, `Workspace`, `Membership`, `Workflow`, `WorkflowVersion`, and `Execution`). Then run:

```bash
pnpm install --no-frozen-lockfile
pnpm --filter @flowforge/database generate
pnpm --filter @flowforge/database migrate:deploy
```

Do not run `prisma migrate reset` against the production database. If the original tables were created with `prisma db push` and there is no migration baseline, first baseline the existing schema in a controlled maintenance step; do not blindly apply the additive migration to an empty database.

## Required API environment

- `DATABASE_URL`: Neon PostgreSQL connection string (user-managed secret).
- `JWT_ACCESS_SECRET`: high-entropy secret for short-lived access tokens.
- `JWT_REFRESH_SECRET`: separate high-entropy secret for refresh tokens.
- `WEB_APP_URL`: public web-app origin used to build verification and reset links.
- `REQUIRE_EMAIL_VERIFICATION`: set to `true` to require verified email before login.
- `RESEND_API_KEY`: optional Resend API key for transactional email delivery.
- `EMAIL_FROM`: verified sender identity in Resend, for example `FlowForge <no-reply@your-domain.example>`.

If email delivery is not configured, production logs a warning and does not return raw verification/reset/invitation tokens. Configure Resend before enabling `REQUIRE_EMAIL_VERIFICATION=true`. Development responses expose one-time tokens only when `NODE_ENV` is not `production`.

## Auth API

Base path: `/api/v1/auth`

- `POST /register` — create user and first owner workspace.
- `POST /login` — verify credentials and create a persisted session.
- `POST /refresh` — rotate a refresh token (the previous session is revoked).
- `POST /logout` — revoke the current session.
- `POST /logout-all` — revoke all active sessions.
- `GET /me` — current account.
- `GET /sessions` — list active sessions.
- `DELETE /sessions/:id` — revoke one session.
- `POST /verify-email`, `POST /resend-verification` — email verification.
- `POST /forgot-password`, `POST /reset-password` — password recovery.

Access tokens are short-lived (15 minutes). Refresh tokens are stored only as SHA-256 hashes in PostgreSQL and are rotated on use. Passwords use Argon2id. Revoked/expired sessions are rejected by the API guard.

## Workspace API

Base path: `/api/v1/workspaces`

- `GET /` and `POST /` — list and create workspaces.
- `GET /:workspaceId/members` — list members.
- `POST /:workspaceId/invitations` — invite by email with ADMIN, MEMBER, or VIEWER role.
- `POST /invitations/accept` — accept an invitation while signed in with the invited email.
- `PATCH /:workspaceId/members/:membershipId` — change a member role.
- `DELETE /:workspaceId/members/:membershipId` — remove a member.

Only OWNER and ADMIN can manage members. Only OWNER can grant ADMIN. The OWNER membership cannot be removed or changed through the member-management endpoints. Workspace membership is always checked server-side; the frontend must send the `X-Workspace-Id` header for workspace-scoped operations.

## Deployment sequence

1. Add/verify the required Render API environment variables without exposing their values.
2. Apply the additive Prisma migration to the existing Neon database.
3. Deploy the API branch after CI passes.
4. Configure Resend and verify email delivery before turning on mandatory verification.
5. Test registration, login, refresh rotation, logout/revocation, password reset, workspace invite, and role-denied operations using a non-production test account.
