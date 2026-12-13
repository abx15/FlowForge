import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateCondition, interpolateTemplate, topologicalOrder } from './index';

test('topologicalOrder sorts a DAG and rejects cycles', () => {
  const ordered = topologicalOrder(
    [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
    [{ source: 'a', target: 'b' }, { source: 'b', target: 'c' }],
  );
  assert.deepEqual(ordered.map((n) => n.id), ['a', 'b', 'c']);

  assert.throws(
    () => topologicalOrder([{ id: 'a' }, { id: 'b' }], [{ source: 'a', target: 'b' }, { source: 'b', target: 'a' }]),
    /cycle/i,
  );
});

test('evaluateCondition handles operators accurately', () => {
  assert.equal(evaluateCondition('hello world', 'contains', 'world'), true);
  assert.equal(evaluateCondition(10, 'greater_than', 5), true);
  assert.equal(evaluateCondition(null, 'exists', undefined), false);
});

test('interpolateTemplate replaces mustache keys from state', () => {
  assert.equal(interpolateTemplate('Hi {{ name }}, count={{count}}', { name: 'Arun', count: 3 }), 'Hi Arun, count=3');
});
