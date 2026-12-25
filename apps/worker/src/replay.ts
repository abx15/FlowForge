type Log = { nodeId: string; message: string; at: string };

/** Re-applies a succeeded step's effect on workflow state without running the node again. */
export function replayStep(
  nodeId: string,
  nodeType: string,
  config: Record<string, unknown>,
  output: unknown,
  state: Record<string, unknown>,
): { logs: Log[]; branch?: boolean } {
  const result = (output ?? {}) as Record<string, any>;
  const at = new Date().toISOString();
  const logs: Log[] = [];
  let branch: boolean | undefined;
  if (nodeType === 'data.set') state[result.key] = result.value;
  else if (nodeType === 'data.get' && typeof config.outputKey === 'string' && config.outputKey.trim()) state[config.outputKey] = result.value;
  else if (nodeType === 'logic.condition') {
    branch = Boolean(result.passed);
    state[`condition:${nodeId}`] = branch;
  } else if (nodeType === 'output.log') logs.push({ nodeId, message: result.message, at });
  else if (nodeType === 'ai.generate') state[result.outputKey] = result.text;
  else if (nodeType === 'code.run') {
    state[result.outputKey] = result.result;
    for (const message of result.logs ?? []) logs.push({ nodeId, message, at });
  } else if (nodeType === 'http.request') state[result.outputKey] = result.body;
  return { logs, branch };
}
