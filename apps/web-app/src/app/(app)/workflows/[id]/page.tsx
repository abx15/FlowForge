'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  ReactFlow, addEdge, Background, Controls, Handle, MiniMap, Position,
  useEdgesState, useNodesState, type Connection, type Edge, type Node, type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useWorkspace } from '../../../../lib/workspace-context';
import { validateEditorGraph } from '../../../../lib/workflow-validation';

type FlowNodeData = {
  label: string;
  nodeType: string;
  key?: string;
  value?: unknown;
  operator?: string;
  message?: string;
  outputKey?: string;
  credentialId?: string;
  model?: string;
  prompt?: string;
  code?: string;
  url?: string;
  method?: string;
  body?: string;
  channel?: string;
  text?: string;
  owner?: string;
  repository?: string;
  eventType?: string;
  payload?: string;
  spreadsheetId?: string;
  range?: string;
  values?: string;
  to?: string;
  subject?: string;
  body?: string;
};
type WorkflowSchedule = { id: string; name?: string | null; cronExpression: string; timezone: string; enabled: boolean; nextRunAt: string; lastRunAt?: string | null; _count?: { runs: number } };
type ScheduleRun = { id: string; scheduledFor: string; status: string; executionId?: string | null; error?: unknown };
type WebhookEndpoint = { id: string; name: string; enabled: boolean; lastReceivedAt?: string | null; createdAt: string; _count?: { deliveries: number } };
type WebhookDelivery = { id: string; idempotencyKey: string; status: string; executionId?: string | null; error?: { message?: string } | null; attempts: number; lastError?: string | null; receivedAt: string };
type CredentialOption = { id: string; name: string; provider: string };
type SavedWorkflow = {
  message?: string;
  id: string;
  name: string;
  status: string;
  versions: Array<{ version: number; publishedAt?: string | null; graph: { nodes?: Node<FlowNodeData>[]; edges?: Edge[] } }>;
};

const initialNodes: Node<FlowNodeData>[] = [
  { id: 'trigger-1', type: 'input', position: { x: 80, y: 130 }, data: { label: 'Manual Trigger', nodeType: 'trigger.manual' } },
];
const initialEdges: Edge[] = [];

function ConditionNode({ data }: NodeProps<Node<FlowNodeData>>) {
  return (
    <div style={{ minWidth: 190, padding: 14, border: '1px solid #c7d9ce', borderRadius: 12, background: '#fff', boxShadow: '0 6px 20px #183d2912' }}>
      <Handle type="target" position={Position.Top} />
      <strong style={{ display: 'block', fontSize: 12, color: '#19372d' }}>{data.label || 'Condition'}</strong>
      <small style={{ display: 'block', marginTop: 6, color: '#718078' }}>{data.key} · {data.operator}</small>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 12, fontSize: 10, color: '#1d8069' }}>
        <span>TRUE</span><span>FALSE</span>
      </div>
      <Handle type="source" id="true" position={Position.Bottom} style={{ left: '28%', background: '#1d8069' }} />
      <Handle type="source" id="false" position={Position.Bottom} style={{ left: '72%', background: '#b56c43' }} />
    </div>
  );
}
const nodeTypes = { condition: ConditionNode };

export default function WorkflowEditorPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { workspaceId: ctxWorkspaceId, loading: shellLoading } = useWorkspace();
  const [workflow, setWorkflow] = useState<SavedWorkflow | null>(null);
  const [history, setHistory] = useState<Array<{ id: string; version: number; publishedAt?: string | null; createdAt: string }>>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [showSchedules, setShowSchedules] = useState(false);
  const [schedules, setSchedules] = useState<WorkflowSchedule[]>([]);
  const [scheduleCron, setScheduleCron] = useState('0 9 * * 1-5');
  const [scheduleTimezone, setScheduleTimezone] = useState('Asia/Kolkata');
  const [scheduleBusy, setScheduleBusy] = useState(false);
  const [scheduleRuns, setScheduleRuns] = useState<ScheduleRun[]>([]);
  const [selectedScheduleId, setSelectedScheduleId] = useState<string | null>(null);
  const [showWebhooks, setShowWebhooks] = useState(false);
  const [webhooks, setWebhooks] = useState<WebhookEndpoint[]>([]);
  const [webhookName, setWebhookName] = useState('Incoming webhook');
  const [webhookBusy, setWebhookBusy] = useState(false);
  const [newWebhookSecret, setNewWebhookSecret] = useState<{ webhookUrl: string; signingSecret: string } | null>(null);
  const [webhookDeliveries, setWebhookDeliveries] = useState<WebhookDelivery[]>([]);
  const [selectedWebhookId, setSelectedWebhookId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node<FlowNodeData>>(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(initialEdges);
  const [workspaceId, setWorkspaceId] = useState('');
  const [credentials, setCredentials] = useState<CredentialOption[]>([]);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [message, setMessage] = useState('');
  const [running, setRunning] = useState(false);
  const [newNodeType, setNewNodeType] = useState('output.log');
  const [newLabel, setNewLabel] = useState('Log message');
  const [newKey, setNewKey] = useState('result');
  const [newValue, setNewValue] = useState('Hello from FlowForge');
  const [newOperator, setNewOperator] = useState('equals');
  const [newCredentialId, setNewCredentialId] = useState('');
  const [newModel, setNewModel] = useState('gpt-4o-mini');
  const [newPrompt, setNewPrompt] = useState('Summarize this information: {{payload}}');
  const [newOutputKey, setNewOutputKey] = useState('aiResult');
  const [newSlackChannel, setNewSlackChannel] = useState('general');
  const [newSlackText, setNewSlackText] = useState('Workflow completed: {{payload}}');
  const [newGithubOwner, setNewGithubOwner] = useState('');
  const [newGithubRepository, setNewGithubRepository] = useState('');
  const [newGithubEventType, setNewGithubEventType] = useState('flowforge.workflow.completed');
  const [newGithubPayload, setNewGithubPayload] = useState('{\n  "status": "completed"\n}');
  const [newSheetSpreadsheetId, setNewSheetSpreadsheetId] = useState('');
  const [newSheetRange, setNewSheetRange] = useState('Sheet1!A1');
  const [newSheetValues, setNewSheetValues] = useState('[["{{orderId}}", "{{status}}"]]');
  const [newGmailTo, setNewGmailTo] = useState('{{email}}');
  const [newGmailSubject, setNewGmailSubject] = useState('FlowForge workflow completed');
  const [newGmailBody, setNewGmailBody] = useState('Hello, your workflow completed successfully.');
  const [error, setError] = useState('');
  const [staleConflict, setStaleConflict] = useState(false);

  useEffect(() => {
    if (shellLoading || !ctxWorkspaceId) return;
    let alive = true;
    (async () => {
      try {
        const firstWorkspace = { id: ctxWorkspaceId };
        setWorkspaceId(firstWorkspace.id);
        const credentialsResponse = await fetch('/api/proxy/credentials', { headers: { 'x-workspace-id': firstWorkspace.id } });
        if (credentialsResponse.ok) {
          const credentialItems: CredentialOption[] = await credentialsResponse.json();
          setCredentials(credentialItems.filter((item) => ['openai', 'slack', 'github', 'google_service_account', 'gmail_oauth'].includes(item.provider)));
          if (credentialItems.some((item) => item.provider === 'openai')) setNewCredentialId(credentialItems.find((item) => item.provider === 'openai')!.id);
        }
        const response = await fetch('/api/proxy/workflows/' + params.id, { headers: { 'x-workspace-id': firstWorkspace.id } });
        if (!response.ok) throw new Error('Workflow could not be loaded.');
        const data: SavedWorkflow = await response.json();
        if (!alive) return;
        setWorkflow(data);
        const graph = data.versions?.[0]?.graph;
        if (graph?.nodes?.length) setNodes(graph.nodes);
        if (graph?.edges) setEdges(graph.edges);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : 'Unable to load workflow.');
      }
    })();
    return () => { alive = false; };
  }, [params.id, router, setEdges, setNodes, ctxWorkspaceId, shellLoading]);

  const handleNodesChange = useCallback((changes: Parameters<typeof onNodesChange>[0]) => {
    onNodesChange(changes);
    setDirty(true);
  }, [onNodesChange]);
  const handleEdgesChange = useCallback((changes: Parameters<typeof onEdgesChange>[0]) => {
    onEdgesChange(changes);
    setDirty(true);
  }, [onEdgesChange]);
  const validationErrors = useMemo(
    () => validateEditorGraph(
      nodes.map((node) => ({ id: node.id, type: node.type, data: node.data as unknown as Record<string, unknown> })),
      edges.map((edge) => ({ source: edge.source, target: edge.target, sourceHandle: edge.sourceHandle })),
    ),
    [nodes, edges],
  );

  useEffect(() => {
    if (!dirty) return;
    const warnBeforeLeave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warnBeforeLeave);
    return () => window.removeEventListener('beforeunload', warnBeforeLeave);
  }, [dirty]);

  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (dirty && !saving) void save();
      } else if (event.key === 'Escape' && selectedNodeId) {
        setSelectedNodeId(null);
      }
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, [dirty, saving, selectedNodeId]);

  const selectedNode = nodes.find((node) => node.id === selectedNodeId);
  const updateSelectedNode = (patch: Partial<FlowNodeData>) => {
    if (!selectedNodeId) return;
    setNodes((current) => current.map((node) => node.id === selectedNodeId ? { ...node, data: { ...node.data, ...patch } } : node));
    setDirty(true);
  };

  const onConnect = useCallback((connection: Connection) => {
    setEdges((current) => addEdge({ ...connection, animated: true }, current));
    setDirty(true);
  }, [setEdges]);

  function addAction() {
    const id = 'node-' + crypto.randomUUID();
    const data: FlowNodeData = { label: newLabel.trim() || newNodeType, nodeType: newNodeType };
    if (['data.set', 'data.get', 'logic.condition'].includes(newNodeType)) data.key = newKey.trim();
    if (newNodeType === 'data.set' || newNodeType === 'logic.condition') data.value = newValue;
    if (newNodeType === 'logic.condition') data.operator = newOperator;
    if (newNodeType === 'output.log') data.message = newLabel.trim() || 'Workflow step completed';
    if (newNodeType === 'ai.generate') {
      data.credentialId = newCredentialId;
      data.model = newModel.trim();
      data.prompt = newPrompt;
      data.outputKey = newOutputKey.trim();
    }
    if (newNodeType === 'code.run') {
      data.code = 'return { ok: true };';
      data.outputKey = 'codeResult';
    }
    if (newNodeType === 'gmail.message.send') {
      data.credentialId = newCredentialId;
      data.to = newGmailTo.trim();
      data.subject = newGmailSubject.trim();
      data.body = newGmailBody;
      data.outputKey = 'gmailMessage';
    }
    if (newNodeType === 'google.sheets.append') {
      data.credentialId = newCredentialId;
      data.spreadsheetId = newSheetSpreadsheetId.trim();
      data.range = newSheetRange.trim();
      data.values = newSheetValues;
      data.outputKey = 'sheetsAppend';
    }
    if (newNodeType === 'github.repository.dispatch') {
      data.credentialId = newCredentialId;
      data.owner = newGithubOwner.trim();
      data.repository = newGithubRepository.trim();
      data.eventType = newGithubEventType.trim();
      data.payload = newGithubPayload;
      data.outputKey = 'githubDispatch';
    }
    if (newNodeType === 'slack.message.send') {
      data.credentialId = newCredentialId;
      data.channel = newSlackChannel.trim();
      data.text = newSlackText;
      data.outputKey = 'slackMessage';
    }
    if (newNodeType === 'http.request') {
      data.url = 'https://api.github.com/zen';
      data.method = 'GET';
      data.outputKey = 'httpResult';
    }
    setSelectedNodeId(id);
    setNodes((current) => [...current, {
      id,
      position: { x: 320 + (current.length % 3) * 80, y: 170 + current.length * 35 },
      data,
      type: newNodeType === 'logic.condition' ? 'condition' : 'default',
    }]);
    setDirty(true);
  }

  async function save() {
    if (!workflow || !workspaceId) return;
    if (validationErrors.length) { setError(`Fix workflow validation errors first: ${validationErrors[0]}`); return; }
    setSaving(true); setMessage(''); setError('');
    try {
      const response = await fetch('/api/proxy/workflows/' + workflow.id, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', 'x-workspace-id': workspaceId },
        body: JSON.stringify({ graph: { nodes, edges, viewport: { x: 0, y: 0, zoom: 1 } }, expectedVersion: workflow.versions?.[0]?.version ?? 1 }),
      });
      const data = await response.json();
      if (response.status === 409) {
        setStaleConflict(true);
        setError('A newer workflow version was saved in another session. Reload the latest version before saving your changes.');
        return;
      }
      if (!response.ok) throw new Error(data.message ?? 'Save failed.');
      setStaleConflict(false);
      setWorkflow((current) => current ? { ...current, status: 'DRAFT', versions: [{ version: data.latestVersion, graph: { nodes, edges } }] } : current);
      setDirty(false);
      setMessage('New draft version saved.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to save workflow.');
    } finally { setSaving(false); }
  }

  async function reloadLatestVersion() {
    if (!workflow || !workspaceId) return;
    setSaving(true);
    setError('');
    try {
      const response = await fetch('/api/proxy/workflows/' + workflow.id, { headers: { 'x-workspace-id': workspaceId }, cache: 'no-store' });
      const data: SavedWorkflow = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not reload the latest workflow.');
      const graph = data.versions?.[0]?.graph;
      setNodes(graph?.nodes ?? []);
      setEdges(graph?.edges ?? []);
      setWorkflow(data);
      setDirty(false);
      setStaleConflict(false);
      setMessage('Latest saved version loaded. Your unsaved local canvas changes were replaced.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not reload the latest workflow.');
    } finally { setSaving(false); }
  }

  async function publish() {
    if (!workflow || !workspaceId) return;
    if (validationErrors.length) { setError(`Fix workflow validation errors first: ${validationErrors[0]}`); return; }
    if (dirty) { setError('Save your draft before publishing.'); return; }
    setPublishing(true); setMessage(''); setError('');
    try {
      const response = await fetch('/api/proxy/workflows/' + workflow.id + '/publish', {
        method: 'POST', headers: { 'x-workspace-id': workspaceId },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Publish failed.');
      setWorkflow((current) => current ? { ...current, status: 'ACTIVE' } : current);
      setMessage('Workflow published. The latest version is now active.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to publish workflow.');
    } finally { setPublishing(false); }
  }

  async function toggleHistory() {
    if (!workflow || !workspaceId) return;
    if (showHistory) { setShowHistory(false); return; }
    try {
      const response = await fetch('/api/proxy/workflows/' + workflow.id + '/versions', { headers: { 'x-workspace-id': workspaceId } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not load version history.');
      setHistory(data);
      setShowHistory(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load version history.');
    }
  }

  async function restoreVersion(version: number) {
    if (!workflow || !workspaceId) return;
    setError(''); setMessage('');
    try {
      const response = await fetch('/api/proxy/workflows/' + workflow.id + '/versions/' + version + '/restore', {
        method: 'POST', headers: { 'x-workspace-id': workspaceId },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not restore version.');
      setNodes(data.graph.nodes ?? []);
      setEdges(data.graph.edges ?? []);
      setWorkflow((current) => current ? { ...current, status: 'DRAFT', versions: [{ version: data.version, graph: data.graph }] } : current);
      setDirty(false);
      setMessage(`Version ${version} restored as new draft v${data.version}.`);
      const historyResponse = await fetch('/api/proxy/workflows/' + workflow.id + '/versions', { headers: { 'x-workspace-id': workspaceId } });
      if (historyResponse.ok) setHistory(await historyResponse.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not restore version.');
    }
  }

  async function toggleSchedules() {
    if (!workflow || !workspaceId) return;
    if (showSchedules) { setShowSchedules(false); return; }
    try {
      const response = await fetch('/api/proxy/workflows/' + workflow.id + '/schedules', { headers: { 'x-workspace-id': workspaceId } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not load schedules.');
      setSchedules(data);
      setShowSchedules(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load schedules.');
    }
  }

  async function createSchedule() {
    if (!workflow || !workspaceId || workflow.status !== 'ACTIVE') return;
    setScheduleBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch('/api/proxy/workflows/' + workflow.id + '/schedules', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-workspace-id': workspaceId },
        body: JSON.stringify({ cronExpression: scheduleCron, timezone: scheduleTimezone }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not create schedule.');
      setSchedules((current) => [data, ...current]);
      setMessage('Schedule created.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create schedule.');
    } finally { setScheduleBusy(false); }
  }

  async function toggleSchedule(schedule: WorkflowSchedule) {
    if (!workflow || !workspaceId) return;
    try {
      const response = await fetch('/api/proxy/workflows/' + workflow.id + '/schedules/' + schedule.id, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', 'x-workspace-id': workspaceId },
        body: JSON.stringify({ enabled: !schedule.enabled }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not update schedule.');
      setSchedules((current) => current.map((item) => item.id === schedule.id ? data : item));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update schedule.');
    }
  }

  async function viewScheduleRuns(scheduleId: string) {
    if (!workflow || !workspaceId) return;
    try {
      const response = await fetch('/api/proxy/workflows/' + workflow.id + '/schedules/' + scheduleId + '/runs', { headers: { 'x-workspace-id': workspaceId } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not load schedule history.');
      setScheduleRuns(data);
      setSelectedScheduleId(scheduleId);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load schedule history.');
    }
  }

  async function deleteSchedule(scheduleId: string) {
    if (!workflow || !workspaceId) return;
    try {
      const response = await fetch('/api/proxy/workflows/' + workflow.id + '/schedules/' + scheduleId, {
        method: 'DELETE', headers: { 'x-workspace-id': workspaceId },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not delete schedule.');
      setSchedules((current) => current.filter((item) => item.id !== scheduleId));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete schedule.');
    }
  }

  async function toggleWebhooks() {
    if (!workflow || !workspaceId) return;
    if (showWebhooks) { setShowWebhooks(false); return; }
    try {
      const response = await fetch('/api/proxy/workflows/' + workflow.id + '/webhooks', { headers: { 'x-workspace-id': workspaceId } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not load webhooks.');
      setWebhooks(data);
      setShowWebhooks(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load webhooks.');
    }
  }

  async function createWebhook() {
    if (!workflow || !workspaceId || workflow.status !== 'ACTIVE') return;
    setWebhookBusy(true); setError(''); setNewWebhookSecret(null);
    try {
      const response = await fetch('/api/proxy/workflows/' + workflow.id + '/webhooks', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-workspace-id': workspaceId },
        body: JSON.stringify({ name: webhookName }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not create webhook.');
      setNewWebhookSecret({ webhookUrl: data.webhookUrl, signingSecret: data.signingSecret });
      setWebhooks((current) => [{ ...data, _count: { deliveries: 0 } }, ...current]);
      setMessage('Webhook created. Copy its URL and signing secret now; the secret is shown only once.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create webhook.');
    } finally { setWebhookBusy(false); }
  }

  async function disableWebhook(endpointId: string) {
    if (!workflow || !workspaceId) return;
    try {
      const response = await fetch('/api/proxy/workflows/' + workflow.id + '/webhooks/' + endpointId, {
        method: 'DELETE', headers: { 'x-workspace-id': workspaceId },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not disable webhook.');
      setWebhooks((current) => current.map((item) => item.id === endpointId ? { ...item, enabled: false } : item));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not disable webhook.');
    }
  }

  async function viewWebhookDeliveries(endpointId: string) {
    if (!workflow || !workspaceId) return;
    try {
      const response = await fetch('/api/proxy/workflows/' + workflow.id + '/webhooks/' + endpointId + '/deliveries', { headers: { 'x-workspace-id': workspaceId } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not load webhook deliveries.');
      setWebhookDeliveries(data);
      setSelectedWebhookId(endpointId);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load webhook deliveries.');
    }
  }

  async function retryWebhookDelivery(deliveryId: string) {
    if (!workflow || !workspaceId || !selectedWebhookId) return;
    if (!window.confirm('Retry this failed webhook delivery? It may start the workflow again.')) return;
    try {
      const response = await fetch(
        `/api/proxy/workflows/${workflow.id}/webhooks/${selectedWebhookId}/deliveries/${deliveryId}/retry`,
        { method: 'POST', headers: { 'x-workspace-id': workspaceId } },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not retry webhook delivery.');
      setMessage(`Webhook delivery retry queued · ${data.executionId ?? data.id ?? deliveryId}`);
      await viewWebhookDeliveries(selectedWebhookId);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not retry webhook delivery.');
    }
  }

  async function run() {
    if (!workflow || !workspaceId) return;
    setRunning(true); setMessage(''); setError('');
    try {
      const response = await fetch('/api/proxy/workflows/' + workflow.id + '/run', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-workspace-id': workspaceId },
        body: JSON.stringify({ input: {} }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Could not start workflow.');
      setMessage('Execution queued · ' + data.executionId);
      for (let attempt = 0; attempt < 20; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        const statusResponse = await fetch('/api/proxy/executions/' + data.executionId, { headers: { 'x-workspace-id': workspaceId } });
        if (!statusResponse.ok) break;
        const status = await statusResponse.json();
        if (status.status === 'SUCCEEDED') { setMessage('Execution completed successfully.'); break; }
        if (status.status === 'FAILED') throw new Error(status.error?.message ?? 'Workflow execution failed.');
        if (status.status === 'CANCELLED') { setMessage('Execution was cancelled.'); break; }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start workflow.');
    } finally { setRunning(false); }
  }

  return (
    <main className="editor-shell">
      <header className="editor-top">
        <a className="auth-brand" href="/dashboard"><img className="brand-img" src="/icon.png" alt="" /> FlowForge</a>
        <div className="editor-title">
          <small>WORKFLOW BUILDER · {workflow?.status ?? 'LOADING'}</small>
          <strong>{workflow?.name ?? 'Loading workflow…'}</strong>
        </div>
        <div className="editor-actions">
          <a href="/workflows">All workflows</a>
          <button className="run-button" onClick={run} disabled={running || !workflow}>{running ? 'Running…' : '▶ Test run'}</button>
          <button onClick={save} disabled={saving || !workflow || validationErrors.length > 0} title="Ctrl/Cmd + S">{saving ? 'Saving…' : 'Save draft'}</button>
          <button onClick={toggleHistory} disabled={!workflow}>{showHistory ? 'Hide versions' : 'Version history'}</button>
          <button onClick={toggleSchedules} disabled={!workflow}>{showSchedules ? 'Hide schedules' : 'Schedules'}</button>
          <button onClick={toggleWebhooks} disabled={!workflow}>{showWebhooks ? 'Hide webhooks' : 'Webhooks'}</button>
          <button onClick={publish} disabled={publishing || saving || dirty || !workflow || validationErrors.length > 0}>{publishing ? 'Publishing…' : 'Publish'}</button>
        </div>
      </header>
      {error && <p className="auth-error editor-alert">{error}{staleConflict && <button className="conflict-reload" onClick={reloadLatestVersion} disabled={saving}>{saving ? 'Reloading…' : 'Reload latest version'}</button>}</p>}
      {validationErrors.length > 0 && <section className="editor-validation" role="alert"><b>Fix these issues before saving or publishing</b><ul>{validationErrors.map((issue) => <li key={issue}>{issue}</li>)}</ul></section>}
      <div className="editor-body">
        <aside className="node-library">
          <p className="eyebrow">NODE LIBRARY</p>
          <h3>Build your flow</h3>
          <p>Choose a typed node, configure it, then connect it on the canvas.</p>
          <label>Node type
            <select value={newNodeType} onChange={(e) => setNewNodeType(e.target.value)}>
              <option value="output.log">Log output</option>
              <option value="data.set">Set value</option>
              <option value="data.get">Get value</option>
              <option value="logic.condition">Condition</option>
              <option value="ai.generate">AI generation</option>
              <option value="http.request">HTTP request</option>
              <option value="slack.message.send">Send Slack message</option>
              <option value="github.repository.dispatch">GitHub repository dispatch</option>
              <option value="google.sheets.append">Append Google Sheets rows</option>
              <option value="gmail.message.send">Send Gmail message</option>
              <option value="code.run">Run code</option>
            </select>
          </label>
          <label>Node label
            <input value={newLabel} onChange={(e) => setNewLabel(e.target.value)} maxLength={80} />
          </label>
          {['data.set', 'data.get', 'logic.condition'].includes(newNodeType) && (
            <label>State key<input value={newKey} onChange={(e) => setNewKey(e.target.value)} maxLength={80} /></label>
          )}
          {['data.set', 'logic.condition'].includes(newNodeType) && (
            <label>{newNodeType === 'logic.condition' ? 'Compare value' : 'Value'}
              <input value={newValue} onChange={(e) => setNewValue(e.target.value)} maxLength={500} />
            </label>
          )}
          {newNodeType === 'gmail.message.send' && <>
            <label>Gmail OAuth credential
              <select value={newCredentialId} onChange={(e) => setNewCredentialId(e.target.value)}>
                <option value="">Choose Gmail OAuth credential</option>
                {credentials.filter((item) => item.provider === 'gmail_oauth').map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label>Recipient<input value={newGmailTo} onChange={(e) => setNewGmailTo(e.target.value)} maxLength={254} placeholder="name@example.com" /></label>
            <label>Subject<input value={newGmailSubject} onChange={(e) => setNewGmailSubject(e.target.value)} maxLength={998} /></label>
            <label>Message body<textarea value={newGmailBody} onChange={(e) => setNewGmailBody(e.target.value)} maxLength={50000} rows={6} /></label>
            <p className="library-note">Requires a Google OAuth refresh token with the gmail.send scope. Sending email is an external side effect and may repeat if a workflow retries.</p>
          </>}
          {newNodeType === 'google.sheets.append' && <>
            <label>Google service account
              <select value={newCredentialId} onChange={(e) => setNewCredentialId(e.target.value)}>
                <option value="">Choose Google service account</option>
                {credentials.filter((item) => item.provider === 'google_service_account').map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label>Spreadsheet ID<input value={newSheetSpreadsheetId} onChange={(e) => setNewSheetSpreadsheetId(e.target.value)} maxLength={200} placeholder="Google Sheets spreadsheet ID" /></label>
            <label>Sheet range<input value={newSheetRange} onChange={(e) => setNewSheetRange(e.target.value)} maxLength={120} placeholder="Sheet1!A1:C" /></label>
            <label>Rows JSON<textarea value={newSheetValues} onChange={(e) => setNewSheetValues(e.target.value)} maxLength={20000} rows={6} /></label>
            <p className="library-note">Create a Google service account, enable the Sheets API, and share the spreadsheet with its service-account email.</p>
          </>}
          {newNodeType === 'github.repository.dispatch' && <>
            <label>GitHub credential
              <select value={newCredentialId} onChange={(e) => setNewCredentialId(e.target.value)}>
                <option value="">Choose GitHub credential</option>
                {credentials.filter((item) => item.provider === 'github').map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label>Repository owner<input value={newGithubOwner} onChange={(e) => setNewGithubOwner(e.target.value)} maxLength={39} placeholder="octocat" /></label>
            <label>Repository name<input value={newGithubRepository} onChange={(e) => setNewGithubRepository(e.target.value)} maxLength={100} placeholder="my-automation" /></label>
            <label>Event type<input value={newGithubEventType} onChange={(e) => setNewGithubEventType(e.target.value)} maxLength={100} /></label>
            <label>Client payload JSON<textarea value={newGithubPayload} onChange={(e) => setNewGithubPayload(e.target.value)} maxLength={20000} rows={6} /></label>
            <p className="library-note">Triggers GitHub Actions via repository_dispatch. FlowForge adds an execution/node marker to the payload.</p>
          </>}
          {newNodeType === 'slack.message.send' && <>
            <label>Slack credential
              <select value={newCredentialId} onChange={(e) => setNewCredentialId(e.target.value)}>
                <option value="">Choose Slack credential</option>
                {credentials.filter((item) => item.provider === 'slack').map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label>Channel<input value={newSlackChannel} onChange={(e) => setNewSlackChannel(e.target.value)} maxLength={200} placeholder="#general or channel ID" /></label>
            <label>Message<textarea value={newSlackText} onChange={(e) => setNewSlackText(e.target.value)} maxLength={40000} rows={5} /></label>
            <p className="library-note">Use {{'{{stateKey}}'}} placeholders to include workflow state. Create a Slack credential in the Credential Vault first.</p>
          </>}
          {newNodeType === 'ai.generate' && <>
            <label>OpenAI credential
              <select value={newCredentialId} onChange={(e) => setNewCredentialId(e.target.value)}>
                <option value="">Choose credential</option>
                {credentials.filter((item) => item.provider === 'openai').map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label>Model<input value={newModel} onChange={(e) => setNewModel(e.target.value)} maxLength={120} /></label>
            <label>Prompt<textarea value={newPrompt} onChange={(e) => setNewPrompt(e.target.value)} maxLength={20000} rows={5} /></label>
            <label>Output state key<input value={newOutputKey} onChange={(e) => setNewOutputKey(e.target.value)} maxLength={80} /></label>
            <p className="library-note">OpenAI model usage is billed separately by your provider account.</p>
            {!credentials.length && <p className="library-note">Add an OpenAI credential in <a href="/settings/credentials">Credential Vault</a> first.</p>}
          </>}
          {newNodeType === 'logic.condition' && (
            <label>Operator
              <select value={newOperator} onChange={(e) => setNewOperator(e.target.value)}>
                <option value="exists">Exists</option><option value="equals">Equals</option>
                <option value="not_equals">Not equals</option><option value="contains">Contains</option>
                <option value="greater_than">Greater than</option><option value="less_than">Less than</option>
              </select>
            </label>
          )}
          <button className="add-node" onClick={addAction}>＋ Add node</button>
          {selectedNode && <section className="node-inspector">
            <p className="eyebrow">NODE INSPECTOR</p>
            <strong>{String(selectedNode.data.nodeType)}</strong>
            <label>Label<input value={String(selectedNode.data.label ?? '')} onChange={(e) => updateSelectedNode({ label: e.target.value })} maxLength={80} /></label>
            {['data.set', 'data.get', 'logic.condition'].includes(String(selectedNode.data.nodeType)) && <label>State key<input value={String(selectedNode.data.key ?? '')} onChange={(e) => updateSelectedNode({ key: e.target.value })} maxLength={80} /></label>}
            {['data.set', 'logic.condition'].includes(String(selectedNode.data.nodeType)) && <label>Value<input value={String(selectedNode.data.value ?? '')} onChange={(e) => updateSelectedNode({ value: e.target.value })} maxLength={500} /></label>}
            {selectedNode.data.nodeType === 'logic.condition' && <label>Operator<select value={String(selectedNode.data.operator ?? 'equals')} onChange={(e) => updateSelectedNode({ operator: e.target.value })}><option value="exists">Exists</option><option value="equals">Equals</option><option value="not_equals">Not equals</option><option value="contains">Contains</option><option value="greater_than">Greater than</option><option value="less_than">Less than</option></select></label>}
            {selectedNode.data.nodeType === 'output.log' && <label>Message<input value={String(selectedNode.data.message ?? '')} onChange={(e) => updateSelectedNode({ message: e.target.value })} maxLength={500} /></label>}
            {selectedNode.data.nodeType === 'code.run' && <>
              <label>JavaScript (read `input`, then return a value)<textarea value={String(selectedNode.data.code ?? '')} onChange={(e) => updateSelectedNode({ code: e.target.value })} maxLength={16384} rows={8} /></label>
              <label>Output state key<input value={String(selectedNode.data.outputKey ?? '')} onChange={(e) => updateSelectedNode({ outputKey: e.target.value })} maxLength={80} /></label>
            </>}
            {selectedNode.data.nodeType === 'http.request' && <>
              <label>Method<select value={String(selectedNode.data.method ?? 'GET')} onChange={(e) => updateSelectedNode({ method: e.target.value })}>{['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => <option key={m} value={m}>{m}</option>)}</select></label>
              <label>URL<input value={String(selectedNode.data.url ?? '')} onChange={(e) => updateSelectedNode({ url: e.target.value })} maxLength={2048} /></label>
              <label>Body<textarea value={String(selectedNode.data.body ?? '')} onChange={(e) => updateSelectedNode({ body: e.target.value })} maxLength={20000} rows={4} /></label>
              <label>Output state key<input value={String(selectedNode.data.outputKey ?? '')} onChange={(e) => updateSelectedNode({ outputKey: e.target.value })} maxLength={80} /></label>
            </>}
            {selectedNode.data.nodeType === 'gmail.message.send' && <>
              <label>Gmail OAuth credential<select value={String(selectedNode.data.credentialId ?? '')} onChange={(e) => updateSelectedNode({ credentialId: e.target.value })}><option value="">Choose Gmail OAuth credential</option>{credentials.filter((item) => item.provider === 'gmail_oauth').map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
              <label>Recipient<input value={String(selectedNode.data.to ?? '')} onChange={(e) => updateSelectedNode({ to: e.target.value })} maxLength={254} /></label>
              <label>Subject<input value={String(selectedNode.data.subject ?? '')} onChange={(e) => updateSelectedNode({ subject: e.target.value })} maxLength={998} /></label>
              <label>Message body<textarea value={String(selectedNode.data.body ?? '')} onChange={(e) => updateSelectedNode({ body: e.target.value })} maxLength={50000} rows={6} /></label>
              <label>Output state key<input value={String(selectedNode.data.outputKey ?? 'gmailMessage')} onChange={(e) => updateSelectedNode({ outputKey: e.target.value })} maxLength={80} /></label>
            </>}
            {selectedNode.data.nodeType === 'google.sheets.append' && <>
              <label>Google service account<select value={String(selectedNode.data.credentialId ?? '')} onChange={(e) => updateSelectedNode({ credentialId: e.target.value })}><option value="">Choose Google service account</option>{credentials.filter((item) => item.provider === 'google_service_account').map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
              <label>Spreadsheet ID<input value={String(selectedNode.data.spreadsheetId ?? '')} onChange={(e) => updateSelectedNode({ spreadsheetId: e.target.value })} maxLength={200} /></label>
              <label>Sheet range<input value={String(selectedNode.data.range ?? '')} onChange={(e) => updateSelectedNode({ range: e.target.value })} maxLength={120} /></label>
              <label>Rows JSON<textarea value={String(selectedNode.data.values ?? '[]')} onChange={(e) => updateSelectedNode({ values: e.target.value })} maxLength={20000} rows={6} /></label>
              <label>Output state key<input value={String(selectedNode.data.outputKey ?? 'sheetsAppend')} onChange={(e) => updateSelectedNode({ outputKey: e.target.value })} maxLength={80} /></label>
            </>}
            {selectedNode.data.nodeType === 'github.repository.dispatch' && <>
              <label>GitHub credential<select value={String(selectedNode.data.credentialId ?? '')} onChange={(e) => updateSelectedNode({ credentialId: e.target.value })}><option value="">Choose GitHub credential</option>{credentials.filter((item) => item.provider === 'github').map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
              <label>Repository owner<input value={String(selectedNode.data.owner ?? '')} onChange={(e) => updateSelectedNode({ owner: e.target.value })} maxLength={39} /></label>
              <label>Repository name<input value={String(selectedNode.data.repository ?? '')} onChange={(e) => updateSelectedNode({ repository: e.target.value })} maxLength={100} /></label>
              <label>Event type<input value={String(selectedNode.data.eventType ?? '')} onChange={(e) => updateSelectedNode({ eventType: e.target.value })} maxLength={100} /></label>
              <label>Client payload JSON<textarea value={String(selectedNode.data.payload ?? '{}')} onChange={(e) => updateSelectedNode({ payload: e.target.value })} maxLength={20000} rows={6} /></label>
              <label>Output state key<input value={String(selectedNode.data.outputKey ?? 'githubDispatch')} onChange={(e) => updateSelectedNode({ outputKey: e.target.value })} maxLength={80} /></label>
            </>}
            {selectedNode.data.nodeType === 'slack.message.send' && <>
              <label>Slack credential<select value={String(selectedNode.data.credentialId ?? '')} onChange={(e) => updateSelectedNode({ credentialId: e.target.value })}><option value="">Choose Slack credential</option>{credentials.filter((item) => item.provider === 'slack').map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
              <label>Channel<input value={String(selectedNode.data.channel ?? '')} onChange={(e) => updateSelectedNode({ channel: e.target.value })} maxLength={200} /></label>
              <label>Message<textarea value={String(selectedNode.data.text ?? '')} onChange={(e) => updateSelectedNode({ text: e.target.value })} maxLength={40000} rows={5} /></label>
              <label>Output state key<input value={String(selectedNode.data.outputKey ?? 'slackMessage')} onChange={(e) => updateSelectedNode({ outputKey: e.target.value })} maxLength={80} /></label>
            </>}
            {selectedNode.data.nodeType === 'ai.generate' && <>
              <label>OpenAI credential<select value={String(selectedNode.data.credentialId ?? '')} onChange={(e) => updateSelectedNode({ credentialId: e.target.value })}><option value="">Choose credential</option>{credentials.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
              <label>Model<input value={String(selectedNode.data.model ?? 'gpt-4o-mini')} onChange={(e) => updateSelectedNode({ model: e.target.value })} maxLength={120} /></label>
              <label>Prompt<textarea value={String(selectedNode.data.prompt ?? '')} onChange={(e) => updateSelectedNode({ prompt: e.target.value })} maxLength={20000} rows={5} /></label>
              <label>Output state key<input value={String(selectedNode.data.outputKey ?? 'aiResult')} onChange={(e) => updateSelectedNode({ outputKey: e.target.value })} maxLength={80} /></label>
              <p className="library-note">OpenAI model usage is billed separately by your provider account.</p>
            </>}
          </section>}
          {showSchedules && <section className="version-history">
            <p className="eyebrow">SCHEDULES</p>
            {workflow?.status !== 'ACTIVE' && <p className="library-note">Publish this workflow before adding a schedule.</p>}
            <label>Cron expression<input value={scheduleCron} onChange={(e) => setScheduleCron(e.target.value)} placeholder="0 9 * * 1-5" /></label>
            <label>Timezone<input value={scheduleTimezone} onChange={(e) => setScheduleTimezone(e.target.value)} placeholder="Asia/Kolkata" /></label>
            <button onClick={createSchedule} disabled={scheduleBusy || workflow?.status !== 'ACTIVE'}>{scheduleBusy ? 'Adding…' : '＋ Add schedule'}</button>
            <p className="library-note">Free scheduler checks every 10 minutes, so a scheduled run may start a few minutes after its cron time.</p>
            {schedules.map((schedule) => <div key={schedule.id} className="version-item">
              <span><b>{schedule.cronExpression}</b><small>{schedule.timezone} · Next {new Date(schedule.nextRunAt).toLocaleString()}</small></span>
              <button onClick={() => viewScheduleRuns(schedule.id)}>Runs</button>
              <button onClick={() => toggleSchedule(schedule)}>{schedule.enabled ? 'Pause' : 'Enable'}</button>
              <button onClick={() => deleteSchedule(schedule.id)}>Delete</button>
            </div>)}
            {selectedScheduleId && <div className="version-history">
              <p className="eyebrow">SCHEDULE RUN HISTORY</p>
              {scheduleRuns.map((run) => <div key={run.id} className="version-item">
                <span><b>{new Date(run.scheduledFor).toLocaleString()}</b><small>{run.status}</small></span>
                {run.executionId && <a href={'/executions/' + run.executionId}>Execution →</a>}
              </div>)}
              {!scheduleRuns.length && <p className="auth-muted">No dispatch history yet.</p>}
            </div>}
            {!schedules.length && <p className="auth-muted">No schedules configured.</p>}
          </section>}
          {showWebhooks && <section className="version-history">
            <p className="eyebrow">SIGNED WEBHOOKS</p>
            {workflow?.status !== 'ACTIVE' && <p className="library-note">Publish this workflow before creating a webhook endpoint.</p>}
            <label>Endpoint name<input value={webhookName} onChange={(e) => setWebhookName(e.target.value)} maxLength={80} /></label>
            <button onClick={createWebhook} disabled={webhookBusy || workflow?.status !== 'ACTIVE'}>{webhookBusy ? 'Creating…' : '＋ Create webhook'}</button>
            {newWebhookSecret && <div className="webhook-secret">
              <b>Copy these credentials now — signing secret is shown once.</b>
              <small>Webhook URL</small><code>{newWebhookSecret.webhookUrl}</code>
              <small>Signing secret</small><code>{newWebhookSecret.signingSecret}</code>
              <button onClick={() => navigator.clipboard.writeText(newWebhookSecret.webhookUrl + '\n' + newWebhookSecret.signingSecret)}>Copy credentials</button>
            </div>}
            {webhooks.map((endpoint) => <div key={endpoint.id} className="version-item">
              <span><b>{endpoint.name}</b><small>{endpoint.enabled ? 'Enabled' : 'Disabled'} · {endpoint._count?.deliveries ?? 0} deliveries</small></span>
              <button onClick={() => viewWebhookDeliveries(endpoint.id)}>Deliveries</button>
              {endpoint.enabled && <button onClick={() => disableWebhook(endpoint.id)}>Disable</button>}
            </div>)}
            {selectedWebhookId && <div className="version-history">
              <p className="eyebrow">DELIVERY HISTORY</p>
              {webhookDeliveries.map((delivery) => <div key={delivery.id} className="version-item">
                <span><b>{delivery.status}</b><small>{new Date(delivery.receivedAt).toLocaleString()} · {delivery.idempotencyKey} · {delivery.attempts} attempts</small>{(delivery.lastError || delivery.error?.message) && <small className="library-note">{delivery.lastError || delivery.error?.message}</small>}</span>
                {delivery.executionId && <a href={'/executions/' + delivery.executionId}>Execution →</a>}
                {delivery.status === 'FAILED' && <button onClick={() => retryWebhookDelivery(delivery.id)}>Retry delivery</button>}
              </div>)}
              {!webhookDeliveries.length && <p className="auth-muted">No webhook deliveries yet.</p>}
            </div>}
          </section>}
          {showHistory && <section className="version-history">
            <p className="eyebrow">SAVED VERSIONS</p>
            {history.map((item) => <div key={item.id} className="version-item"><span><b>v{item.version}</b><small>{item.publishedAt ? 'Published' : 'Draft'} · {new Date(item.createdAt).toLocaleString()}</small></span><button onClick={() => restoreVersion(item.version)} disabled={dirty}>Restore</button></div>)}
          </section>}
          <p className="library-note">Condition nodes expose TRUE and FALSE connection handles. Save a valid graph before publishing.</p>
        </aside>
        <section className="canvas-wrap">
          <div className="canvas-hint">Drag nodes · Connect handles · Delete selected nodes or edges · Ctrl/Cmd+S saves · Esc deselects</div>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={handleNodesChange}
            onEdgesChange={handleEdgesChange}
            onConnect={onConnect}
            onNodeClick={(_, node) => setSelectedNodeId(node.id)}
            fitView
            deleteKeyCode={['Backspace', 'Delete']}
          >
            <Background gap={20} size={1} /><MiniMap /><Controls />
          </ReactFlow>
        </section>
      </div>
      {message && <div className="save-toast">{message}</div>}
    </main>
  );
}
