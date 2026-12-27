# Google Sheets workflow integration

The `google.sheets.append` node appends rows to a Google spreadsheet using a Google service account.

## Setup

1. Create a Google Cloud project and enable the Google Sheets API.
2. Create a service account and generate a JSON key.
3. Share the target spreadsheet with the service account's `client_email` address as an Editor.
4. In FlowForge → Workspace Settings → Credential Vault, create a credential with provider **Google Service Account JSON** and paste the complete JSON key.
5. Add an **Append Google Sheets rows** node and configure the credential, spreadsheet ID, A1 range, and a JSON 2D array of values.

The worker uses a short-lived RS256 service-account assertion to obtain a Sheets-scoped access token. The private key and access token remain server-side.

## Values

- Values must be a JSON 2D array with up to 500 rows and 100 scalar cells per row.
- Supported cell types: string, number, boolean, or null.
- The node uses `USER_ENTERED` and inserts rows at the requested range.
- Use workflow-state placeholders in the values template, for example `[["{{orderId}}", "{{status}}"]]`.

## Delivery semantics

- The append call is an external side effect and is at-least-once if the workflow retries after Google accepted the request but before FlowForge persisted the step result.
- If strict deduplication is required, include the FlowForge execution/node identifiers as columns and make downstream sheet processing idempotent.
- Service-account private keys and OAuth access tokens are never included in workflow state, step output, or logs.
