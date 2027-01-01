'use strict';

// A polling tick, a completed queue row, and an actual review are different
// events. A skipped check must never replace the last successful review.
const types = [
  'workspace.review', 'seo.review', 'workspace.self_improvement',
  'seo.monitoring', 'seo.metadata', 'workspace.evidence', 'hayspear.search'
];
const minute = 60000;
const day = 1440 * minute;

// Keep large job results, raw messages, identifiers and task text out of the response.
const activitySql = `
  WITH latest AS (
    SELECT DISTINCT ON (job_type) id FROM autorevenue_ai_jobs
    WHERE job_type = ANY($1::text[]) ORDER BY job_type, created_at DESC, id DESC
  ), reviews AS (
    SELECT DISTINCT ON (job_type) id FROM autorevenue_ai_jobs
    WHERE job_type IN ('workspace.review','seo.review') AND status='completed'
      AND result->'run' IS NOT NULL AND result->>'skipped' IS DISTINCT FROM 'true'
    ORDER BY job_type, completed_at DESC NULLS LAST, id DESC
  ), pending AS (
    SELECT count(*) FILTER (WHERE status='queued')::int AS queued,
      count(*) FILTER (WHERE status='running' AND locked_until > now())::int AS running,
      count(*) FILTER (WHERE status='running' AND (locked_until IS NULL OR locked_until <= now()))::int AS expired
    FROM autorevenue_ai_jobs WHERE status IN ('queued','running')
  )
  SELECT j.job_type, j.status, j.created_at, j.updated_at, j.completed_at, j.run_at,
    l.id IS NOT NULL AS latest, r.id IS NOT NULL AS reviewed,
    j.last_error ILIKE '%invalid_grant%' AS reconnect,
    j.result->>'skipped' = 'true' AS skipped,
    j.result->>'reason' IN ('not_due','review_interval_not_due','publish_interval_not_due') AS not_due,
    j.result->'processed' AS processed, j.result->'verified' AS verified,
    j.result#>'{run,counts,tasks}' AS tasks, j.result#>'{run,taskPlanning,prepared}' AS planned,
    j.result#>'{run,evidenceScope,pagesSampled}' AS pages, j.result#>'{run,createdTasks}' AS created,
    j.result#>>'{run,evidenceScope,gscSource}' AS search_source,
    j.result#>'{report,observedClosedTasks}' AS observations,
    p.queued, p.running, p.expired
  FROM pending p LEFT JOIN autorevenue_ai_jobs j ON j.id IN (SELECT id FROM latest UNION SELECT id FROM reviews)
  LEFT JOIN latest l ON l.id=j.id LEFT JOIN reviews r ON r.id=j.id
  ORDER BY j.updated_at DESC, j.id DESC`;

function jobOutcome(row) {
  if (row.status === 'failed') return row.reconnect ? 'reconnect' : 'failed';
  if (row.status === 'queued' || row.status === 'running') return row.status;
  if (row.status !== 'completed') return 'unknown';
  if (row.skipped) return row.not_due ? 'not_due' : 'skipped';
  if (row.job_type === 'workspace.evidence' && row.verified !== true) return 'skipped';
  if (row.job_type === 'seo.monitoring' && row.processed === 0) return 'checked';
  return 'completed';
}

function workerState(pulse, now, pending) {
  if (!pulse.enabled) return 'disabled';
  if (pulse.error) return 'error';
  if (pending.expired) return 'delayed';
  if (pulse.started && now - pulse.started < 15 * minute && pending.running) return 'working';
  if (!pulse.success) return pulse.started && now - pulse.started < 3 * minute ? 'starting' : 'unknown';
  if (now - pulse.success > 3 * minute) return 'delayed';
  return pending.running ? 'working' : 'online';
}

const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
async function readActivity(pool, pulse, shadowEnabled, now = Date.now()) {
  const { rows } = await pool.query(activitySql, [types]);
  const { queued, running, expired } = rows[0];
  const worker = workerState(pulse, now, { running, expired });
  const jobs = rows.filter(r => r.latest && types.includes(r.job_type)).map(r => ({
    type: r.job_type, outcome: jobOutcome(r), at: r.updated_at,
    due: r.status === 'queued' ? r.run_at : null,
    processed: count(r.processed), observations: count(r.observations)
  }));
  const reviews = rows.filter(r => r.reviewed).map(r => ({
    type: r.job_type, at: r.completed_at, tasks: count(r.tasks), planPrepared: r.planned === true,
    pages: count(r.pages), created: count(r.created),
    search: ['fresh','saved'].includes(r.search_source) ? r.search_source : 'unavailable'
  }));
  return {
    worker, lastPoll: pulse.success, asOf: now, queued, running, expired,
    shadowEnabled, jobs, reviews,
    nextMonitoringCheck: (Math.floor(now / (15 * minute)) + 1) * 15 * minute,
    nextDailyCheck: (Math.floor(now / day) + 1) * day
  };
}

module.exports = { readActivity, workerState, jobOutcome };
