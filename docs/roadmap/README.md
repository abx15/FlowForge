# Product Roadmap

FlowForge tracks capabilities by feature area rather than numbered milestones. A capability is considered production-ready only when its acceptance criteria, automated tests, and security checks pass.

## Current Capabilities

| Area | Summary | Guide |
|---|---|---|
| **Identity & Access** | Argon2id auth, rotating refresh sessions, email verification, password reset, workspace invitations, workspace & platform RBAC | [Identity & Workspaces](../guides/identity-and-workspaces.md) |
| **Workflow Authoring** | React Flow visual editor, typed nodes, Zod graph validation, immutable versions, draft/publish/pause/archive lifecycle | [Workflow Authoring](../guides/workflow-authoring.md) |
| **Execution Runtime** | BullMQ worker, branch-aware DAG execution, retries, timeouts, cooperative cancellation, step-level history | [Execution Runtime](../guides/execution-runtime.md) |
| **Triggers & Secrets** | Timezone-aware cron schedules, HMAC-SHA256 signed webhooks, AES-256-GCM credential vault | [Triggers & Credentials](../guides/triggers-and-credentials.md) |
| **AI & Templates** | `ai.generate` OpenAI node, token usage ledger, monthly budgets, starter templates | [AI Platform](../guides/ai-platform.md) |
| **Platform Operations** | Control Room (`apps/admin-panel`), rate limits, CodeQL, Dependabot, k6 smoke test, backup/restore runbook | [Security & Backups](../operations/security-and-backups.md) |

## Planned Enhancements

- **Workflow Authoring**: Browser-level E2E tests, richer list filters, and optimistic-conflict resolution UI.
- **Execution Runtime**: Server-Sent Events (SSE) for realtime execution updates, dead-letter recovery after Redis loss, and live PG/Redis integration tests.
- **Integrations**: OAuth credential lifecycle, outbound HTTP/email nodes, webhook delivery replay controls, and DST edge-case tests.
- **AI & Collaboration**: Additional provider adapters, concurrency-safe token reservations, reusable prompt assets, and realtime editor presence.
- **Hardening & Reliability**: Full auth/RBAC/webhook E2E suite, backup restore rehearsal with RTO/RPO targets, CSP review, and independent security audit.
