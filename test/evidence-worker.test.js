'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { enqueueEvidence, targetTask } = require('../lib/evidence-worker');
const { createDurableJobQueue } = require('../lib/durable-job-queue');
function task(id = 'a', priorityScore = 1) {
  return { id, priorityScore, type: 'measurement', status: 'New', plan: {
    operation: 'review_workspace_evidence', createdAt: '2026-12-22T00:00:00Z',
    objective: 'Measure', successMetric: 'Count', target: 'One', nextAction: 'Review',
    budgetCapUsd: 0, timeboxDays: 1, steps: Array.from({ length: 3 }, () =>
      ({ step: 'Review', ownerAction: 'Check', successCheck: 'Verify', approvalRequired: true }))
  }};
}
function mockQueue() {
  const jobs = new Map();
  return { jobs, async enqueue(type, payload, key) {
    assert.equal(type, 'workspace.evidence');
    if (jobs.has(key)) return null;
    jobs.set(key, payload);
    return true;
  }};
}
test('concurrent checks deduplicate by task and plan, without sending plan text', async () => {
  const queue = mockQueue(), tasks = [task()];
  await Promise.all([enqueueEvidence(queue, tasks), enqueueEvidence(queue, tasks)]);
  assert.deepEqual([...queue.jobs.values()], [{ taskId: 'a', planCreatedAt: tasks[0].plan.createdAt }]);
  tasks[0].plan.createdAt = '2026-12-23T00:00:00Z';
  assert.equal(await enqueueEvidence(queue, tasks), 1);
});
test('priority order and bounded batches allow later tasks past duplicates', async () => {
  const queue = mockQueue(), tasks = [1,2,3,4].map(n => task(String(n), n));
  assert.equal(await enqueueEvidence(queue, tasks), 3);
  assert.equal(await enqueueEvidence(queue, tasks), 1);
  assert.deepEqual([...queue.jobs.values()].map(p => p.taskId), ['4','3','2','1']);
});
test('rechecks eligibility and never switches to a different task', async () => {
  const a = task(), b = task('b', 5), payload = { taskId: a.id, planCreatedAt: a.plan.createdAt };
  assert.equal(targetTask([b,a], payload), a);
  for (const change of [{ status: 'Done' }, { executionBrief: {} }, { type: 'outreach' },
    { plan: null }, ...[{ createdAt: 'later' }, { operation: 'publish' }, { steps: [] },
      { budgetCapUsd: 1 }].map(fields => ({ plan: { ...a.plan, ...fields } }))]) {
    const tasks = [b, { ...a, ...change }];
    assert.equal(targetTask(tasks, payload), null);
    assert.equal(await enqueueEvidence(mockQueue(), [tasks[1]]), change.plan?.createdAt === 'later' ? 1 : 0);
  }
  assert.equal(targetTask([a], {}), null);
});
test('expired leases are terminal at the attempt limit', async () => {
  const queue = createDurableJobQueue({ async query(sql, params) {
    assert.match(sql, /attempts >= LEAST/);
    assert.match(sql, /attempts < LEAST/);
    assert.equal(params[2], 5);
    return { rows: [] };
  }});
  await queue.claim();
});
