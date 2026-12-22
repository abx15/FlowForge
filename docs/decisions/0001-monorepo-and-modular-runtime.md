# ADR 0001: Monorepo and Modular Execution Runtime

- **Status**: Accepted
- **Scope**: Repository layout, service boundaries, and runtime architecture

## Context

FlowForge needs two distinct web frontends (end-user workspace and operator Control Room), a REST API, an asynchronous workflow execution worker, a scheduler, and an isolated code-execution sandbox. All components share database models, graph validation concepts, and workflow engine utilities.

## Decision

Use a `pnpm` + Turborepo monorepo with independently deployable applications under `apps/` and shared TypeScript libraries under `packages/`:

- **Frontends**: `apps/web-app` and `apps/admin-panel` (Next.js 16, React 19).
- **Control Plane**: `apps/api` (modular NestJS 12 monolith).
- **Execution Plane**: `apps/worker` (BullMQ consumer) backed by Redis and PostgreSQL.
- **Scheduling**: In-process `SchedulerRunnerService` inside `apps/api` (the standalone `apps/cron` package was folded into the API; the protected HTTP dispatch endpoint remains for manual/external triggers).
- **Sandboxing**: `packages/sandbox` (`@flowforge/sandbox`) — a shared V8 VM sandbox used by `code.run` nodes inside the worker process.
- **Shared Packages**: `packages/database` (Prisma 6.19.3), `packages/workflow-engine` (pure DAG/condition/template helpers), and `packages/sandbox` (isolated code execution).

## Rationale

- **Version-aligned contracts**: Database schema, graph engine, and app code evolve atomically in one repository.
- **Independent deployment & scaling**: Frontends deploy separately on Vercel while API and workers scale independently on Render.
- **Controlled complexity**: Starting with a modular NestJS API and dedicated worker avoids premature microservice sprawl while preserving clean runtime isolation for long-running jobs.

## Consequences

- Every app has explicit build, typecheck, and test boundaries orchestrated by Turborepo.
- Shared packages must never import app-specific code.
- Queue payloads and API boundaries are validated with Zod / DTOs.
- Heavy or untrusted work (workflow nodes, AI calls, user code) is kept out of API request handlers.
- New deployable services are added only when a concrete isolation or scaling need exists.
