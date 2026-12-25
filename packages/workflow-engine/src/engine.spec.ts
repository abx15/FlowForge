import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateCondition, isConditionEdgeEnabled, orderGraph } from './index';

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

test('compares editor strings with runtime numbers', () => {
  assert.equal(evaluateCondition(10, 'greater_than', '4'), true);
  assert.equal(evaluateCondition('3', 'less_than', 4), true);
  assert.equal(evaluateCondition(5, 'equals', '5'), true);
  assert.equal(evaluateCondition('abc', 'greater_than', '1'), false);
});
