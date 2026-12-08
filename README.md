# FlowForge

A visual automation platform for building, running, and observing workflows.

FlowForge connects triggers, logic, integrations, and AI actions in a visual canvas. Workflows are versioned, executed by a queue-backed runtime, and observable through step-level execution history.

## Architecture

| App | Responsibility | Hosting |
|---|---|---|
| apps/web-app | User workspace and visual editor | Vercel |
| apps/admin-panel | Platform administration | Vercel |
| apps/api | NestJS API, auth, workflow CRUD, webhooks, realtime | Render Web Service |
| apps/worker | BullMQ consumers and node execution | Existing Render Free Web Service (development) |
| apps/cron | Schedule dispatch and maintenance | GitHub Actions schedule while keeping the stack free |
| apps/private-service | Internal-only services when justified | Not required for the free development stack |

PostgreSQL is the source of truth. Redis is used for queues, locks, rate limits, and short-lived coordination.

## Technology baseline

- TypeScript, pnpm workspaces, Turborepo
- Next.js for both frontends
- NestJS API
- PostgreSQL + Prisma
- Redis + BullMQ
- React Flow (@xyflow/react)
- Zod for boundary validation

## Repository map

- apps/ — deployable applications
- packages/ — shared libraries and domain packages
- infrastructure/render/render.yaml — backend infrastructure Blueprint
- docs/ — architecture, security, decisions, and roadmap

## Development phases

| Phase | Scope | Status |
|---|---|---|
| 0 | Repository foundation and architecture | Core complete |
| 1 | App scaffold, auth, tenancy, database, CI | Core API, platform RBAC and admin console implemented; acceptance hardening remains |
| 2 | Typed workflow editor, graph validation, versioning, publish lifecycle | In progress |
| 3 | Execution engine, queues, retries, step history, cancellation, observability | In progress |
| 4 | Webhooks, schedules, integrations, credentials | Schedules, signed webhooks and encrypted credential vault implemented; integration nodes and acceptance tests remain |
| 5 | AI nodes, templates, collaboration, usage limits | OpenAI generation, encrypted credentials, monthly token usage/limits and starter templates implemented; collaboration remains |
| 6 | Security hardening, load tests, backups, deployment verification | Platform RBAC/control room, rate limits, CodeQL, Dependabot, guarded load smoke and backup runbook added; full acceptance remains |

A phase is not complete until its acceptance criteria, automated tests, and security checks pass. A successful deployment alone does not mark a phase complete.

## Hosting

The intended frontends are separate Vercel projects. The current zero-cost backend uses Render Free Web Services for the API and worker; scheduled dispatch uses GitHub Actions. Do not create paid Render Cron, Background Worker, or Private Service resources as part of the free development plan.

The Render Blueprint is a deployment specification, not a claim that services are already deployed. Review plans, regions, secrets, and health checks before applying it. Frontends remain on Vercel.

## Security principles

- Workspace authorization is enforced by the API, not only the UI.
- Credentials are encrypted at rest and never returned in plaintext.
- Executions reference immutable workflow versions.
- User-supplied code runs only in an isolated, resource-limited sandbox.
- Webhooks are validated, rate-limited, and idempotency-aware.

See docs/architecture/README.md, docs/roadmap/README.md, and docs/development/local-setup.md.
