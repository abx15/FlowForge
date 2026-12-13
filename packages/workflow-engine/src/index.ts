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

export const SUPPORTED_NODE_TYPES = [
  'trigger.manual',
  'data.set',
  'data.get',
  'logic.condition',
  'output.log',
  'ai.generate',
  'code.run',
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

export function topologicalOrder(nodes: GraphNode[], edges: GraphEdge[]): GraphNode[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const incoming = new Map(nodes.map((node) => [node.id, 0]));
  const outgoing = new Map(nodes.map((node) => [node.id, [] as string[]]));

  for (const edge of edges) {
    if (!byId.has(edge.source) || !byId.has(edge.target)) {
      throw new Error('Workflow graph contains an edge connected to a missing node.');
    }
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

  if (ordered.length !== nodes.length) {
    throw new Error('Workflow graph contains a cycle.');
  }

  return ordered;
}

export function evaluateCondition(actual: unknown, operator: string, expected: unknown): boolean {
  if (operator === 'exists') return actual !== undefined && actual !== null && actual !== '';
  if (operator === 'equals') return String(actual ?? '') === String(expected ?? '');
  if (operator === 'not_equals') return String(actual ?? '') !== String(expected ?? '');
  if (operator === 'contains') return String(actual ?? '').includes(String(expected ?? ''));
  if (operator === 'greater_than') return Number(actual) > Number(expected);
  if (operator === 'less_than') return Number(actual) < Number(expected);
  throw new Error(`Unsupported condition operator: ${operator}`);
}

export function isConditionEdgeEnabled(edge: GraphEdge, branchResult: boolean): boolean {
  if (!edge.sourceHandle) return true;
  const handle = edge.sourceHandle.toLowerCase();
  if (handle === 'true' || handle === 'yes' || handle === '1') return branchResult;
  if (handle === 'false' || handle === 'no' || handle === '0') return !branchResult;
  return true;
}

export function interpolateTemplate(template: string, state: Record<string, unknown>): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_match, key: string) => {
    const value = state[key];
    if (value === undefined || value === null) return '';
    return typeof value === 'string' ? value : JSON.stringify(value) ?? String(value);
  });
}
