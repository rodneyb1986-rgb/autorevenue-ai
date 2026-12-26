'use strict';
const test=require('node:test'); const assert=require('node:assert/strict');
const {createWorker}=require('../lib/worker-runtime');
function q(job){const calls=[];return {calls,async claim(){return job;},async heartbeat(job){calls.push(['heartbeat',job.id]);return {id:job.id};},async complete(job,r){calls.push(['complete',job.id,r]);return true;},async fail(j,e){calls.push(['fail',j.id,e.message]);return true;}};}
test('runs only registered job handler and persists its result',async()=>{const queue=q({id:'1',job_type:'project.task.prepare',payload:{taskId:'t'}});const w=createWorker({queue,handlers:{'project.task.prepare':async p=>({taskId:p.taskId})}});assert.equal(await w.runOnce(),true);assert.deepEqual(queue.calls.at(-1),['complete','1',{taskId:'t'}]);});
test('fails closed for unregistered job types',async()=>{const queue=q({id:'2',job_type:'shell.execute',payload:{}});const w=createWorker({queue,handlers:{'project.task.prepare':async()=>({})}});await w.runOnce();assert.deepEqual(queue.calls.at(-1),['fail','2','Unsupported job type: shell.execute']);});
test('records handler errors for bounded queue retry',async()=>{const queue=q({id:'3',job_type:'project.task.prepare',payload:{}});const w=createWorker({queue,handlers:{'project.task.prepare':async()=>{throw Error('model unavailable');}},onError(){}});await w.runOnce();assert.deepEqual(queue.calls.at(-1),['fail','3','model unavailable']);});
test('requires explicit queue and handler registry',()=>{assert.throws(()=>createWorker({}),/durable queue/);assert.throws(()=>createWorker({queue:q(null),handlers:{}}),/handler/);});

test('calls failure lifecycle hook after queue retry is recorded',async()=>{const queue=q({id:'4',job_type:'project.task.prepare',payload:{taskId:'t'}});let failure=null;const w=createWorker({queue,handlers:{'project.task.prepare':async()=>{throw Error('temporary');}},onError(){},onFailure:async(job,error)=>{failure={id:job.id,message:error.message};}});await w.runOnce();assert.deepEqual(failure,{id:'4',message:'temporary'});});

test('does not claim a second job while a claim is pending', async () => {
  const queue = q(null);
  let finishClaim;
  queue.claim = () => new Promise(resolve => { finishClaim = resolve; });
  const worker = createWorker({ queue, handlers: { 'project.task.prepare': async () => ({}) } });
  const firstRun = worker.runOnce();
  assert.equal(await worker.runOnce(), false);
  finishClaim(null);
  assert.equal(await firstRun, false);
});

test('skips the failure hook when the attempt no longer owns the lease', async () => {
  const queue = q({ id: '5', job_type: 'project.task.prepare' });
  queue.fail = async () => false;
  let failures = 0;
  const worker = createWorker({
    queue,
    handlers: { 'project.task.prepare': async () => { throw new Error('temporary'); } },
    onFailure: async () => { failures++; }
  });
  assert.equal(await worker.runOnce(), true);
  assert.equal(failures, 0);
});
