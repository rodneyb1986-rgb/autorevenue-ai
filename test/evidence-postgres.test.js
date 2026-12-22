'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createDurableJobQueue } = require('../lib/durable-job-queue');
const { enqueueEvidence, targetTask } = require('../lib/evidence-worker');
function task(id = 'a', priorityScore = 1) {
  return { id, priorityScore, type: 'measurement', status: 'New', plan: {
    operation: 'review_workspace_evidence', createdAt: '2026-12-22T00:00:00Z',
    objective: 'Measure', successMetric: 'Count', target: 'One', nextAction: 'Review',
    budgetCapUsd: 0, timeboxDays: 1, steps: Array.from({ length: 3 }, () =>
      ({ step: 'Review', ownerAction: 'Check', successCheck: 'Verify', approvalRequired: true }))
  }};
}


test('PR60 PG integration', {skip: !process.env.WORKER_INTEGRATION_DATABASE_URL || new URL(process.env.WORKER_INTEGRATION_DATABASE_URL).pathname !== '/autorevenue_ai_integration_db'},async()=>{
 const {Client}=require('pg');
 const db=new Client({connectionString:process.env.WORKER_INTEGRATION_DATABASE_URL,connectionTimeoutMillis:8000,statement_timeout:5000});
 await db.connect();
 try{
   assert.equal((await db.query('SELECT current_database() AS name')).rows[0].name,'autorevenue_ai_integration_db');
   await db.query('BEGIN');
   await db.query('SET LOCAL search_path TO pg_temp');
   await db.query("CREATE TEMP TABLE autorevenue_ai_jobs (id bigserial PRIMARY KEY, job_type text NOT NULL, payload jsonb NOT NULL DEFAULT '{}'::jsonb, dedupe_key text UNIQUE, status text NOT NULL CHECK (status IN ('queued','running','completed','failed')), priority integer NOT NULL DEFAULT 0, attempts integer NOT NULL DEFAULT 0, max_attempts integer NOT NULL DEFAULT 5, run_at timestamptz NOT NULL DEFAULT now(), locked_by text, locked_until timestamptz, last_error text, result jsonb, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz)");
   const q=createDurableJobQueue(db), other=createDurableJobQueue(db);
   const state={agentTasks:[task('a'),task('b',9)]};
   assert.equal(await enqueueEvidence(q,state.agentTasks),2);
   assert.equal(await enqueueEvidence(other,state.agentTasks),0);
   // PostgreSQL now() is frozen at BEGIN, earlier than JS enqueue timestamps.
   await db.query("UPDATE pg_temp.autorevenue_ai_jobs SET run_at=now()-interval '1 minute'");
   const job=await q.claim(), second=await other.claim();
   assert.notEqual(job.id,second.id);
   assert.equal(await q.claim(),null);
   const target = targetTask(state.agentTasks, job.payload);
   assert.ok(target);
   target.executionBrief = { verified: true };
   assert.equal(targetTask(state.agentTasks, job.payload), null);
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

 }finally{await db.query('ROLLBACK');await db.end()}
});
