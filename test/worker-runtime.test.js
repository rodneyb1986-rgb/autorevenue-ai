'use strict';
const test=require('node:test'); const assert=require('node:assert/strict');
const {createWorker}=require('../lib/worker-runtime');
function q(job){const calls=[];return {calls,async claim(){return job;},async heartbeat(id,w){calls.push(['heartbeat',id,w]);return {id};},async complete(id,r){calls.push(['complete',id,r]);},async fail(j,e){calls.push(['fail',j.id,e.message]);}};}
test('runs only registered job handler and persists its result',async()=>{const queue=q({id:'1',job_type:'project.task.prepare',payload:{taskId:'t'}});const w=createWorker({queue,handlers:{'project.task.prepare':async p=>({taskId:p.taskId})}});assert.equal(await w.runOnce(),true);assert.deepEqual(queue.calls.at(-1),['complete','1',{taskId:'t'}]);});
test('fails closed for unregistered job types',async()=>{const queue=q({id:'2',job_type:'shell.execute',payload:{}});const w=createWorker({queue,handlers:{'project.task.prepare':async()=>({})}});await w.runOnce();assert.deepEqual(queue.calls.at(-1),['fail','2','Unsupported job type: shell.execute']);});
test('records handler errors for bounded queue retry',async()=>{const queue=q({id:'3',job_type:'project.task.prepare',payload:{}});const w=createWorker({queue,handlers:{'project.task.prepare':async()=>{throw Error('model unavailable');}},onError(){}});await w.runOnce();assert.deepEqual(queue.calls.at(-1),['fail','3','model unavailable']);});
test('requires explicit queue and handler registry',()=>{assert.throws(()=>createWorker({}),/durable queue/);assert.throws(()=>createWorker({queue:q(null),handlers:{}}),/handler/);});
