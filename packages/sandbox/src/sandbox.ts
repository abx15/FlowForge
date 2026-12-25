import { getQuickJS, shouldInterruptAfterDeadline } from 'quickjs-emscripten';

export type SandboxRequest = { code: string; input?: Record<string, unknown>; timeoutMs?: number };
export type SandboxResponse = { ok: boolean; result?: unknown; error?: string; logs: string[]; durationMs: number };

export const SANDBOX_LIMITS = {
  maxCodeLength: 16_384,
  minTimeoutMs: 50,
  maxTimeoutMs: 5_000,
  defaultTimeoutMs: 1_500,
  maxInputBytes: 65_536,
  maxOutputBytes: 65_536,
  maxMemoryBytes: 32 * 1024 * 1024,
  maxLogs: 50,
  maxLogChars: 512,
} as const;

/**
 * Runs user code in QuickJS compiled to WebAssembly. The guest has its own heap and
 * globals and receives no host objects: data crosses the boundary only as strings.
 */
export async function executeSandboxedCode(request: SandboxRequest): Promise<SandboxResponse> {
  const startedAt = Date.now();
  const logs: string[] = [];
  const fail = (error: string): SandboxResponse => ({ ok: false, error, logs, durationMs: Date.now() - startedAt });

  if (request.code.length > SANDBOX_LIMITS.maxCodeLength) return fail('Code is too long.');
  const input = JSON.stringify(request.input ?? {});
  if (Buffer.byteLength(input) > SANDBOX_LIMITS.maxInputBytes) return fail('Input is too large for the sandbox.');
  const timeoutMs = Math.min(
    Math.max(Math.trunc(request.timeoutMs ?? SANDBOX_LIMITS.defaultTimeoutMs), SANDBOX_LIMITS.minTimeoutMs),
    SANDBOX_LIMITS.maxTimeoutMs,
  );

  const QuickJS = await getQuickJS();
  const runtime = QuickJS.newRuntime();
  runtime.setMemoryLimit(SANDBOX_LIMITS.maxMemoryBytes);
  runtime.setMaxStackSize(512 * 1024);
  const vm = runtime.newContext();
  try {
    const log = vm.newFunction('__log', (line) => {
      if (logs.length < SANDBOX_LIMITS.maxLogs) logs.push(vm.getString(line).slice(0, SANDBOX_LIMITS.maxLogChars));
    });
    vm.setProp(vm.global, '__log', log);
    log.dispose();
    runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + timeoutMs));

    const source = `"use strict";
      const console = (() => {
        const send = __log;
        const show = (v) => { if (typeof v === 'string') return v; try { return String(JSON.stringify(v)); } catch { return '[Unserializable]'; } };
        const at = (level) => (...args) => send('[' + level + '] ' + args.map(show).join(' '));
        return Object.freeze({ log: at('log'), info: at('info'), warn: at('warn'), error: at('error') });
      })();
      JSON.stringify((function (input) {\n${request.code}\n})(JSON.parse(${JSON.stringify(input)}))) ?? 'null';`;

    const evaluated = vm.evalCode(source);
    if (evaluated.error) {
      const dumped = vm.dump(evaluated.error);
      evaluated.error.dispose();
      const message = String(dumped?.message ?? dumped ?? 'Sandbox execution failed.');
      return fail(message === 'interrupted' ? 'Script execution timed out.' : message);
    }
    const text = vm.getString(evaluated.value);
    evaluated.value.dispose();
    if (Buffer.byteLength(text) > SANDBOX_LIMITS.maxOutputBytes) return fail('Output is too large.');
    return { ok: true, result: JSON.parse(text), logs, durationMs: Date.now() - startedAt };
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Sandbox execution failed.');
  } finally {
    try { vm.dispose(); runtime.dispose(); } catch { /* guest ran out of memory; the runtime is discarded */ }
  }
}
