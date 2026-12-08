# Phase 5 — AI platform

## Implemented foundation

- `ai.generate` workflow node validated by the API graph validator.
- OpenAI-compatible chat completion execution in the worker using a fixed provider endpoint (no user-controlled base URL).
- Credential reference is resolved inside the workflow's workspace boundary.
- API keys are decrypted only inside the worker process and are never returned to the browser or written into execution logs.
- Prompt templates can interpolate simple execution-state keys using `{{key}}`.
- Generated text is written to a configured execution-state output key and persisted in the step output.
- AI requests have a 30-second node-level abort timeout and use a stable idempotency key across queue retries.
- Workspace AI usage ledger records input/output/total tokens by execution and node.
- Workspace owners/admins can set a monthly token budget; the worker estimates prompt plus max output tokens before issuing a provider request.
- Workspace usage dashboard shows month-to-date token totals and remaining budget.
- Built-in workflow starter templates: Hello World, Condition Router, and AI Summary; the AI template requires a workspace OpenAI credential.

## API

- `GET /api/v1/workspaces/:workspaceId/ai-usage`
- `PATCH /api/v1/workspaces/:workspaceId/ai-usage-limit` (owner/admin only; 0 means unlimited)

## Required configuration

- Add an OpenAI credential in Workspace Settings → Credential Vault.
- Set `CREDENTIAL_ENCRYPTION_KEY` on both the API and worker services to the same strong secret before creating or using credentials.
- OpenAI provider usage is billed by the provider according to the user's own account and model; FlowForge infrastructure being free does not make model usage free.

## Remaining Phase 5 work

- Add provider cost estimation and concurrency-safe token reservations for strict budget enforcement.
- Add reusable prompt assets and workspace-customizable template publishing.
- Add more AI providers through explicit provider adapters.
- Add multi-step agent nodes with bounded tool permissions.
- Add collaboration/presence and shared editor conflict handling.
- Add model/provider contract tests with mocked HTTP responses.
