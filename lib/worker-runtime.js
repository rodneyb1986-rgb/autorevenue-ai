'use strict';
function createWorker({queue,handlers,workerId='autorevenue-worker',heartbeatMs=30000,pollMs=3000,onError=()=>{},onFailure=async()=>{}}) {
  if (!queue || typeof queue.claim!=='function') throw new TypeError('A durable queue is required.');
  if (!handlers || typeof handlers!=='object' || Array.isArray(handlers)) throw new TypeError('An explicit handler registry is required.');
  const registry=new Map(Object.entries(handlers).filter(([k,v])=>/^[a-z][a-z0-9_.-]{1,79}$/.test(k)&&typeof v==='function'));
  if (!registry.size) throw new TypeError('At least one valid job handler is required.');
  let stopping=false,active=null,claiming=false;
  async function runOnce() {
    if (stopping || active || claiming) return false;
    claiming = true;
    let job;
    try {
      job = await queue.claim(workerId);
    } finally {
      claiming = false;
    }
    if (!job) return false;
    const handler=registry.get(job.job_type); active=job; let beat;
    try {
      if(!handler)throw new Error('Unsupported job type: '+String(job.job_type));
      beat=setInterval(()=>queue.heartbeat(job.id,workerId,job.attempts).then(x=>{if(!x)onError(new Error('Worker lease lost: '+job.id));}).catch(onError),Math.max(1000,heartbeatMs));
      if(beat.unref)beat.unref();
      const result=await handler(job.payload||{},{job,workerId});
      if(stopping)throw new Error('Worker stopping before job completion.');
      const completed = await queue.complete(job, result === undefined ? { ok: true } : result, workerId);
      if (!completed) onError(new Error('Worker lease lost before completion: '+job.id));
      return true;
    } catch (error) {
      if (await queue.fail(job, error, workerId)) {
        try {
          await onFailure(job, error);
        } catch (failureError) {
          onError(failureError);
        }
      }
      onError(error);
      return true;
    }
    finally { if(beat)clearInterval(beat); active=null; }
  }
  async function start({signal}={}) {
    while(!stopping&&!(signal&&signal.aborted)) {
      try { if(!await runOnce()) await new Promise(r=>setTimeout(r,Math.max(250,pollMs))); }
      catch(e){onError(e);await new Promise(r=>setTimeout(r,Math.max(250,pollMs)));}
    }
  }
  return {runOnce,start,stop(){stopping=true;},get activeJob(){return active;}};
}
module.exports={createWorker};
