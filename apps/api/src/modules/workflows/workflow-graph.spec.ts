import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import { validateWorkflowGraph } from './workflow-graph';

type TestGraph = { nodes: Array<any>; edges: Array<any> };
const validGraph = (): TestGraph => ({
  nodes: [
    { id: 'trigger', type: 'input', position: { x: 0, y: 0 }, data: { label: 'Manual Trigger', nodeType: 'trigger.manual' } },
    { id: 'set', type: 'default', position: { x: 0, y: 100 }, data: { label: 'Set value', nodeType: 'data.set', key: 'name', value: 'Arun' } },
    { id: 'log', type: 'default', position: { x: 0, y: 200 }, data: { label: 'Log', nodeType: 'output.log', message: 'Done' } },
  ],
  edges: [
    { id: 'e1', source: 'trigger', target: 'set' },
    { id: 'e2', source: 'set', target: 'log' },
  ],
});

test('accepts a connected, acyclic workflow graph', () => {
  assert.equal(validateWorkflowGraph(validGraph()).nodes.length, 3);
});

test('rejects a graph without a manual trigger', () => {
  const graph = validGraph();
  graph.nodes.shift();
  graph.edges.shift();
  assert.throws(() => validateWorkflowGraph(graph), BadRequestException);
});

test('rejects duplicate node IDs', () => {
  const graph = validGraph();
  graph.nodes.push({ ...graph.nodes[1] });
  assert.throws(() => validateWorkflowGraph(graph), BadRequestException);
});

test('rejects edges that reference missing nodes', () => {
  const graph = validGraph();
  graph.edges.push({ source: 'trigger', target: 'missing' });
  assert.throws(() => validateWorkflowGraph(graph), BadRequestException);
});

test('rejects cyclic graphs', () => {
  const graph = validGraph();
  graph.edges.push({ source: 'log', target: 'set' });
  assert.throws(() => validateWorkflowGraph(graph), BadRequestException);
});

test('rejects unsupported node types', () => {
  const graph = validGraph();
  graph.nodes[1].data.nodeType = 'code.execute';
  assert.throws(() => validateWorkflowGraph(graph), BadRequestException);
});

test('rejects disconnected nodes', () => {
  const graph = validGraph();
  graph.nodes.push({ id: 'orphan', type: 'default', data: { nodeType: 'output.log' } });
  assert.throws(() => validateWorkflowGraph(graph), BadRequestException);
});

test('requires keys and a supported operator for condition nodes', () => {
  const graph = validGraph();
  graph.nodes[1].data = { nodeType: 'logic.condition', operator: 'eval' };
  assert.throws(() => validateWorkflowGraph(graph), BadRequestException);
});

test('requires workspace credential and output mapping for AI nodes', () => {
  const graph = validGraph();
  graph.nodes[1].data = { nodeType: 'ai.generate', model: 'gpt-4o-mini', prompt: 'Summarize {{payload}}', outputKey: 'summary' };
  assert.throws(() => validateWorkflowGraph(graph), BadRequestException);
  graph.nodes[1].data.credentialId = 'credential_123';
  assert.equal(validateWorkflowGraph(graph).nodes.length, 3);
});


test('accepts a configured Slack message node', () => {
  const graph = validGraph();
  graph.nodes[1].data = { nodeType: 'slack.message.send', credentialId: 'cred-1', channel: '#general', text: 'Order {{orderId}} completed', outputKey: 'slackMessage' };
  assert.equal(validateWorkflowGraph(graph).nodes.length, 3);
});

test('rejects Slack nodes without a workspace credential or message text', () => {
  const graph = validGraph();
  graph.nodes[1].data = { nodeType: 'slack.message.send', credentialId: '', channel: '#general', text: '' };
  assert.throws(() => validateWorkflowGraph(graph), /requires a Slack credential/);
});


test('accepts a configured GitHub repository dispatch node', () => {
  const graph = validGraph();
  graph.nodes[1].data = {
    nodeType: 'github.repository.dispatch', credentialId: 'github-cred',
    owner: 'flowforge', repository: 'automation', eventType: 'workflow.completed', payload: '{"ok":true}',
  };
  assert.equal(validateWorkflowGraph(graph).nodes.length, 3);
});

test('rejects GitHub dispatch nodes with invalid owner or event type', () => {
  const graph = validGraph();
  graph.nodes[1].data = {
    nodeType: 'github.repository.dispatch', credentialId: 'github-cred',
    owner: 'bad owner', repository: 'automation', eventType: 'not valid',
  };
  assert.throws(() => validateWorkflowGraph(graph), /invalid owner/);
});


test('accepts a configured Google Sheets append node', () => {
  const graph = validGraph();
  graph.nodes[1].data = {
    nodeType: 'google.sheets.append', credentialId: 'service-account-1',
    spreadsheetId: 'sheet-id-123', range: 'Orders!A1:C', values: '[["order-1",120,true]]',
  };
  assert.equal(validateWorkflowGraph(graph).nodes.length, 3);
});

test('rejects Google Sheets node values that are not a bounded 2D array', () => {
  const graph = validGraph();
  graph.nodes[1].data = {
    nodeType: 'google.sheets.append', credentialId: 'service-account-1',
    spreadsheetId: 'sheet-id-123', range: 'Orders!A1:C', values: '["not-a-row"]',
  };
  assert.throws(() => validateWorkflowGraph(graph), /2D array/);
});


test('accepts a configured Gmail message node', () => {
  const graph = validGraph();
  graph.nodes[1].data = {
    nodeType: 'gmail.message.send', credentialId: 'gmail-oauth-1',
    to: 'ops@example.com', subject: 'Workflow {{status}}', body: 'Execution {{executionId}} completed.',
  };
  assert.equal(validateWorkflowGraph(graph).nodes.length, 3);
});

test('rejects Gmail subject header injection and missing OAuth credentials', () => {
  const graph = validGraph();
  graph.nodes[1].data = {
    nodeType: 'gmail.message.send', credentialId: '', to: 'ops@example.com',
    subject: 'Hello\\r\\nBcc: attacker@example.com', body: 'Hello',
  };
  assert.throws(() => validateWorkflowGraph(graph), /requires a Gmail OAuth credential/);
});


test('accepts a configured Gmail send node', () => {
  const graph = validGraph();
  graph.nodes[1].data = { nodeType: 'gmail.message.send', credentialId: 'gmail-1', to: 'ops@example.com', subject: 'Done', body: 'Workflow complete.' };
  assert.equal(validateWorkflowGraph(graph).nodes.length, 3);
});

test('rejects Gmail send nodes without OAuth credentials or with subject line breaks', () => {
  const graph = validGraph();
  graph.nodes[1].data = { nodeType: 'gmail.message.send', credentialId: '', to: 'ops@example.com', subject: 'Done', body: 'Hello' };
  assert.throws(() => validateWorkflowGraph(graph), /requires a Gmail OAuth credential/);
  graph.nodes[1].data.credentialId = 'gmail-1';
  graph.nodes[1].data.subject = 'Hello' + String.fromCharCode(10) + 'Bcc: attacker@example.com';
  assert.throws(() => validateWorkflowGraph(graph), /without line breaks/);
});
