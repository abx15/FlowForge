# AI Platform & Templates

FlowForge integrates AI text generation directly into workflows with workspace-scoped credentials, token metering, and monthly budgets.

## Features

- `ai.generate` workflow node validated by the API graph validator.
- OpenAI chat completion execution inside `apps/worker` using a fixed provider endpoint (no user-controlled base URL).
- Workspace-scoped credential resolution; API keys are decrypted only inside the worker and never exposed to browsers or logs.
- Prompt template interpolation using `{{key}}` placeholders from execution state.
- 30-second node-level abort timeout and stable idempotency key across queue retries.
- `AIUsageRecord` ledger tracking input, output, and total tokens per execution and node.
- Workspace monthly token budget (`0` = unlimited) checked before issuing provider requests.
- Usage dashboard UI (`/settings/usage`) displaying month-to-date consumption and remaining budget.
- Starter templates (`/templates`): **Hello World**, **Condition Router**, and **AI Summary**.

## API

| Method & Path | Access | Purpose |
|---|---|---|
| `GET /api/v1/workspaces/:workspaceId/ai-usage` | Workspace member | Retrieve month-to-date AI token usage and limit |
| `PATCH /api/v1/workspaces/:workspaceId/ai-usage-limit` | `OWNER` / `ADMIN` | Set monthly token budget (`0` = unlimited) |

## Configuration

1. Add an OpenAI credential in **Workspace Settings → Credentials** (`/settings/credentials`).
2. Ensure `CREDENTIAL_ENCRYPTION_KEY` is set to the same strong secret on both `apps/api` and `apps/worker`.

> OpenAI usage is billed directly to the workspace's own OpenAI account.

## Planned Enhancements

- Provider cost estimation and concurrency-safe token reservations for strict budget enforcement.
- Reusable prompt assets and workspace-customizable template publishing.
- Additional AI provider adapters beyond OpenAI.
- Multi-step agent nodes with bounded tool permissions.
- Realtime collaboration/presence and provider contract tests with mocked HTTP responses.
