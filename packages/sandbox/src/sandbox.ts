import vm from 'node:vm';

export type SandboxRequest = {
  code: string;
  input?: Record<string, unknown>;
  timeoutMs?: number;
};

export type SandboxResponse = {
  ok: boolean;
  result?: unknown;
  error?: string;
  logs: string[];
  durationMs: number;
};

export const SANDBOX_LIMITS = {
  maxCodeLength: 16_384,
  minTimeoutMs: 50,
  maxTimeoutMs: 5_000,
  defaultTimeoutMs: 1_500,
  maxInputBytes: 65_536,
  maxLogs: 50,
  maxLogChars: 512,
} as const;

const MAX_LOGS = SANDBOX_LIMITS.maxLogs;
const MAX_LOG_CHARS = SANDBOX_LIMITS.maxLogChars;

function formatLogArg(value: unknown): string {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return '[Unserializable]';
  }
}

function sanitizeJson(value: unknown): unknown {
  if (value === undefined) return null;
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return String(value);
  }
}

/**
 * Executes user-supplied transform code inside an isolated V8 VM context
 * with bounded execution time, no Node globals, and captured logs.
 *
 * NOTE: node:vm is a damage-limitation boundary, not a hard security
 * boundary. Callers must still enforce authentication, authorization,
 * payload caps, and timeouts — and should treat the host process as
 * trusted-but-potentially-exposed to determined escape attempts.
 */
export function executeSandboxedCode(request: SandboxRequest): SandboxResponse {
  const startedAt = Date.now();
  const timeoutMs = Math.min(
    Math.max(Math.trunc(request.timeoutMs ?? SANDBOX_LIMITS.defaultTimeoutMs), SANDBOX_LIMITS.minTimeoutMs),
    SANDBOX_LIMITS.maxTimeoutMs,
  );
  const logs: string[] = [];

  const pushLog = (level: string, args: unknown[]) => {
    if (logs.length >= MAX_LOGS) return;
    const line = `[${level}] ${args.map(formatLogArg).join(' ')}`.slice(0, MAX_LOG_CHARS);
    logs.push(line);
  };

  const safeInput = sanitizeJson(request.input ?? {});

  const sandboxGlobals = Object.create(null) as Record<string, unknown>;
  sandboxGlobals.input = safeInput;
  sandboxGlobals.console = Object.freeze({
    log: (...args: unknown[]) => pushLog('log', args),
    info: (...args: unknown[]) => pushLog('info', args),
    warn: (...args: unknown[]) => pushLog('warn', args),
    error: (...args: unknown[]) => pushLog('error', args),
  });
  sandboxGlobals.JSON = JSON;
  sandboxGlobals.Math = Math;
  sandboxGlobals.Date = Date;
  sandboxGlobals.Array = Array;
  sandboxGlobals.Object = Object;
  sandboxGlobals.String = String;
  sandboxGlobals.Number = Number;
  sandboxGlobals.Boolean = Boolean;

  const context = vm.createContext(sandboxGlobals, {
    codeGeneration: { strings: false, wasm: false },
  });

  try {
    const wrapped = `"use strict"; (function(input, console) {\n${request.code}\n})(input, console);`;
    const script = new vm.Script(wrapped, { filename: 'workflow-sandbox.js' });
    const rawResult = script.runInContext(context, { timeout: timeoutMs });
    return {
      ok: true,
      result: sanitizeJson(rawResult),
      logs,
      durationMs: Date.now() - startedAt,
    };
  } catch (error) {
    const message =
      error && typeof error === 'object' && 'message' in error && typeof (error as { message?: unknown }).message === 'string'
        ? (error as { message: string }).message
        : 'Sandbox execution failed.';
    return {
      ok: false,
      error: message,
      logs,
      durationMs: Date.now() - startedAt,
    };
  }
}
