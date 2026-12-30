'use strict';

const crypto = require('node:crypto');

/**
 * PostgreSQL-backed job queue. Jobs are leased atomically so multiple worker
 * instances cannot claim the same pending row. Every claim gets a fencing
 * token: an expired worker cannot complete or fail a job after another worker
 * has reclaimed it.
 */
function createDurableJobQueue(pool, options = {}) {
  if (!pool || typeof pool.query !== 'function') throw new TypeError('A PostgreSQL-compatible pool is required.');
  const leaseSeconds = Math.max(30, Number(options.leaseSeconds) || 900);
  const maxAttempts = Math.max(1, Number(options.maxAttempts) || 5);
  const activeLeases = new Map();

  async function enqueue(type, payload = {}, dedupeKey = null, runAt = new Date()) {
    if (!/^[a-z][a-z0-9_.-]{1,79}$/.test(String(type))) throw new TypeError('Invalid job type.');
    const result = await pool.query(
      `INSERT INTO autorevenue_ai_jobs (job_type, payload, dedupe_key, status, run_at, created_at, updated_at)
       VALUES ($1, $2::jsonb, $3, 'queued', $4, now(), now())
       ON CONFLICT (dedupe_key) DO NOTHING RETURNING id, job_type, status`,
      [type, JSON.stringify(payload && typeof payload === 'object' ? payload : {}), dedupeKey, runAt]
    );
    return result.rows[0] || null;
  }

  async function claim(workerId = 'web-worker') {
    const leaseToken = String(workerId).slice(0, 80) + ':' + crypto.randomUUID();
    const result = await pool.query(
      `WITH exhausted AS (
         UPDATE autorevenue_ai_jobs SET status='failed', locked_by=NULL, locked_until=NULL,
           last_error='Worker lease expired at retry limit', updated_at=now()
         WHERE status='running' AND locked_until < now() AND attempts >= LEAST(max_attempts, $3)
       ), candidate AS (
         SELECT id FROM autorevenue_ai_jobs
         WHERE (status = 'queued' AND run_at <= now())
            OR (status = 'running' AND locked_until < now() AND attempts < LEAST(max_attempts, $3))
         ORDER BY priority DESC, run_at ASC, created_at ASC
         FOR UPDATE SKIP LOCKED LIMIT 1
       )
       UPDATE autorevenue_ai_jobs j
       SET status='running', attempts=j.attempts+1, locked_by=$1,
           locked_until=now()+($2 * interval '1 second'), updated_at=now()
       FROM candidate c WHERE j.id=c.id
       RETURNING j.id, j.job_type, j.payload, j.attempts, j.max_attempts, j.locked_by, j.locked_until`,
      [leaseToken, leaseSeconds, maxAttempts]
    );
    const job = result.rows[0] || null;
    if (job) activeLeases.set(String(job.id), leaseToken);
    return job;
  }

  async function heartbeat(job) {
    const renewed = await pool.query(
      `UPDATE autorevenue_ai_jobs
       SET locked_until=now()+($3 * interval '1 second'), updated_at=now()
       WHERE id=$1 AND status='running' AND locked_by=$2 AND locked_until>now()
       RETURNING id, locked_until`,
      [job.id, job.locked_by, leaseSeconds]
    );
    return renewed.rows[0] || null;
  }

  async function complete(jobOrId, result = {}) {
    const job = typeof jobOrId === 'object' ? jobOrId : null;
    const id = job ? job.id : jobOrId;
    const leaseToken = activeLeases.get(String(id));
    if (!leaseToken || (job && job.locked_by !== leaseToken)) return false;
    const updated = await pool.query(
      `UPDATE autorevenue_ai_jobs SET status='completed', result=$2::jsonb,
       locked_by=NULL, locked_until=NULL, last_error=NULL, completed_at=now(), updated_at=now()
       WHERE id=$1 AND status='running' AND locked_by=$3 AND locked_until>now()`,
      [id, JSON.stringify(result && typeof result === 'object' ? result : { value: result }), leaseToken]
    );
    if (activeLeases.get(String(id)) === leaseToken) activeLeases.delete(String(id));
    return Boolean(updated.rowCount);
  }

  async function fail(job, error) {
    const leaseToken = activeLeases.get(String(job.id));
    if (!leaseToken || leaseToken !== job.locked_by) return false;
    const message = String(error && error.message || error || 'Job failed').slice(0, 1000);
    const terminal = Number(job.attempts) >= Math.min(maxAttempts, Number(job.max_attempts) || maxAttempts);
    const delaySeconds = Math.min(6 * 60 * 60, 30 * (2 ** Math.max(0, Number(job.attempts || 1) - 1)));
    const updated = await pool.query(
      `UPDATE autorevenue_ai_jobs SET status=$2, last_error=$3,
       run_at=CASE WHEN $2='queued' THEN now()+($4 * interval '1 second') ELSE run_at END,
       locked_by=NULL, locked_until=NULL, updated_at=now()
       WHERE id=$1 AND status='running' AND locked_by=$5 AND locked_until>now()`,
      [job.id, terminal ? 'failed' : 'queued', message, delaySeconds, leaseToken]
    );
    if (activeLeases.get(String(job.id)) === leaseToken) activeLeases.delete(String(job.id));
    return Boolean(updated.rowCount);
  }

  return { enqueue, claim, heartbeat, complete, fail };
}

module.exports = { createDurableJobQueue };
