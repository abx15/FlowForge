export type GraphNode = {
  id: string;
  type?: string;
  data?: Record<string, unknown>;
};

export type GraphEdge = {
  id?: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
};

export type WorkflowGraph = { nodes?: GraphNode[]; edges?: GraphEdge[] };

export const SUPPORTED_NODE_TYPES = [
  'trigger.manual',
  'data.set',
  'data.get',
  'logic.condition',
  'output.log',
  'ai.generate',
  'code.run',
  'http.request',
] as const;

export const CONDITION_OPERATORS = [
  'exists',
  'equals',
  'not_equals',
  'contains',
  'greater_than',
  'less_than',
] as const;

export function resolveNodeType(node: GraphNode): string {
  if (typeof node.data?.nodeType === 'string') return node.data.nodeType;
  return node.type === 'input' ? 'trigger.manual' : 'output.log';
}

export function orderGraph(nodes: GraphNode[], edges: GraphEdge[]) {
  if (!nodes.length) throw new Error('Cannot execute an empty workflow.');
  if (nodes.length > 500 || edges.length > 1500) throw new Error('Workflow exceeds the current execution graph limits.');
  const byId = new Map<string, GraphNode>();
  for (const node of nodes) {
    if (!node.id || byId.has(node.id)) throw new Error('Workflow contains a missing or duplicate node id.');
    byId.set(node.id, node);
  }
  const incoming = new Map(nodes.map((node) => [node.id, 0]));
  const outgoing = new Map(nodes.map((node) => [node.id, [] as string[]]));
  for (const edge of edges) {
    if (!byId.has(edge.source) || !byId.has(edge.target)) throw new Error('Workflow graph contains an edge connected to a missing node.');
    if (edge.source === edge.target) throw new Error('A node cannot connect to itself.');
    outgoing.get(edge.source)!.push(edge.target);
    incoming.set(edge.target, incoming.get(edge.target)! + 1);
  }
  const ready = nodes.filter((node) => incoming.get(node.id) === 0).map((node) => node.id);
  const ordered: GraphNode[] = [];
  while (ready.length) {
    const id = ready.shift()!;
    ordered.push(byId.get(id)!);
    for (const target of outgoing.get(id)!) {
      incoming.set(target, incoming.get(target)! - 1);
      if (incoming.get(target) === 0) ready.push(target);
    }
  }
  if (ordered.length !== nodes.length) throw new Error('Workflow graph contains a cycle.');
  return ordered;
}

const asText = (value: unknown): string =>
  typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value ?? '');

export function toNumber(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function evaluateCondition(actual: unknown, operator: string, expected: unknown): boolean {
  switch (operator) {
    case 'exists': return actual !== undefined && actual !== null;
    case 'equals': return actual !== undefined && asText(actual) === asText(expected);
    case 'not_equals': return actual === undefined || asText(actual) !== asText(expected);
    case 'contains':
      if (Array.isArray(actual)) return actual.some((item) => asText(item) === asText(expected));
      return typeof actual === 'string' && actual.includes(asText(expected));
    case 'greater_than':
    case 'less_than': {
      const left = toNumber(actual);
      const right = toNumber(expected);
      if (left === undefined || right === undefined) return false;
      return operator === 'greater_than' ? left > right : left < right;
    }
    default: throw new Error(`Unsupported condition operator: ${operator}`);
  }
}

export function isConditionEdgeEnabled(edge: GraphEdge, result: boolean): boolean {
  if (!edge.sourceHandle) return true;
  const handle = edge.sourceHandle.toLowerCase();
  if (['true', 'yes', '1'].includes(handle)) return result;
  if (['false', 'no', '0'].includes(handle)) return !result;
  throw new Error(`Unsupported condition branch handle: ${edge.sourceHandle}`);
}

export function interpolateTemplate(template: string, state: Record<string, unknown>): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_match, key: string) => {
    const value = state[key];
    if (value === undefined || value === null) return '';
    return typeof value === 'string' ? value : JSON.stringify(value) ?? String(value);
  });
}

/** Kept for existing callers. */
export const topologicalOrder = orderGraph;
