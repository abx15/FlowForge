# Security Baseline

- Enforce authentication and workspace authorization in API guards/services.
- Scope every tenant-owned database query by workspace ID.
- Encrypt integration credentials with managed key material and support rotation.
- Redact tokens, passwords, webhook secrets, and sensitive payloads from logs.
- Validate workflow graphs and node inputs server-side.
- Never evaluate arbitrary user code in the API or ordinary worker process.
- Isolate code execution with CPU, memory, filesystem, network, and timeout limits.
- Verify webhook signatures, timestamps, and idempotency keys.
- Apply per-workspace and per-endpoint rate limits.
- Record security-relevant actions in audit events.
