# Workflow Authoring

FlowForge provides a visual DAG editor backed by server-side validation, immutable versioning, and an explicit publish lifecycle.

## Capabilities

- Visual workflow canvas powered by `@xyflow/react` with node/edge editing and persisted graph versions.
- Typed node palette supporting: `trigger.manual`, `data.set`, `data.get`, `logic.condition` (with `TRUE`/`FALSE` handles), `output.log`, `ai.generate`, and `code.run`.
- Server-side Zod graph validation (`apps/api/src/modules/workflows/workflow-graph.ts`):
  - Node/edge caps (`500` nodes, `1500` edges)
  - Unique node IDs and valid edge references
  - Supported node types and required node configuration
  - Acyclic DAG verification and trigger reachability
- Immutable version history: every saved graph creates a new `WorkflowVersion`.
- Publish lifecycle: `DRAFT` → `ACTIVE`; edits create a new `DRAFT` version; `ACTIVE` workflows can be paused or archived.
- Publishing validates the latest graph and stamps `publishedAt`.
- Optimistic version checks prevent stale saves from silently overwriting newer edits.

## API (`/api/v1/workflows`)

| Method & Path | Purpose |
|---|---|
| `GET /` | List workflows in the active workspace |
| `POST /` | Create a new workflow |
| `GET /:id` | Fetch workflow details and versions |
| `PATCH /:id` | Save a new immutable draft version |
| `POST /:id/publish` | Validate and publish the latest version |
| `POST /:id/pause` | Pause an active workflow |
| `POST /:id/archive` | Archive a workflow |

All routes require an authenticated user and the `X-Workspace-Id` header with write permission.

## Planned Enhancements

- Browser-level E2E tests for graph editing, validation errors, publish, pause, archive, and version restore.
- Enhanced workflow list filtering and inline lifecycle controls.
- Conflict-resolution UI when optimistic version checks reject a stale save.
