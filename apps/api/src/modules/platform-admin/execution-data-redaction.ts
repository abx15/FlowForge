const SENSITIVE_FIELD = /password|secret|token|authorization|api.?key|credential|cookie|private.?key/i;

/** Redacts common credential fields and bounds nested payload size before admin trace responses. */
export function redactExecutionData(value: unknown, depth = 0): unknown {
  if (depth > 8) return '[TRUNCATED]';
  if (typeof value === 'string') return value.length > 4_000 ? `${value.slice(0, 4_000)}…[TRUNCATED]` : value;
  if (Array.isArray(value)) return value.slice(0, 100).map((item) => redactExecutionData(item, depth + 1));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).slice(0, 100).map(([key, child]) => [
      key,
      SENSITIVE_FIELD.test(key) ? '[REDACTED]' : redactExecutionData(child, depth + 1),
    ]));
  }
  return value;
}
