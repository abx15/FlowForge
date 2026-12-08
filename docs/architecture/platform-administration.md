# Platform administration

## Platform role hierarchy

- SUPERADMIN — full platform control, including role assignment.
- PLATFORM_ADMIN — operational platform administration.
- ANALYST — read-only platform metrics, tenants and executions.
- SUPPORT_AGENT — read-only operational inspection.
- USER — no platform console access.

Platform roles are independent from workspace roles. Workspace OWNER/ADMIN/MEMBER/VIEWER permissions do not grant platform administration access.

## API

- `GET /api/v1/platform/admin/overview`
- `GET /api/v1/platform/admin/workspaces`
- `GET /api/v1/platform/admin/users`
- `GET /api/v1/platform/admin/executions`
- `PATCH /api/v1/platform/admin/users/:id/platform-role` (SUPERADMIN only)

The API loads the current platform role from PostgreSQL during access-token validation; it does not trust a stale role claim in a token.

## Control Room

The admin-panel app uses its own HttpOnly cookie names and a same-origin API proxy. It provides login, overview metrics, workspace/user/execution tables, and SUPERADMIN-only platform role management.

The first SUPERADMIN must be bootstrapped by a trusted database operator as described in SECURITY.md.
