import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';

const nodeSchema = z.object({
  id: z.string().min(1).max(128),
  type: z.string().optional(),
  position: z.object({ x: z.number().finite(), y: z.number().finite() }).optional(),
  data: z.record(z.string(), z.unknown()).optional(),
}).passthrough();

const edgeSchema = z.object({
  id: z.string().optional(),
  source: z.string().min(1).max(128),
  target: z.string().min(1).max(128),
  sourceHandle: z.string().nullable().optional(),
  targetHandle: z.string().nullable().optional(),
}).passthrough();

const graphSchema = z.object({
  nodes: z.array(nodeSchema).max(500),
  edges: z.array(edgeSchema).max(1500),
  viewport: z.object({ x: z.number().finite(), y: z.number().finite(), zoom: z.number().positive().finite() }).optional(),
}).passthrough();

const nodeTypeOf = (node: z.infer<typeof nodeSchema>) =>
  typeof node.data?.nodeType === 'string' ? node.data.nodeType : node.type === 'input' ? 'trigger.manual' : 'output.log';

const supportedNodeTypes = new Set(['trigger.manual', 'data.set', 'data.get', 'logic.condition', 'output.log', 'ai.generate', 'code.run', 'http.request', 'slack.message.send', 'github.repository.dispatch', 'google.sheets.append', 'gmail.message.send']);
const conditionOperators = new Set(['exists', 'equals', 'not_equals', 'contains', 'greater_than', 'less_than']);

export function validateWorkflowGraph(value: unknown) {
  const parsed = graphSchema.safeParse(value);
  if (!parsed.success) {
    throw new BadRequestException({
      message: 'Workflow graph has an invalid structure.',
      issues: parsed.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    });
  }
  const graph = parsed.data;
  if (graph.nodes.length === 0) throw new BadRequestException('A workflow must contain at least one node.');
  const nodesById = new Map<string, (typeof graph.nodes)[number]>();
  for (const node of graph.nodes) {
    if (nodesById.has(node.id)) throw new BadRequestException(`Duplicate node id: ${node.id}`);
    nodesById.set(node.id, node);
    const nodeType = nodeTypeOf(node);
    if (!supportedNodeTypes.has(nodeType)) throw new BadRequestException(`Unsupported node type: ${nodeType}`);
    const data = node.data ?? {};
    if ((nodeType === 'data.set' || nodeType === 'data.get' || nodeType === 'logic.condition') &&
        (typeof data.key !== 'string' || !data.key.trim())) {
      throw new BadRequestException(`${nodeType} node ${node.id} requires a key.`);
    }
    if (nodeType === 'logic.condition' &&
        (typeof data.operator !== 'string' || !conditionOperators.has(data.operator))) {
      throw new BadRequestException(`Condition node ${node.id} has an unsupported operator.`);
    }
    if (nodeType === 'http.request') {
      if (typeof data.url !== 'string' || !/^https?:\/\//i.test(data.url) || data.url.length > 2048) throw new BadRequestException(`HTTP node ${node.id} requires an http(s) URL.`);
      if (data.method !== undefined && !['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(String(data.method))) throw new BadRequestException(`HTTP node ${node.id} has an unsupported method.`);
      if (data.body !== undefined && (typeof data.body !== 'string' || data.body.length > 20000)) throw new BadRequestException(`HTTP node ${node.id} body must be text under 20,000 characters.`);
    }
    if (nodeType === 'ai.generate') {
      if (typeof data.credentialId !== 'string' || !data.credentialId.trim()) throw new BadRequestException(`AI node ${node.id} requires a credential.`);
      if (typeof data.model !== 'string' || !data.model.trim() || data.model.length > 120) throw new BadRequestException(`AI node ${node.id} requires a valid model.`);
      if (typeof data.prompt !== 'string' || !data.prompt.trim() || data.prompt.length > 20000) throw new BadRequestException(`AI node ${node.id} requires a prompt under 20,000 characters.`);
      if (typeof data.outputKey !== 'string' || !data.outputKey.trim() || data.outputKey.length > 80) throw new BadRequestException(`AI node ${node.id} requires an output key.`);
    }
    if (nodeType === 'gmail.message.send') {
      if (typeof data.credentialId !== 'string' || !data.credentialId.trim()) throw new BadRequestException(`Gmail node ${node.id} requires a Gmail OAuth credential.`);
      if (typeof data.to !== 'string' || !data.to.trim() || data.to.length > 254) throw new BadRequestException(`Gmail node ${node.id} requires a recipient address under 254 characters.`);
      if (typeof data.subject !== 'string' || !data.subject.trim() || data.subject.length > 998 || /[\r\n]/.test(data.subject)) throw new BadRequestException(`Gmail node ${node.id} requires a subject under 998 characters without line breaks.`);
      if (typeof data.body !== 'string' || !data.body.trim() || data.body.length > 50000) throw new BadRequestException(`Gmail node ${node.id} requires a message body under 50,000 characters.`);
      if (data.outputKey !== undefined && (typeof data.outputKey !== 'string' || !data.outputKey.trim() || data.outputKey.length > 80)) throw new BadRequestException(`Gmail node ${node.id} has an invalid output key.`);
    }
    if (nodeType === 'google.sheets.append') {
      if (typeof data.credentialId !== 'string' || !data.credentialId.trim()) throw new BadRequestException(`Google Sheets node ${node.id} requires a service-account credential.`);
      if (typeof data.spreadsheetId !== 'string' || !/^[A-Za-z0-9_-]{10,200}$/.test(data.spreadsheetId)) throw new BadRequestException(`Google Sheets node ${node.id} has an invalid spreadsheet ID.`);
      if (typeof data.range !== 'string' || !/^[A-Za-z0-9_ ]{1,100}(?:![A-Z]{1,3}[1-9][0-9]*(?::[A-Z]{1,3}[1-9][0-9]*)?)?$/.test(data.range)) throw new BadRequestException(`Google Sheets node ${node.id} has an invalid sheet range.`);
      if (typeof data.values !== 'string' || !data.values.trim() || data.values.length > 20000) throw new BadRequestException(`Google Sheets node ${node.id} requires a JSON values array under 20,000 characters.`);
      let rows: unknown;
      try { rows = JSON.parse(data.values); } catch { throw new BadRequestException(`Google Sheets node ${node.id} values must be valid JSON.`); }
      if (!Array.isArray(rows) || rows.length < 1 || rows.length > 500 || rows.some((row) => !Array.isArray(row) || row.length > 100 || row.some((cell) => cell !== null && !['string', 'number', 'boolean'].includes(typeof cell)))) {
        throw new BadRequestException(`Google Sheets node ${node.id} values must be a 2D array of up to 500 rows and 100 scalar cells per row.`);
      }
      if (data.outputKey !== undefined && (typeof data.outputKey !== 'string' || !data.outputKey.trim() || data.outputKey.length > 80)) throw new BadRequestException(`Google Sheets node ${node.id} has an invalid output key.`);
    }
    if (nodeType === 'github.repository.dispatch') {
      if (typeof data.credentialId !== 'string' || !data.credentialId.trim()) throw new BadRequestException(`GitHub dispatch node ${node.id} requires a GitHub credential.`);
      if (typeof data.owner !== 'string' || !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(data.owner)) throw new BadRequestException(`GitHub dispatch node ${node.id} has an invalid owner.`);
      if (typeof data.repository !== 'string' || !/^[A-Za-z0-9_.-]{1,100}$/.test(data.repository)) throw new BadRequestException(`GitHub dispatch node ${node.id} has an invalid repository name.`);
      if (typeof data.eventType !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(data.eventType)) throw new BadRequestException(`GitHub dispatch node ${node.id} has an invalid event type.`);
      if (data.payload !== undefined && (typeof data.payload !== 'string' || data.payload.length > 20000)) throw new BadRequestException(`GitHub dispatch node ${node.id} payload must be JSON text under 20,000 characters.`);
      if (data.outputKey !== undefined && (typeof data.outputKey !== 'string' || !data.outputKey.trim() || data.outputKey.length > 80)) throw new BadRequestException(`GitHub dispatch node ${node.id} has an invalid output key.`);
    }
    if (nodeType === 'slack.message.send') {
      if (typeof data.credentialId !== 'string' || !data.credentialId.trim()) throw new BadRequestException(`Slack node ${node.id} requires a Slack credential.`);
      if (typeof data.channel !== 'string' || !data.channel.trim() || data.channel.length > 200) throw new BadRequestException(`Slack node ${node.id} requires a channel under 200 characters.`);
      if (typeof data.text !== 'string' || !data.text.trim() || data.text.length > 40000) throw new BadRequestException(`Slack node ${node.id} requires message text under 40,000 characters.`);
      if (data.outputKey !== undefined && (typeof data.outputKey !== 'string' || !data.outputKey.trim() || data.outputKey.length > 80)) throw new BadRequestException(`Slack node ${node.id} has an invalid output key.`);
    }
    if (nodeType === 'code.run') {
      if (typeof data.code !== 'string' || !data.code.trim() || data.code.length > 16384) {
        throw new BadRequestException(`Code node ${node.id} requires code under 16,384 characters.`);
      }
      if (data.outputKey !== undefined && (typeof data.outputKey !== 'string' || !data.outputKey.trim() || data.outputKey.length > 80)) {
        throw new BadRequestException(`Code node ${node.id} has an invalid output key.`);
      }
      if (data.timeoutMs !== undefined && (typeof data.timeoutMs !== 'number' || !Number.isInteger(data.timeoutMs) || data.timeoutMs < 50 || data.timeoutMs > 5000)) {
        throw new BadRequestException(`Code node ${node.id} timeoutMs must be an integer between 50 and 5000.`);
      }
    }
  }

  const triggerIds = graph.nodes.filter((node) => nodeTypeOf(node) === 'trigger.manual').map((node) => node.id);
  if (!triggerIds.length) throw new BadRequestException('Add at least one Manual Trigger node before saving or publishing.');

  const incoming = new Map(graph.nodes.map((node) => [node.id, 0]));
  const outgoing = new Map(graph.nodes.map((node) => [node.id, [] as string[]]));
  for (const edge of graph.edges) {
    const source = nodesById.get(edge.source);
    if (!source || !nodesById.has(edge.target)) throw new BadRequestException('An edge references a node that does not exist.');
    if (edge.source === edge.target) throw new BadRequestException('A node cannot connect to itself.');
    if (nodeTypeOf(source) === 'logic.condition' && edge.sourceHandle) {
      if (!['true', 'false', 'yes', 'no', '1', '0'].includes(edge.sourceHandle.toLowerCase())) {
        throw new BadRequestException('Condition branches must use true/false source handles.');
      }
    }
    outgoing.get(edge.source)!.push(edge.target);
    incoming.set(edge.target, incoming.get(edge.target)! + 1);
  }

  const queue = graph.nodes.filter((node) => incoming.get(node.id) === 0).map((node) => node.id);
  const visited = new Set<string>();
  while (queue.length) {
    const id = queue.shift()!;
    visited.add(id);
    for (const target of outgoing.get(id)!) {
      incoming.set(target, incoming.get(target)! - 1);
      if (incoming.get(target) === 0) queue.push(target);
    }
  }
  if (visited.size !== graph.nodes.length) throw new BadRequestException('Workflow graph contains a cycle.');
  const reachable = new Set<string>(triggerIds);
  const pending = [...triggerIds];
  while (pending.length) {
    const id = pending.shift()!;
    for (const target of outgoing.get(id)!) {
      if (!reachable.has(target)) { reachable.add(target); pending.push(target); }
    }
  }
  if (reachable.size !== graph.nodes.length) throw new BadRequestException('Every workflow node must be connected to a Manual Trigger.');
  return graph;
}
