# Platform Administration

FlowForge separates **platform administration** (operating the SaaS platform itself) from **workspace administration** (managing a single tenant workspace).

## Platform Role Hierarchy

Defined by the `PlatformRole` enum in `packages/database/prisma/schema.prisma`:

| Role | Access |
|---|---|
| `SUPERADMIN` | Full platform control, including promoting/demoting other users' platform roles |
| `PLATFORM_ADMIN` | Operational platform administration across tenants |
| `ANALYST` | Read-only access to platform metrics, workspaces, and executions |
| `SUPPORT_AGENT` | Read-only operational inspection for customer support |
| `USER` | Default role for new signups; **no** access to the Control Room |

> Workspace roles (`OWNER`, `ADMIN`, `MEMBER`, `VIEWER`) never grant platform administrator access.

## API Endpoints

Base path: `/api/v1/platform/admin`

| Method & Path | Access | Purpose |
|---|---|---|
| `GET /overview` | Platform staff | Aggregate platform health and usage metrics |
| `GET /workspaces` | Platform staff | Paginated list of tenant workspaces |
| `GET /users` | Platform staff | Paginated list of registered users and their platform roles |
| `GET /executions` | Platform staff | Cross-tenant execution inspection |
| `PATCH /users/:id/platform-role` | `SUPERADMIN` only | Update a user's `PlatformRole` |

During access-token validation, the API reads the user's **current** `platformRole` directly from PostgreSQL rather than trusting a potentially stale JWT claim. Revoked or demoted operators lose access immediately.

## Control Room (`apps/admin-panel`)

The operator console runs as an independent Next.js 16 app (default local port `3001`) with:

- Its own dedicated `HttpOnly` cookie names (isolated from `apps/web-app`).
- A same-origin proxy route (`/api/proxy/[...path]`) forwarding authenticated requests to `apps/api`.
- Views for login, platform overview metrics, workspaces, users, executions, and `SUPERADMIN`-only role management.

## Bootstrapping the First `SUPERADMIN`

New users always start as `USER`. Promote the first operator directly in a trusted PostgreSQL session — see [SECURITY.md — Initial Platform Administrator Bootstrap](../../SECURITY.md#initial-platform-administrator-bootstrap).
