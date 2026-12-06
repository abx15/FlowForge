# ADR 0001: Monorepo and modular execution runtime

Status: Accepted

## Decision
Use a pnpm/Turborepo monorepo with separate deployable apps and shared TypeScript packages. Start with a modular NestJS API and dedicated BullMQ worker backed by Redis and PostgreSQL.

## Rationale
Shared contracts remain version-aligned, frontends deploy independently on Vercel, and API/queue consumers scale independently on Render without premature microservice complexity.

## Consequences
Each app has a clear build boundary. Shared packages never import app-specific code. Queue payloads are versioned contracts. Private services are added only for a concrete isolation or scaling requirement.
