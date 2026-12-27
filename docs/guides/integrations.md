# Workspace integration catalog

The workspace **Settings → Integrations** page lists the providers currently supported by workflow nodes and checks whether the workspace has a stored credential for each provider.

| Provider | Credential type | Workflow node |
|---|---|---|
| Slack | Slack Bot Token | Send Slack message |
| GitHub | GitHub Fine-grained Token | Repository dispatch |
| Google Sheets | Google Service Account JSON | Append rows |
| Gmail | Gmail OAuth JSON | Send email |
| OpenAI | OpenAI API key | AI generate |

A Connected status means a credential record exists in the workspace. It does not guarantee that a token is still valid, has all required scopes, or can access the configured destination. Those checks occur when the workflow executes.

Credential secrets are encrypted at rest and the browser receives only credential metadata (name/provider/timestamps), never secret values.
