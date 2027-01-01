'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { workerState, jobOutcome, readActivity } = require('../lib/agent-activity');
const now = Date.parse('2027-01-01T23:54:30Z');
const pulse = {enabled:true, success:now-10000, error:false, started:null};

test('the app being up is insufficient evidence for a working queue', () => {
  const state = (change, queue={}) => workerState({...pulse,...change},now,queue);
  assert.equal(state({enabled:false}),'disabled');
  assert.equal(state({success:null}),'unknown');
  assert.equal(state({success:null,started:now-1000}),'starting');
  assert.equal(state({error:true}),'error');
  assert.equal(state({success:now-181000}),'delayed');
  assert.equal(state({}, {expired:1}),'delayed');
  assert.equal(state({}),'online');
  assert.equal(state({started:now-240000,success:now-250000},{running:1}),'working');
  assert.equal(state({started:now-910000,success:now-950000},{running:1}),'delayed');
});

test('skips, checks with no audits, retries and expired authorization have distinct labels', () => {
  const completed = extra=>jobOutcome({status:'completed', ...extra});
  assert.equal(completed({not_due:true,skipped:true}),'not_due');
  assert.equal(completed({skipped:true}),'skipped');
  assert.equal(completed({job_type:'seo.monitoring',processed:0}),'checked');
  assert.equal(completed({job_type:'seo.monitoring',processed:2}),'completed');
  assert.equal(completed({job_type:'workspace.evidence',verified:false}),'skipped');
  assert.equal(jobOutcome({status:'queued',reconnect:true}),'queued');
  assert.equal(jobOutcome({status:'failed',reconnect:true}),'reconnect');
  assert.equal(jobOutcome({status:'failed'}),'failed');
});

async function snapshot(){
  const pool={query:async sql=>{
    assert.doesNotMatch(sql,/\b(?:UPDATE|DELETE|INSERT|ALTER|DROP)\b/i);
    return {rows:[
      {latest:true,queued:0,running:0,expired:0,job_type:'workspace.review',status:'completed',skipped:true,not_due:true,updated_at:now},
      {latest:true,job_type:'hayspear.search',status:'failed',reconnect:true,updated_at:now,last_error:'never-copy'},
      {reviewed:true,job_type:'workspace.review',tasks:5,planned:true,completed_at:now-86400000,result:'never-copy'},
      {latest:true,reviewed:true,job_type:'seo.review',status:'completed',pages:12,created:6,search_source:'saved',completed_at:now-86400000},
      {latest:true,job_type:'never-copy',status:'completed'}
    ]};
  }};
  return readActivity(pool,pulse,true,now);
}

test('the response keeps last review evidence separate, omits sensitive data and handles UTC rollover', async()=>{
  const data=await snapshot();
  assert.equal(data.jobs.length,3);
  assert.equal(data.jobs[0].outcome,'not_due');
  assert.equal(data.reviews[0].tasks,5);
  assert.equal(data.reviews[0].at,now-86400000);
  assert.equal(data.reviews[1].search,'saved');
  assert.doesNotMatch(JSON.stringify(data),/never-copy/);
  assert.equal(data.nextDailyCheck,Date.parse('2027-01-02T00:00:00Z'));
  assert.equal(data.nextMonitoringCheck,data.nextDailyCheck);
});

function dashboard(api){
  const source=fs.readFileSync(require.resolve('../public/app.js'),'utf8');
  const html=fs.readFileSync(require.resolve('../public/index.html'),'utf8');
  const element=()=>({classList:{contains:()=>false,toggle(){}},dataset:{},children:[],
    addEventListener(){},replaceChildren(){this.children=[];},append(el){this.children.push(el);}});
  const elements=new Map();
  const $=id=>{
    assert.ok(html.includes('id="'+id.slice(1)+'"'), id+' missing');
    if(!elements.has(id))elements.set(id,element());
    return elements.get(id);
  };
  let poll;
  const document={hidden:false,addEventListener(){},createElement:element};
  const context={document,api,$,token:'signed-in',AbortController,setTimeout,clearTimeout,
    setInterval(fn,ms){assert.equal(ms,60000);poll=fn;}};
  vm.runInNewContext(source.slice(source.indexOf('let liveRequest;'),source.indexOf('async function start(){if(!token)')),context);
  return {context,$,poll};
}

test('dashboard reports real work and warnings, clears stale green status and stops when hidden or signed out',async()=>{
  let calls=0;
  const {context,$,poll}=dashboard(async (path,opts)=>{
    calls++;
    assert.equal(path,'/api/admin/agent-activity');
    assert.equal(opts.cache,'no-store');
    if(calls>1)throw Error('unavailable');
    return snapshot();
  });
  await Promise.all([poll(),poll()]);
  assert.equal(calls,1);
  assert.match($('#live-title').textContent,/Waiting for work/);
  assert.match($('#live-workspace').textContent,/5 action items · Plan prepared/);
  assert.match($('#live-seo').textContent,/12 pages · 6 new tasks\nSaved Search Console/);
  assert.match($('#live-alerts').textContent,/Reconnect/);
  assert.match($('#live-alerts').textContent,/skipped the workspace review/);
  assert.equal($('#live-jobs').children.length,3);
  await poll();
  assert.equal($('#live-title').textContent,'Activity unavailable');
  assert.equal($('#live-jobs').children.length,0);
  assert.equal($('#live-next').textContent,'');
  assert.equal($('#live-refresh').disabled,false);
  context.document.hidden=true;await poll();
  context.document.hidden=false;context.token='';await poll();
  assert.equal(calls,2);
});
