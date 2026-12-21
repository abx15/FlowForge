# Platform Administration & Role-Based Access Control

FlowForge separates **platform administration** (operating the SaaS platform itself) from **workspace administration** (managing a single tenant workspace). Platform staff authenticate once and land on a dashboard built exclusively for their role — each role has its own navigation, widgets, charts, and API surface.

## Role Model

Defined by the `PlatformRole` enum in `packages/database/prisma/schema.prisma`:

| Role | Dashboard | Purpose |
|---|---|---|
| `SUPERADMIN` | Control Center | Highest authority — full CRUD, role assignment, system health, audit logs, feature control |
| `PLATFORM_ADMIN` | Operations | Day-to-day administration: users, organizations, verification, workflow oversight, announcements |
| `ANALYST` | Business Intelligence | Read-only analytics: execution trends, performance, error analysis, custom reports |
| `SUPPORT_AGENT` | Helpdesk | Customer support workspace: ticket queues, replies, internal notes, escalations, knowledge base |
| `USER` | *(web-app)* | Default role for new signups; **no** access to any platform console |

> Workspace roles (`OWNER`, `ADMIN`, `MEMBER`, `VIEWER`) never grant platform access. Platform roles and workspace roles are independent axes.

## How RBAC Is Enforced

```mermaid
flowchart LR
  Browser["Operator browser"] -->|"HttpOnly cookie → Bearer token"| Proxy["/api/proxy/* (Next.js)"]
  Proxy --> Guard1["AccessTokenGuard"]
  Guard1 -->|"verify JWT + session + suspendedAt"| DB[("PostgreSQL")]
  DB -->|"current platformRole (never trusts JWT claim)"| Guard2["PlatformRoleGuard"]
  Guard2 --> Guard3["PlatformPermissionGuard"]
  Guard3 -->|"role → permission map"| Handler["Controller / Service"]
  Handler --> Audit[("AuditLog")]
```

1. **`AccessTokenGuard`** verifies the JWT, checks the refresh session is live, rejects suspended accounts (`User.suspendedAt`), and re-reads `platformRole` from PostgreSQL on **every request** — demoted operators lose access immediately.
2. **`PlatformRoleGuard`** (`@PlatformRoles(...)`) restricts routes to a set of roles.
3. **`PlatformPermissionGuard`** (`@PlatformPermissions(...)`) checks a centralized permission map in `apps/api/src/modules/auth/platform-permissions.ts`:

```mermaid
flowchart TB
  subgraph Permissions["Permission catalog"]
    P1["platform:overview"] --- P2["users:read / users:suspend / roles:manage"]
    P3["organizations / workspaces / workflows / executions"] --- P4["analytics:read"]
    P5["tickets:read / tickets:manage"] --- P6["audit:read / system:health"]
  end
  subgraph Roles["Role → permission mapping"]
    SA["SUPERADMIN = ALL"]
    PA["PLATFORM_ADMIN = ops subset"]
    AN["ANALYST = analytics subset"]
    AG["SUPPORT_AGENT = tickets subset"]
  end
  Permissions --> Roles
```

Hiding a sidebar item is never the security boundary — every protected endpoint independently verifies role **and** permission server-side. Standard workspace users (`USER`) receive `403` on all `/platform/admin/*` routes.

## API Surface

Base path: `/api/v1/platform/admin`. All endpoints require `AccessTokenGuard` + role/permission guards.

| Method & Path | Permission | Roles | Purpose |
|---|---|---|---|
| `GET /overview` | `platform:overview` | SUPERADMIN | Aggregate KPIs: users, orgs, workflows, executions by status, AI tokens, queue, tickets, uptime, recent activity |
| `GET /system/health` | `system:health` | SUPERADMIN | API/DB/queue/schedule health checks with latency |
| `GET /operations/overview` | `platform:overview` | PLATFORM_ADMIN | Managed users, pending verifications, workflow activity, operational alerts |
| `GET /users` | `users:read` | staff + ANALYST | Paginated user directory with search/status/role filters |
| `PATCH /users/:id/platform-role` | `roles:manage` | SUPERADMIN | Assign/revoke platform roles (last SUPERADMIN protected) |
| `PATCH /users/:id/suspension` | `users:suspend` | SUPERADMIN, PLATFORM_ADMIN | Suspend/reinstate; PLATFORM_ADMIN limited to `USER` accounts; revokes all sessions |
| `GET /organizations` `GET /workspaces` | `organizations:read` / `workspaces:read` | SUPERADMIN, PLATFORM_ADMIN, ANALYST | Paginated tenant directory with member/workflow/7-day activity counts |
| `GET /workflows` | `workflows:read` | SUPERADMIN, PLATFORM_ADMIN, ANALYST | Workflow inventory with status filters |
| `GET /executions` | `executions:read` | SUPERADMIN, PLATFORM_ADMIN, ANALYST | Cross-tenant execution inspection with status/date/workspace filters |
| `GET /analytics/overview` | `analytics:read` | ANALYST, SUPERADMIN | KPI bundle: success/failure rates, avg execution time, API tokens, anomalies |
| `GET /analytics/timeseries` | `analytics:read` | ANALYST, SUPERADMIN | Day/week/month buckets for executions (per status), users, organizations, tokens |
| `GET /analytics/executions` | `analytics:read` | ANALYST, SUPERADMIN | Duration distribution, error categories, per-workflow performance |
| `GET /tickets` `POST /tickets` | `tickets:read` / `tickets:manage` | staff | Paginated ticket queue with status/priority/assignee/search filters |
| `GET /tickets/:id` | `tickets:read` | staff | Ticket detail with full conversation + internal notes |
| `PATCH /tickets/:id` | `tickets:manage` | SUPERADMIN, SUPPORT_AGENT | Status/priority/category/assignee transitions |
| `POST /tickets/:id/messages` | `tickets:manage` | SUPERADMIN, SUPPORT_AGENT | Customer replies and internal notes |
| `GET /tickets/stats` `GET /tickets/agents` | `tickets:read` | staff | Helpdesk KPIs and assignable agent directory |
| `GET /audit-logs` | `audit:read` | SUPERADMIN, PLATFORM_ADMIN | Paginated audit trail |

## Support Ticket Model

```mermaid
erDiagram
  USER ||--o{ SUPPORT_TICKET : "reports (customerId)"
  USER ||--o{ SUPPORT_TICKET : "assigned to (assigneeId)"
  SUPPORT_TICKET ||--o{ TICKET_MESSAGE : contains
  USER ||--o{ TICKET_MESSAGE : authors
  USER ||--o{ AUDIT_LOG : performs
```

- **Statuses**: `OPEN → ASSIGNED → IN_PROGRESS → WAITING_FOR_CUSTOMER → ESCALATED → RESOLVED → CLOSED`
- **Priorities**: `LOW`, `MEDIUM`, `HIGH`, `CRITICAL`
- Customer-facing replies auto-advance ticket status; `isInternal` notes never leave the helpdesk.
- Tickets auto-number as `FF-00001`, `FF-00002`, …

## Audit Logging

Sensitive actions write to `AuditLog` (`actorId`, `action`, `entityType`, `entityId`, `metadata`):

- `USER_ROLE_CHANGED`, `USER_SUSPENDED`, `USER_REINSTATED`
- `TICKET_CREATED`, `TICKET_UPDATED`, `TICKET_MESSAGE_ADDED`

## Console Dashboards (`apps/admin-panel`)

Four independent experiences under `/dashboard/<role>`:

```mermaid
flowchart TB
  Login["/ login"] --> Gate{"platformRole → slug"}
  Gate --> SA["/dashboard/superadmin\nControl Center"]
  Gate --> PA["/dashboard/platform-admin\nOperations"]
  Gate --> AN["/dashboard/analyst\nBusiness Intelligence"]
  Gate --> AG["/dashboard/support\nHelpdesk"]
```

| Dashboard | Signature capabilities |
|---|---|
| **Super Admin** | 8 stat cards, execution queue donut, audit feed, user management with role editor + suspend, org/workflow/execution browsers, system health, tickets, audit logs, permission matrix |
| **Platform Admin** | Operational alerts, pending-verification queue, workflow oversight, executions monitor, read-only tickets, activity logs |
| **Analyst** | Date presets (today/7d/30d/90d/custom), org + daily/weekly/monthly grouping, SVG line/area/bar/donut/gauge charts, error analytics, per-workflow table, CSV export |
| **Support Agent** | Ticket KPIs (open/in-progress/escalated/overdue/response times), filterable queues, ticket thread with internal notes, reply composer, customer directory, knowledge base |

The layout guard (`dashboard/[role]/layout.tsx`) re-checks `auth/me` on every navigation and redirects mismatched roles — direct URL access to another role's dashboard is denied client-side **and** every underlying API call is denied server-side.

## Suspension Semantics

- `PATCH /users/:id/suspension` sets `suspendedAt` and revokes all refresh sessions.
- `login()` rejects suspended accounts with `401`.
- `AccessTokenGuard` rejects suspended accounts with `403` even if a token was issued before suspension.
- The last active `SUPERADMIN` cannot be suspended; `PLATFORM_ADMIN` may only suspend `USER` accounts.

## Bootstrapping the First `SUPERADMIN`

New users always start as `USER`. Promote the first operator directly in a trusted PostgreSQL session — see [SECURITY.md — Initial Platform Administrator Bootstrap](../../SECURITY.md#initial-platform-administrator-bootstrap). For development, `pnpm --filter @flowforge/api seed:test` creates the four `demo.*@example.com` platform accounts plus sample tickets and history.
