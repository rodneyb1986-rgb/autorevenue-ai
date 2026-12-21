'use strict';

/**
 * PostgreSQL-backed job queue. Jobs are leased atomically so multiple worker
 * instances cannot claim the same pending row. A crashed worker's lease expires
 * and the job becomes claimable again.
 */
function createDurableJobQueue(pool, options = {}) {
  if (!pool || typeof pool.query !== 'function') throw new TypeError('A PostgreSQL-compatible pool is required.');
  const leaseSeconds = Math.max(30, Number(options.leaseSeconds) || 180);
  const maxAttempts = Math.max(1, Number(options.maxAttempts) || 5);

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
    const result = await pool.query(
      `WITH candidate AS (
         SELECT id FROM autorevenue_ai_jobs
         WHERE (status = 'queued' AND run_at <= now())
            OR (status = 'running' AND locked_until < now())
         ORDER BY priority DESC, run_at ASC, created_at ASC
         FOR UPDATE SKIP LOCKED LIMIT 1
       )
       UPDATE autorevenue_ai_jobs j
       SET status='running', attempts=j.attempts+1, locked_by=$1,
           locked_until=now()+($2 * interval '1 second'), updated_at=now()
       FROM candidate c WHERE j.id=c.id
       RETURNING j.id, j.job_type, j.payload, j.attempts, j.max_attempts`,
      [String(workerId).slice(0, 120), leaseSeconds]
    );
    return result.rows[0] || null;
  }

  async function complete(id, result = {}) {
    await pool.query(
      `UPDATE autorevenue_ai_jobs SET status='completed', result=$2::jsonb,
       locked_by=NULL, locked_until=NULL, last_error=NULL, completed_at=now(), updated_at=now()
       WHERE id=$1 AND status='running'`,
      [id, JSON.stringify(result && typeof result === 'object' ? result : { value: result })]
    );
  }

  async function fail(job, error) {
    const message = String(error && error.message || error || 'Job failed').slice(0, 1000);
    const terminal = Number(job.attempts) >= Math.min(maxAttempts, Number(job.max_attempts) || maxAttempts);
    const delaySeconds = Math.min(6 * 60 * 60, 30 * (2 ** Math.max(0, Number(job.attempts || 1) - 1)));
    await pool.query(
      `UPDATE autorevenue_ai_jobs SET status=$2, last_error=$3,
       run_at=CASE WHEN $2='queued' THEN now()+($4 * interval '1 second') ELSE run_at END,
       locked_by=NULL, locked_until=NULL, updated_at=now()
       WHERE id=$1 AND status='running'`,
      [job.id, terminal ? 'failed' : 'queued', message, delaySeconds]
    );
  }

  return { enqueue, claim, complete, fail };
}

module.exports = { createDurableJobQueue };
