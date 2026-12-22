'use strict';
// Isolated integration fixture for PR 60, revision f0c6d26. No app startup or real job tables.
const test=require('node:test'),assert=require('node:assert/strict');
const crypto=require('node:crypto');
'use strict';

const MAX_TEXT = 1000;
function boundedText(value, field, max = MAX_TEXT) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Invalid plan field: ' + field);
  return value.trim().slice(0, max);
}
function boundedList(value, field, maxItems = 8) {
  if (!Array.isArray(value)) throw new Error('Invalid plan list: ' + field);
  return value.slice(0, maxItems).map((item, index) => boundedText(item, field + '[' + index + ']', 500));
}
function validateAgentPlan(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Planner output must be a JSON object.');
  if (!Array.isArray(input.steps) || input.steps.length < 3 || input.steps.length > 6) {
    throw new Error('A valid plan must contain 3 to 6 steps.');
  }
  const steps = input.steps.map((step, index) => {
    if (!step || typeof step !== 'object' || Array.isArray(step)) throw new Error('Invalid plan step ' + index + '.');
    if (typeof step.approvalRequired !== 'boolean') throw new Error('Every plan step must explicitly state approvalRequired.');
    return {
      step: boundedText(step.step, 'steps.step', 500),
      ownerAction: boundedText(step.ownerAction, 'steps.ownerAction', 500),
      successCheck: boundedText(step.successCheck, 'steps.successCheck', 500),
      // All external or financial operations remain blocked pending a separate owner approval.
      approvalRequired: step.approvalRequired
    };
  });
  const budget = Number(input.budgetCapUsd);
  if (!Number.isFinite(budget) || budget < 0 || budget > 0) {
    throw new Error('Plans must have a zero-dollar budget until spending permissions are implemented.');
  }
  const days = Number(input.timeboxDays);
  if (!Number.isInteger(days) || days < 1 || days > 14) throw new Error('Plan timebox must be an integer from 1 to 14 days.');
  const operation = boundedText(input.operation, 'operation', 80);
  if (operation !== 'review_workspace_evidence') throw new Error('Unsupported internal operation.');
  return {
    operation,
    objective: boundedText(input.objective, 'objective'),
    assumptions: boundedList(input.assumptions || [], 'assumptions'),
    steps,
    successMetric: boundedText(input.successMetric, 'successMetric', 300),
    target: boundedText(input.target, 'target', 300),
    budgetCapUsd: 0,
    timeboxDays: days,
    risks: boundedList(input.risks || [], 'risks'),
    nextAction: boundedText(input.nextAction, 'nextAction', 500)
  };
}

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

  async function complete(id, result = {}) {
    const leaseToken = activeLeases.get(String(id));
    if (!leaseToken) return false;
    const updated = await pool.query(
      `UPDATE autorevenue_ai_jobs SET status='completed', result=$2::jsonb,
       locked_by=NULL, locked_until=NULL, last_error=NULL, completed_at=now(), updated_at=now()
       WHERE id=$1 AND status='running' AND locked_by=$3 AND locked_until>now()`,
      [id, JSON.stringify(result && typeof result === 'object' ? result : { value: result }), leaseToken]
    );
    activeLeases.delete(String(id));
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
    activeLeases.delete(String(job.id));
    return Boolean(updated.rowCount);
  }

  return { enqueue, claim, complete, fail };
}


function eligibleEvidenceTask(task) {
  if (!task?.id || task.executionBrief || !['New', 'In progress'].includes(task.status)
      || !['revenue_experiment', 'measurement'].includes(task.type)
      || !task.plan?.createdAt || task.plan.budgetCapUsd !== 0
      || task.plan.operation !== 'review_workspace_evidence') return false;
  try { validateAgentPlan(task.plan); } catch { return false; }
  return true;
}

// Queue references only. Never interpret free-form plan steps as commands.
async function enqueueEvidence(queue, tasks) {
  const candidates = tasks.filter(eligibleEvidenceTask)
    .sort((a, b) => (Number(b.priorityScore) || 0) - (Number(a.priorityScore) || 0));
  let added = 0;
  for (const task of candidates) {
    const payload = { taskId: task.id, planCreatedAt: task.plan.createdAt };
    const key = 'workspace.evidence:' + task.id + ':' + task.plan.createdAt;
    if (await queue.enqueue('workspace.evidence', payload, key)) added++;
    if (added === 3) break;
  }
  return added;
}

function targetTask(tasks, payload) {
  if (!payload?.taskId || !payload.planCreatedAt) return null;
  return tasks.find(task => task?.id === payload.taskId
    && task.plan?.createdAt === payload.planCreatedAt && eligibleEvidenceTask(task)) || null;
}


function task(id = 'a', priorityScore = 1) {
  return { id, priorityScore, type: 'measurement', status: 'New', plan: {
    operation: 'review_workspace_evidence', createdAt: '2026-12-22T00:00:00Z',
    objective: 'Measure', successMetric: 'Count', target: 'One', nextAction: 'Review',
    budgetCapUsd: 0, timeboxDays: 1, steps: Array.from({ length: 3 }, () =>
      ({ step: 'Review', ownerAction: 'Check', successCheck: 'Verify', approvalRequired: true }))
  }};
}

let state, writes=0;
async function saveState(next){state=next;writes++}
async function executeSafeInternalTaskPlan(target) {
  const eligible = target ? targetTask(state.agentTasks || [], target) : (state.agentTasks || [])
    .filter(task => task.plan?.operation === 'review_workspace_evidence'
      && ['New', 'In progress'].includes(task.status)
      && ['revenue_experiment', 'measurement'].includes(task.type)
      && !task.executionBrief)
    .sort((a,b)=>(Number(b.priorityScore)||0)-(Number(a.priorityScore)||0))[0];
  if (!eligible) return { executed:false, reason:'no_eligible_safe_internal_operation' };

  // This operation only computes aggregates from existing workspace records.
  // It never reads lead contact details or sends/publishes/shares anything.
  const revenue = Array.isArray(state.revenue) ? state.revenue : [];
  const manual = revenue.filter(row => !row.checkoutSessionId && !/^Stripe sale:/i.test(String(row.source || '')));
  const sum = type => Number(manual.filter(row => row.type === type)
    .reduce((total,row)=>total+Math.max(0,Number(row.amount)||0),0).toFixed(2));
  const brief = {
    operation:'review_workspace_evidence',
    taskId:eligible.id,
    taskType:eligible.type,
    workspaceEvidence:{
      opportunitiesSaved:(state.opportunities||[]).length,
      campaignsSaved:(state.campaigns||[]).length,
      contentDraftsSaved:(state.content||[]).length,
      manualLedgerEntries:manual.length,
      recordedIncomeUsd:sum('Income'),
      recordedExpensesUsd:sum('Expense'),
      recordedNetUsd:Number((sum('Income')-sum('Expense')).toFixed(2)),
      paidOrders:(state.orders||[]).filter(order=>order.paymentStatus==='paid').length
    },
    findings:[
      'Counts and ledger totals are calculated from records currently saved in this workspace.',
      'Recorded ledger amounts are not a forecast and do not establish future sales or profitability.',
      'No customer contact, publication, purchase, paid action, or external data sharing was performed.'
    ],
    nextOwnerAction:'Review the evidence and decide whether to continue with the task.',
    createdAt:new Date().toISOString()
  };
  const next=structuredClone(state);
  const task=(next.agentTasks||[]).find(item=>item.id===eligible.id);
  if (!task || task.executionBrief || !['New','In progress'].includes(task.status)) {
    return {executed:false,reason:'task_changed_before_execution'};
  }
  task.executionBrief=brief;
  task.status='In progress';
  task.updatedAt=brief.createdAt;
  task.executionLog=[{at:brief.createdAt,event:'safe_internal_operation_executed',status:task.status,note:'Generated a workspace evidence brief from saved aggregate records; no external action taken.'},...(task.executionLog||[])].slice(0,50);
  await saveState(next);
  const verified=(state.agentTasks||[]).find(item=>item.id===eligible.id);
  const verifiedOk=Boolean(verified?.executionBrief?.createdAt===brief.createdAt
    && verified.executionBrief.operation==='review_workspace_evidence');
  if (!verifiedOk) throw new Error('Internal operation verification failed after save.');
  return {executed:true,verified:true,taskId:eligible.id,operation:brief.operation};
}


test('PR60 PG integration', {skip: !process.env.DATABASE_URL || new URL(process.env.DATABASE_URL).pathname !== '/autorevenue_ai_integration_db'},async()=>{
 const {Client}=require('pg');
 const db=new Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:8000,statement_timeout:5000});
 await db.connect();
 try{
   assert.equal((await db.query('SELECT current_database() AS name')).rows[0].name,'autorevenue_ai_integration_db');
   await db.query('BEGIN');
   await db.query('SET LOCAL search_path TO pg_temp');
   await db.query("CREATE TEMP TABLE autorevenue_ai_jobs (id bigserial PRIMARY KEY, job_type text NOT NULL, payload jsonb NOT NULL DEFAULT '{}'::jsonb, dedupe_key text UNIQUE, status text NOT NULL CHECK (status IN ('queued','running','completed','failed')), priority integer NOT NULL DEFAULT 0, attempts integer NOT NULL DEFAULT 0, max_attempts integer NOT NULL DEFAULT 5, run_at timestamptz NOT NULL DEFAULT now(), locked_by text, locked_until timestamptz, last_error text, result jsonb, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz)");
   const q=createDurableJobQueue(db), other=createDurableJobQueue(db);
   state={agentTasks:[task('a'),task('b',9)]};
   assert.equal(await enqueueEvidence(q,state.agentTasks),2);
   assert.equal(await enqueueEvidence(other,state.agentTasks),0);
   // PostgreSQL now() is frozen at BEGIN, earlier than JS enqueue timestamps.
   await db.query("UPDATE pg_temp.autorevenue_ai_jobs SET run_at=now()-interval '1 minute'");
   const job=await q.claim(), second=await other.claim();
   assert.notEqual(job.id,second.id);
   assert.equal(await q.claim(),null);
   assert.equal((await executeSafeInternalTaskPlan(job.payload)).verified,true);
   assert.equal((await executeSafeInternalTaskPlan(job.payload)).executed,false);
   assert.equal(writes,1);
   assert.equal(await q.complete(job.id,{ok:true}),true);
   assert.equal(await other.fail(second,new Error('synthetic retry')),true);
   assert.equal(await q.claim(),null);
   await db.query("UPDATE pg_temp.autorevenue_ai_jobs SET run_at=now()-interval '1 minute' WHERE status='queued'");
   const retry=await q.claim();
   assert.equal(retry.attempts,2);
   await db.query("UPDATE pg_temp.autorevenue_ai_jobs SET locked_until=now()-interval '1 minute' WHERE status='running'");
   const reclaimed=await other.claim();
   assert.equal(reclaimed.attempts,3);
   assert.equal(await q.complete(retry.id),false);
   await db.query("UPDATE pg_temp.autorevenue_ai_jobs SET attempts=5,locked_until=now()-interval '1 minute' WHERE status='running'");
   assert.equal(await q.claim(),null);
   assert.equal((await db.query("SELECT status FROM pg_temp.autorevenue_ai_jobs WHERE id=$1",[second.id])).rows[0].status,'failed');
   console.log('PR60 PG PASS dedupe replay retry fencing exhaustion');
 }finally{await db.query('ROLLBACK');await db.end()}
});
