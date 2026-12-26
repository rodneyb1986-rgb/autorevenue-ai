'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createDurableJobQueue } = require('../lib/durable-job-queue');

function fakePool() {
  const calls = [];
  return { calls, async query(sql, params) {
    calls.push({ sql, params });
    if (sql.includes('RETURNING id, job_type, status')) return { rows: [{ id: 'job-1', job_type: params[0], status: 'queued' }] };
    if (sql.includes('RETURNING j.id')) return { rows: [{ id: 'job-1', job_type: 'workspace.review', payload: {}, attempts: 1, max_attempts: 5 }] };
    if (sql.includes('RETURNING id, locked_until')) return { rows: [{ id: 'job-1', locked_until: new Date().toISOString() }] };
    if (sql.includes('AS queued')) return { rows: [{ queued: 2, running: 1, expired: 0, failed: 1, completed: 8, oldest_queued_seconds: 30 }] };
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

test('claim uses row locking and reclaims expired worker leases', async () => {
  const pool = fakePool(), queue = createDurableJobQueue(pool);
  const job = await queue.claim('worker-a');
  assert.equal(job.id, 'job-1');
  assert.match(pool.calls[0].sql, /FOR UPDATE SKIP LOCKED/);
  assert.match(pool.calls[0].sql, /locked_until < now\(\)/);
});

test('completion stores a result and clears the lease', async () => {
  const pool = fakePool(), queue = createDurableJobQueue(pool);
  assert.equal(await queue.complete({ id: 'job-1', attempts: 2 }, { ok: true }, 'worker-a'), true);
  assert.deepEqual(pool.calls[0].params.slice(2), ['worker-a', 2]);
  assert.match(pool.calls[0].sql, /locked_by=\$3 AND attempts=\$4 AND locked_until > now\(\)/);
  assert.match(pool.calls[0].sql, /status='completed'/);
  assert.equal(pool.calls[0].params[1], JSON.stringify({ ok: true }));
});

test('failure requeues with backoff and eventually marks terminal failure', async () => {
  const pool = fakePool(), queue = createDurableJobQueue(pool, { maxAttempts: 3 });
  await queue.fail({ id: 'job-1', attempts: 1, max_attempts: 3 }, new Error('temporary'), 'worker-a');
  assert.equal(pool.calls[0].params[1], 'queued');
  assert.equal(pool.calls[0].params[2], 'temporary');
  await queue.fail({ id: 'job-2', attempts: 3, max_attempts: 3 }, new Error('fatal'), 'worker-b');
  assert.deepEqual(pool.calls[1].params.slice(4), ['worker-b', 3]);
  assert.match(pool.calls[1].sql, /locked_by=\$5 AND attempts=\$6 AND locked_until > now\(\)/);
  assert.equal(pool.calls[1].params[1], 'failed');
});

test('rejects invalid job types and missing database pools', async () => {
  assert.throws(() => createDurableJobQueue(null), /pool is required/);
  const queue = createDurableJobQueue(fakePool());
  await assert.rejects(queue.enqueue('bad type'), /Invalid job type/);
});

test('heartbeat extends only the current worker lease', async () => {
  const pool = fakePool(), queue = createDurableJobQueue(pool);
  const renewed = await queue.heartbeat('job-1', 'worker-a', 2);
  assert.equal(renewed.id, 'job-1');
  assert.match(pool.calls[0].sql, /locked_by=\$2/);
  assert.match(pool.calls[0].sql, /locked_until > now\(\)/);
});

test('queue metrics expose queued, active, expired, failed and completed work', async () => {
  const queue = createDurableJobQueue(fakePool());
  const stats = await queue.metrics();
  assert.equal(stats.queued, 2);
  assert.equal(stats.completed, 8);
  assert.equal(stats.failed, 1);
});
