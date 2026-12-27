# GitHub repository dispatch workflow node

The `github.repository.dispatch` node triggers a GitHub Actions `repository_dispatch` event.

## Setup

1. Create a GitHub fine-grained personal access token scoped to the target repository.
2. Grant the token **Contents: Read and write** permission.
3. In FlowForge's Credential Vault, add a credential with provider **GitHub Fine-grained Token**.
4. Add a GitHub Repository Dispatch node and configure owner, repository, event type, and JSON client payload.

The workflow worker adds a `_flowforge` object containing the execution ID and node ID to the client payload. A repository workflow can consume it from the `repository_dispatch` event payload.

## Delivery semantics

- The node uses GitHub's `POST /repos/{owner}/{repo}/dispatches` API.
- The API returns HTTP 204 when GitHub accepts the event.
- Repository dispatch is an external side effect and is not exactly-once. Consumers should deduplicate using `client_payload._flowforge.executionId` and `client_payload._flowforge.nodeId`.
- The token is read from the encrypted workspace Credential Vault and is never included in workflow state, step output, or logs.
- The node output contains only repository, event type, and HTTP status.

## Limits

- Owner: GitHub username/organization format.
- Repository: up to 100 characters.
- Event type: 1–100 alphanumeric, underscore, or hyphen characters.
- Client payload: JSON object text under 20,000 characters.
