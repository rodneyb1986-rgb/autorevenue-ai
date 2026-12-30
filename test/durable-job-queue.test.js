'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createDurableJobQueue } = require('../lib/durable-job-queue');

function fakePool() {
  const calls = [];
  return { calls, async query(sql, params) {
    calls.push({ sql, params });
    if (sql.includes('RETURNING id, job_type, status')) return { rows: [{ id: 'job-1', job_type: params[0], status: 'queued' }] };
    if (sql.includes('RETURNING j.id')) return { rows: [{ id: 'job-1', job_type: 'workspace.review', payload: {}, attempts: 1, max_attempts: 5, locked_by: params[0], locked_until: new Date(Date.now()+60000) }] };
    return { rows: [], rowCount: 1 };
  }};
}

test('durable queue enqueues with an idempotency key and JSON payload', async () => {
  const pool = fakePool(), queue = createDurableJobQueue(pool);
  const result = await queue.enqueue('workspace.review', { source: 'timer' }, 'review:2026-12-21');
  assert.equal(result.id, 'job-1');
  assert.match(pool.calls[0].sql, /ON CONFLICT \(dedupe_key\) DO NOTHING/);
  assert.equal(pool.calls[0].params[1], JSON.stringify({ source: 'timer' }));
});

test('claim uses row locking, reclaims expired leases and creates a unique fencing token', async () => {
  const pool = fakePool(), queue = createDurableJobQueue(pool);
  const first = await queue.claim('worker-a');
  const second = await queue.claim('worker-a');
  assert.equal(first.id, 'job-1');
  assert.notEqual(first.locked_by, second.locked_by);
  assert.match(pool.calls[0].sql, /FOR UPDATE SKIP LOCKED/);
  assert.match(pool.calls[0].sql, /locked_until < now\(\)/);
});

test('completion is fenced to the current unexpired lease', async () => {
  const pool = fakePool(), queue = createDurableJobQueue(pool);
  const job = await queue.claim('worker-a');
  assert.equal(await queue.complete(job.id, { ok: true }), true);
  assert.match(pool.calls[1].sql, /locked_by=\$3 AND locked_until>now\(\)/);
  assert.equal(pool.calls[1].params[2], job.locked_by);
});

test('failure is fenced and requeues with backoff or eventually marks terminal failure', async () => {
  const pool = fakePool(), queue = createDurableJobQueue(pool, { maxAttempts: 3 });
  const first = await queue.claim('worker-a');
  await queue.fail(first, new Error('temporary'));
  assert.equal(pool.calls[1].params[1], 'queued');
  assert.equal(pool.calls[1].params[2], 'temporary');
  assert.match(pool.calls[1].sql, /locked_by=\$5 AND locked_until>now\(\)/);
  const terminal = await queue.claim('worker-a');
  terminal.attempts = 3;
  terminal.max_attempts = 3;
  await queue.fail(terminal, new Error('fatal'));
  assert.equal(pool.calls[3].params[1], 'failed');
});

test('stale or unclaimed workers cannot complete or fail jobs', async () => {
  const pool = fakePool(), firstQueue = createDurableJobQueue(pool), secondQueue = createDurableJobQueue(pool);
  const job = await firstQueue.claim('worker-a');
  assert.equal(await secondQueue.complete(job.id, { ok: true }), false);
  assert.equal(await secondQueue.fail(job, new Error('stale')), false);
  assert.equal(pool.calls.length, 1);
});

test('rejects invalid job types and missing database pools', async () => {
  assert.throws(() => createDurableJobQueue(null), /pool is required/);
  const queue = createDurableJobQueue(fakePool());
  await assert.rejects(queue.enqueue('bad type'), /Invalid job type/);
});

test('completion with a claim rejects the previous attempt even within the same queue', async () => {
  const pool = fakePool();
  const queue = createDurableJobQueue(pool);
  const stale = await queue.claim('worker-a');
  const current = await queue.claim('worker-a');
  assert.equal(await queue.complete(stale, { stale: true }), false);
  assert.equal(await queue.fail(stale, new Error('stale')), false);
  assert.equal(pool.calls.length, 2);
  assert.equal(await queue.complete(current, { ok: true }), true);
});
