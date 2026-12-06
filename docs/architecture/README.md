# Architecture

## Service boundaries
- Web app: user workspace, visual canvas, execution views.
- Admin panel: platform operations, separate from tenant UI.
- API: identity, workspace authorization, workflow persistence, webhook ingress, realtime events.
- Worker: executes immutable workflow versions from BullMQ.
- Cron: dispatches due schedules and bounded maintenance tasks.
- PostgreSQL: durable source of truth.
- Redis: queue transport, locks, rate limits, and cache only.

## Execution lifecycle
Trigger -> validate event -> resolve published workflow version -> create execution -> enqueue -> worker evaluates graph -> persist step results -> publish status -> finalize.

Long-running nodes must never execute inside API request handlers.

## Invariants
- Every tenant-owned row is scoped by workspace ID.
- Published workflow versions are immutable.
- Every execution references one exact workflow version.
- Retries are bounded and classified.
- Secrets are resolved only inside trusted server-side execution paths.
- User code runs in an isolated runtime with resource limits.

## Hosting
Vercel: apps/web-app and apps/admin-panel.
Render: apps/api, apps/worker, apps/cron, PostgreSQL, Redis.
Private services are optional, introduced only for a concrete isolation requirement.
