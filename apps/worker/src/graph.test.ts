import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateCondition, isConditionEdgeEnabled, orderGraph, resolveNodeType } from './graph';

test('orders a valid workflow DAG', () => {
  const ordered = orderGraph(
    [{ id: 'trigger' }, { id: 'action' }, { id: 'output' }],
    [{ source: 'trigger', target: 'action' }, { source: 'action', target: 'output' }],
  );
  assert.deepEqual(ordered.map((node) => node.id), ['trigger', 'action', 'output']);
});

test('rejects cycles and dangling graph edges', () => {
  assert.throws(() => orderGraph([{ id: 'a' }, { id: 'b' }], [{ source: 'a', target: 'b' }, { source: 'b', target: 'a' }]), /cycle/i);
  assert.throws(() => orderGraph([{ id: 'a' }], [{ source: 'a', target: 'missing' }]), /missing node/i);
});

test('evaluates supported condition operators safely', () => {
  assert.equal(evaluateCondition('flowforge', 'contains', 'forge'), true);
  assert.equal(evaluateCondition(10, 'greater_than', 4), true);
  assert.equal(evaluateCondition('same', 'equals', 'same'), true);
  assert.equal(evaluateCondition(null, 'exists', null), false);
  assert.throws(() => evaluateCondition('x', 'eval', '1'), /unsupported condition operator/i);
});

test('routes only the selected condition branch', () => {
  const yes = { source: 'condition', target: 'yes-path', sourceHandle: 'true' };
  const no = { source: 'condition', target: 'no-path', sourceHandle: 'false' };
  assert.equal(isConditionEdgeEnabled(yes, true), true);
  assert.equal(isConditionEdgeEnabled(yes, false), false);
  assert.equal(isConditionEdgeEnabled(no, false), true);
  assert.equal(isConditionEdgeEnabled(no, true), false);
  assert.throws(() => isConditionEdgeEnabled({ ...yes, sourceHandle: 'maybe' }, true), /unsupported condition branch/i);
});


test('resolves supported legacy node aliases and rejects unknown types', () => {
  assert.equal(resolveNodeType({ id: 'trigger', type: 'manual-trigger' }), 'trigger.manual');
  assert.equal(resolveNodeType({ id: 'log', type: 'log' }), 'output.log');
  assert.equal(resolveNodeType({ id: 'trigger', type: 'input' }), 'trigger.manual');
  assert.throws(() => resolveNodeType({ id: 'bad', type: 'mystery-node' }), /unsupported workflow node type/i);
});
