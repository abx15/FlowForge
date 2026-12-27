import test from 'node:test';
import assert from 'node:assert/strict';
import { validateEditorGraph } from './workflow-validation.ts';

const graph = () => ({
  nodes: [
    { id: 'trigger', type: 'input', data: { nodeType: 'trigger.manual' } },
    { id: 'log', type: 'default', data: { nodeType: 'output.log', message: 'done' } },
  ],
  edges: [{ source: 'trigger', target: 'log' }],
});

test('accepts a connected workflow with a manual trigger', () => {
  const value = graph();
  assert.deepEqual(validateEditorGraph(value.nodes, value.edges), []);
});

test('reports missing trigger and disconnected nodes', () => {
  const value = graph();
  value.nodes[0].data.nodeType = 'output.log';
  assert.ok(validateEditorGraph(value.nodes, value.edges).some((issue) => issue.includes('Manual Trigger')));
});

test('reports duplicate IDs, missing endpoints, and cycles', () => {
  const value = graph();
  value.nodes.push({ ...value.nodes[1] });
  value.edges.push({ source: 'log', target: 'trigger' }, { source: 'missing', target: 'log' });
  const errors = validateEditorGraph(value.nodes, value.edges);
  assert.ok(errors.some((issue) => issue.includes('Duplicate')));
  assert.ok(errors.some((issue) => issue.includes('references')));
  assert.ok(errors.some((issue) => issue.includes('cycle')));
});

test('validates node-specific configuration before save', () => {
  const value = graph();
  value.nodes[1].data = { nodeType: 'ai.generate', model: '', prompt: '', outputKey: '' };
  const errors = validateEditorGraph(value.nodes, value.edges);
  assert.ok(errors.some((issue) => issue.includes('credential')));
  assert.ok(errors.some((issue) => issue.includes('prompt')));
});


test('validates Slack node credential, channel, and message fields', () => {
  const value = graph();
  value.nodes[1].data = { nodeType: 'slack.message.send', credentialId: '', channel: '', text: '' };
  const errors = validateEditorGraph(value.nodes, value.edges);
  assert.ok(errors.some((issue) => issue.includes('Slack credential')));
  assert.ok(errors.some((issue) => issue.includes('channel')));
  assert.ok(errors.some((issue) => issue.includes('message text')));
});


test('validates GitHub repository dispatch node settings', () => {
  const value = graph();
  value.nodes[1].data = { nodeType: 'github.repository.dispatch', credentialId: '', owner: 'bad owner', repository: '', eventType: 'bad event type' };
  const errors = validateEditorGraph(value.nodes, value.edges);
  assert.ok(errors.some((issue) => issue.includes('GitHub credential')));
  assert.ok(errors.some((issue) => issue.includes('valid owner')));
  assert.ok(errors.some((issue) => issue.includes('valid event type')));
});


test('validates Google Sheets append node configuration and row data', () => {
  const value = graph();
  value.nodes[1].data = { nodeType: 'google.sheets.append', credentialId: 'sa-1', spreadsheetId: 'sheet-id-123', range: 'Orders!A1:C', values: '[["order-1",120]]' };
  assert.deepEqual(validateEditorGraph(value.nodes, value.edges), []);
  value.nodes[1].data.values = '["not-a-row"]';
  assert.ok(validateEditorGraph(value.nodes, value.edges).some((issue) => issue.includes('2D array')));
});


test('validates Gmail message node credential, recipient, subject, and body', () => {
  const value = graph();
  value.nodes[1].data = { nodeType: 'gmail.message.send', credentialId: 'gmail-oauth-1', to: 'ops@example.com', subject: 'Workflow done', body: 'Finished.' };
  assert.deepEqual(validateEditorGraph(value.nodes, value.edges), []);
  value.nodes[1].data.subject = 'Hello' + String.fromCharCode(10) + 'Bcc: attacker@example.com';
  assert.ok(validateEditorGraph(value.nodes, value.edges).some((issue) => issue.includes('without line breaks')));
});
