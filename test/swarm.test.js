import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agreeFindings, swarmVerdict } from '../src/swarm.js';

const finding = (file, line, severity = 'low', text = 'finding') => ({ file, line, severity, text });

test('nearby findings in the same file agree, with the highest severity', () => {
  const { agreed, single } = agreeFindings([
    { name: 'one', findings: [finding('src/a.js', 4, 'low', 'first')] },
    { name: 'two', findings: [finding('src/a.js', 6, 'high', 'second')] },
  ]);
  assert.deepEqual(agreed, [{ file: 'src/a.js', line: 4, severity: 'high', text: 'first', by: ['one', 'two'] }]);
  assert.deepEqual(single, []);
});

test('src-prefixed and short paths agree; findings ten lines apart do not', () => {
  const { agreed, single } = agreeFindings([
    { name: 'one', findings: [finding('src/a.js', 1)] },
    { name: 'two', findings: [finding('a.js', 11)] },
  ]);
  assert.deepEqual(agreed, []);
  assert.equal(single.length, 2);
});

test('three reviewers on one spot form one group and a reviewer cannot agree with itself', () => {
  const { agreed, single } = agreeFindings([
    { name: 'one', findings: [finding('a.js', 5), finding('a.js', 5, 'critical')] },
    { name: 'two', findings: [finding('src/a.js', 7, 'medium')] },
    { name: 'three', findings: [finding('a.js', 5, 'high')] },
  ]);
  assert.equal(agreed.length, 1);
  assert.deepEqual(agreed[0].by, ['one', 'two', 'three']);
  assert.equal(agreed[0].severity, 'high');
  assert.equal(single.length, 1);
});

test('verdict needs half of reviewers requesting changes; an agreed high finding requests changes', () => {
  const reviews = [
    { verdict: 'CHANGES_REQUESTED' },
    { verdict: 'APPROVE' },
    { verdict: 'APPROVE' },
  ];
  assert.equal(swarmVerdict(reviews, []), 'APPROVE');
  assert.equal(swarmVerdict(reviews.slice(0, 2), []), 'CHANGES_REQUESTED');
  assert.equal(swarmVerdict([{ verdict: 'APPROVE' }], [{ file: 'a.js', line: 1, severity: 'high' }]), 'CHANGES_REQUESTED');
});

test('an agreed low or medium finding alone does not request changes; an agreed high one does', () => {
  const reviews = [{ name: 'a', verdict: 'APPROVE' }, { name: 'b', verdict: 'APPROVE' }, { name: 'c', verdict: 'CHANGES_REQUESTED' }];
  assert.equal(swarmVerdict(reviews, [{ severity: 'medium', by: ['a', 'b'] }]), 'APPROVE');
  assert.equal(swarmVerdict(reviews, [{ severity: 'high', by: ['a', 'b'] }]), 'CHANGES_REQUESTED');
  assert.equal(swarmVerdict(reviews.slice(1), []), 'CHANGES_REQUESTED', 'half the reviewers ask for changes');
});
