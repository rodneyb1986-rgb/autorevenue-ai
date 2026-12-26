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

  async function heartbeat(id, workerId, attempt) {
    const result = await pool.query(
      `UPDATE autorevenue_ai_jobs SET locked_until=now()+($3 * interval '1 second'), updated_at=now()
       WHERE id=$1 AND status='running' AND locked_by=$2 AND attempts=$4 AND locked_until > now()
       RETURNING id, locked_until`,
      [id, String(workerId || '').slice(0, 120), leaseSeconds, attempt]
    );
    return result.rows[0] || null;
  }

  async function metrics() {
    const result = await pool.query(
      `SELECT count(*) FILTER (WHERE status='queued')::int AS queued,
              count(*) FILTER (WHERE status='running' AND locked_until > now())::int AS running,
              count(*) FILTER (WHERE status='running' AND (locked_until IS NULL OR locked_until <= now()))::int AS expired,
              count(*) FILTER (WHERE status='failed')::int AS failed,
              count(*) FILTER (WHERE status='completed')::int AS completed,
              EXTRACT(EPOCH FROM (now()-min(created_at) FILTER (WHERE status='queued')))::int AS oldest_queued_seconds
       FROM autorevenue_ai_jobs`
    );
    return result.rows[0] || { queued: 0, running: 0, expired: 0, failed: 0, completed: 0, oldest_queued_seconds: null };
  }

  async function complete(job, result, workerId) {
    const updated = await pool.query(
      `UPDATE autorevenue_ai_jobs SET status='completed', result=$2::jsonb,
       locked_by=NULL, locked_until=NULL, last_error=NULL, completed_at=now(), updated_at=now()
       WHERE id=$1 AND status='running' AND locked_by=$3 AND attempts=$4 AND locked_until > now()`,
      [job.id, JSON.stringify(result && typeof result === 'object' ? result : { value: result }),
        String(workerId).slice(0, 120), job.attempts]
    );
    return updated.rowCount > 0;
  }

  async function fail(job, error, workerId) {
    const message = String(error && error.message || error || 'Job failed').slice(0, 1000);
    const terminal = Number(job.attempts) >= Math.min(maxAttempts, Number(job.max_attempts) || maxAttempts);
    const delaySeconds = Math.min(6 * 60 * 60, 30 * (2 ** Math.max(0, Number(job.attempts || 1) - 1)));
    const updated = await pool.query(
      `UPDATE autorevenue_ai_jobs SET status=$2, last_error=$3,
       run_at=CASE WHEN $2='queued' THEN now()+($4 * interval '1 second') ELSE run_at END,
       locked_by=NULL, locked_until=NULL, updated_at=now()
       WHERE id=$1 AND status='running' AND locked_by=$5 AND attempts=$6 AND locked_until > now()`,
      [job.id, terminal ? 'failed' : 'queued', message, delaySeconds, String(workerId).slice(0, 120), job.attempts]
    );
    return updated.rowCount > 0;
  }

  return { enqueue, claim, heartbeat, metrics, complete, fail };
}

module.exports = { createDurableJobQueue };
