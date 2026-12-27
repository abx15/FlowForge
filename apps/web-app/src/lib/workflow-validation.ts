export type EditorNode = { id: string; type?: string; data?: Record<string, unknown> };
export type EditorEdge = { source: string; target: string; sourceHandle?: string | null };

const SUPPORTED = new Set([
  'trigger.manual', 'data.set', 'data.get', 'logic.condition', 'output.log',
  'ai.generate', 'code.run', 'http.request', 'slack.message.send', 'github.repository.dispatch', 'google.sheets.append', 'gmail.message.send',
]);
const CONDITION_OPERATORS = new Set(['exists', 'equals', 'not_equals', 'contains', 'greater_than', 'less_than']);

function nodeType(node: EditorNode) {
  return typeof node.data?.nodeType === 'string'
    ? node.data.nodeType
    : node.type === 'input' ? 'trigger.manual' : 'output.log';
}

/** Fast client-side feedback; the API remains the authoritative validator. */
export function validateEditorGraph(nodes: EditorNode[], edges: EditorEdge[]): string[] {
  const errors: string[] = [];
  if (!nodes.length) return ['Add at least one node.'];
  if (nodes.length > 500) errors.push('A workflow can contain at most 500 nodes.');
  if (edges.length > 1500) errors.push('A workflow can contain at most 1,500 connections.');
  const byId = new Map<string, EditorNode>();
  for (const node of nodes) {
    if (byId.has(node.id)) errors.push(`Duplicate node ID: ${node.id}.`);
    byId.set(node.id, node);
    const type = nodeType(node);
    const data = node.data ?? {};
    if (!SUPPORTED.has(type)) errors.push(`Node ${node.id} uses unsupported type ${type}.`);
    if (['data.set', 'data.get', 'logic.condition'].includes(type) && (typeof data.key !== 'string' || !data.key.trim())) {
      errors.push(`${type} node ${node.id} needs a state key.`);
    }
    if (type === 'logic.condition' && (typeof data.operator !== 'string' || !CONDITION_OPERATORS.has(data.operator))) {
      errors.push(`Condition node ${node.id} needs a supported operator.`);
    }
    if (type === 'ai.generate') {
      if (typeof data.credentialId !== 'string' || !data.credentialId.trim()) errors.push(`AI node ${node.id} needs a credential.`);
      if (typeof data.model !== 'string' || !data.model.trim() || data.model.length > 120) errors.push(`AI node ${node.id} needs a valid model.`);
      if (typeof data.prompt !== 'string' || !data.prompt.trim() || data.prompt.length > 20000) errors.push(`AI node ${node.id} needs a prompt under 20,000 characters.`);
      if (typeof data.outputKey !== 'string' || !data.outputKey.trim() || data.outputKey.length > 80) errors.push(`AI node ${node.id} needs an output key.`);
    }
    if (type === 'gmail.message.send') {
      if (typeof data.credentialId !== 'string' || !data.credentialId.trim()) errors.push(`Gmail node ${node.id} needs a Gmail OAuth credential.`);
      if (typeof data.to !== 'string' || !data.to.trim() || data.to.length > 254) errors.push(`Gmail node ${node.id} needs a recipient under 254 characters.`);
      if (typeof data.subject !== 'string' || !data.subject.trim() || data.subject.length > 998 || /[\r\n]/.test(data.subject)) errors.push(`Gmail node ${node.id} needs a subject under 998 characters without line breaks.`);
      if (typeof data.body !== 'string' || !data.body.trim() || data.body.length > 50000) errors.push(`Gmail node ${node.id} needs a message body under 50,000 characters.`);
      if (data.outputKey !== undefined && (typeof data.outputKey !== 'string' || !data.outputKey.trim() || data.outputKey.length > 80)) errors.push(`Gmail node ${node.id} has an invalid output key.`);
    }
    if (type === 'google.sheets.append') {
      if (typeof data.credentialId !== 'string' || !data.credentialId.trim()) errors.push(`Google Sheets node ${node.id} needs a service-account credential.`);
      if (typeof data.spreadsheetId !== 'string' || !/^[A-Za-z0-9_-]{10,200}$/.test(data.spreadsheetId)) errors.push(`Google Sheets node ${node.id} needs a valid spreadsheet ID.`);
      if (typeof data.range !== 'string' || !/^[A-Za-z0-9_ ]{1,100}(?:![A-Z]{1,3}[1-9][0-9]*(?::[A-Z]{1,3}[1-9][0-9]*)?)?$/.test(data.range)) errors.push(`Google Sheets node ${node.id} needs a valid range.`);
      if (typeof data.values !== 'string' || !data.values.trim() || data.values.length > 20000) errors.push(`Google Sheets node ${node.id} needs a JSON values array under 20,000 characters.`);
      else {
        try {
          const rows = JSON.parse(data.values);
          if (!Array.isArray(rows) || rows.length < 1 || rows.length > 500 || rows.some((row: unknown) => !Array.isArray(row) || row.length > 100 || row.some((cell: unknown) => cell !== null && !['string', 'number', 'boolean'].includes(typeof cell)))) errors.push(`Google Sheets node ${node.id} needs a 2D array with up to 500 rows and 100 scalar cells per row.`);
        } catch { errors.push(`Google Sheets node ${node.id} values must be valid JSON.`); }
      }
      if (data.outputKey !== undefined && (typeof data.outputKey !== 'string' || !data.outputKey.trim() || data.outputKey.length > 80)) errors.push(`Google Sheets node ${node.id} has an invalid output key.`);
    }
    if (type === 'github.repository.dispatch') {
      if (typeof data.credentialId !== 'string' || !data.credentialId.trim()) errors.push(`GitHub dispatch node ${node.id} needs a GitHub credential.`);
      if (typeof data.owner !== 'string' || !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(data.owner)) errors.push(`GitHub dispatch node ${node.id} needs a valid owner.`);
      if (typeof data.repository !== 'string' || !/^[A-Za-z0-9_.-]{1,100}$/.test(data.repository)) errors.push(`GitHub dispatch node ${node.id} needs a valid repository name.`);
      if (typeof data.eventType !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(data.eventType)) errors.push(`GitHub dispatch node ${node.id} needs a valid event type.`);
      if (data.payload !== undefined && (typeof data.payload !== 'string' || data.payload.length > 20000)) errors.push(`GitHub dispatch node ${node.id} payload must be JSON text under 20,000 characters.`);
      if (data.outputKey !== undefined && (typeof data.outputKey !== 'string' || !data.outputKey.trim() || data.outputKey.length > 80)) errors.push(`GitHub dispatch node ${node.id} has an invalid output key.`);
    }
    if (type === 'slack.message.send') {
      if (typeof data.credentialId !== 'string' || !data.credentialId.trim()) errors.push(`Slack node ${node.id} needs a Slack credential.`);
      if (typeof data.channel !== 'string' || !data.channel.trim() || data.channel.length > 200) errors.push(`Slack node ${node.id} needs a channel under 200 characters.`);
      if (typeof data.text !== 'string' || !data.text.trim() || data.text.length > 40000) errors.push(`Slack node ${node.id} needs message text under 40,000 characters.`);
      if (data.outputKey !== undefined && (typeof data.outputKey !== 'string' || !data.outputKey.trim() || data.outputKey.length > 80)) errors.push(`Slack node ${node.id} has an invalid output key.`);
    }
    if (type === 'code.run' && (typeof data.code !== 'string' || !data.code.trim() || data.code.length > 16384)) {
      errors.push(`Code node ${node.id} needs code under 16,384 characters.`);
    }
    if (type === 'http.request' && (typeof data.url !== 'string' || !/^https?:\/\//i.test(data.url) || data.url.length > 2048)) {
      errors.push(`HTTP node ${node.id} needs a valid http(s) URL.`);
    }
  }
  const triggers = nodes.filter((node) => nodeType(node) === 'trigger.manual').map((node) => node.id);
  if (!triggers.length) errors.push('Add at least one Manual Trigger node.');
  const incoming = new Map(nodes.map((node) => [node.id, 0]));
  const outgoing = new Map(nodes.map((node) => [node.id, [] as string[]]));
  for (const edge of edges) {
    const source = byId.get(edge.source);
    if (!source || !byId.has(edge.target)) { errors.push('A connection references a node that does not exist.'); continue; }
    if (edge.source === edge.target) { errors.push('A node cannot connect to itself.'); continue; }
    if (nodeType(source) === 'logic.condition' && edge.sourceHandle && !['true', 'false', 'yes', 'no', '1', '0'].includes(edge.sourceHandle.toLowerCase())) {
      errors.push('Condition connections must use TRUE or FALSE handles.');
    }
    outgoing.get(edge.source)!.push(edge.target);
    incoming.set(edge.target, (incoming.get(edge.target) ?? 0) + 1);
  }
  const degrees = new Map(incoming);
  const queue = nodes.filter((node) => degrees.get(node.id) === 0).map((node) => node.id);
  const visited = new Set<string>();
  while (queue.length) {
    const id = queue.shift()!;
    visited.add(id);
    for (const target of outgoing.get(id) ?? []) {
      degrees.set(target, (degrees.get(target) ?? 0) - 1);
      if (degrees.get(target) === 0) queue.push(target);
    }
  }
  if (visited.size !== nodes.length) errors.push('Workflow graph contains a cycle.');
  const reachable = new Set(triggers);
  const pending = [...triggers];
  while (pending.length) {
    const id = pending.shift()!;
    for (const target of outgoing.get(id) ?? []) {
      if (!reachable.has(target)) { reachable.add(target); pending.push(target); }
    }
  }
  if (reachable.size !== nodes.length) errors.push('Connect every node to a Manual Trigger.');
  return [...new Set(errors)].slice(0, 20);
}
