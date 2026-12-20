export type GraphNode = { id: string; type?: string; data?: Record<string, unknown> };
export type GraphEdge = { id?: string; source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null };
export type WorkflowGraph = { nodes?: GraphNode[]; edges?: GraphEdge[] };

export function resolveNodeType(node: GraphNode): string {
  if (typeof node.data?.nodeType === 'string') return node.data.nodeType;
  if (node.type === 'input' || node.type === 'manual-trigger') return 'trigger.manual';
  if (node.type === 'default' || node.type === 'output' || node.type === 'log' || !node.type) return 'output.log';
  if (node.type === 'condition') return 'logic.condition';
  throw new Error(`Unsupported workflow node type: ${node.type}`);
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

export function evaluateCondition(actual: unknown, operator: string, expected: unknown): boolean {
  switch (operator) {
    case 'exists': return actual !== undefined && actual !== null;
    case 'equals': return actual === expected;
    case 'not_equals': return actual !== expected;
    case 'contains':
      return typeof actual === 'string'
        ? actual.includes(String(expected ?? ''))
        : Array.isArray(actual) && actual.includes(expected);
    case 'greater_than': return typeof actual === 'number' && typeof expected === 'number' && actual > expected;
    case 'less_than': return typeof actual === 'number' && typeof expected === 'number' && actual < expected;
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
