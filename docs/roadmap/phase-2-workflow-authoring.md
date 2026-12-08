# Phase 2 — Workflow authoring

## Implemented

- React Flow editor with node/edge editing and persisted workflow graph versions.
- Typed node creation for manual trigger, set value, get value, condition, and log output.
- Condition node with explicit TRUE and FALSE output handles.
- API-side Zod graph validation: node and edge limits, unique IDs, valid references, supported node types, required configuration, acyclic graph, and trigger reachability.
- Immutable version history: every saved graph creates a new WorkflowVersion.
- Publish lifecycle: DRAFT -> ACTIVE; edits create a new DRAFT version; ACTIVE workflows can be paused; workflows can be archived.
- Publishing validates the latest graph and stamps its publishedAt value.
- Editor prevents publishing unsaved canvas changes.

## API

- `GET /api/v1/workflows`
- `POST /api/v1/workflows`
- `GET /api/v1/workflows/:id`
- `PATCH /api/v1/workflows/:id`
- `POST /api/v1/workflows/:id/publish`
- `POST /api/v1/workflows/:id/pause`
- `POST /api/v1/workflows/:id/archive`

All routes require an authenticated user and an `X-Workspace-Id` header. The API checks workspace membership and write permission.

## Acceptance criteria still to complete

- Add an editor inspector to edit the selected node after it has been placed.
- Add explicit version history and restore/duplicate controls.
- Add workflow-level optimistic concurrency to prevent two editors overwriting each other's drafts.
- Add browser tests for graph editing, validation errors, publishing, pause, and archive.
- Add a complete workflow list with filters and lifecycle actions.
