'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const {observeAcceptedPlan}=require('../lib/agent-outcome-learning');
const {validateAgentPlan}=require('../lib/agent-plan');
const {fixtures}=require('../lib/agent-benchmark-fixtures');
const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
const renderFixture=process.env.RENDER_SERVICE_ID==='srv-dcf0n66tlv9c73c0hovg' && process.env.RENDER_SERVICE_NAME==='autorevenue-ai-integration-check';
const database=process.env.SELF_IMPROVEMENT_INTEGRATION_DATABASE_URL || (renderFixture?process.env.DATABASE_URL:undefined);
const isolated=database && (()=>{try{const u=new URL(database);return ['postgresql:','postgres:'].includes(u.protocol) && (renderFixture || (['localhost','127.0.0.1'].includes(u.hostname)&&u.pathname==='/autorevenue_ai_integration_db'));}catch{return false;}})();

function syntheticTasks(){
 const now=Date.now();
 return Array.from({length:100},(_,i)=>{
   const type=i%2?'measurement':'revenue_experiment',yes=i%2?i%10!==9:i%10===0;
   const createdAt=new Date(now-(110-i)*86400000).toISOString();
   const updatedAt=new Date(Date.parse(createdAt)+3600000).toISOString();
   return {id:'fixture-'+i,type,requiresApproval:false,createdAt,updatedAt,title:'internal-fixture-title',
     status:yes?'Completed':'Dismissed',result:yes?{ownerConfirmed:true,recordedAt:updatedAt,outcome:'synthetic fixture'}:undefined};
 });
}

test('owner-authenticated shadow evaluation, durable deduplication, history and kill switch',{
 skip:!isolated,timeout:30000
},async t=>{
 const {Client}=require('pg');
 const db=new Client({connectionString:database,ssl:renderFixture && process.env.PGSSLMODE!=='disable'?{rejectUnauthorized:false}:false,connectionTimeoutMillis:8000,statement_timeout:5000});
 await db.connect(); t.after(()=>db.end());
 assert.equal((await db.query('SELECT current_database() AS name')).rows[0].name,decodeURIComponent(new URL(database).pathname.slice(1)));
 // Cannot see or mutate ordinary application tables; every table is connection-local.
 await db.query('SET search_path TO pg_temp, pg_catalog');
 for(const name of ['system_logs','sessions','rate_limits','jobs']){
   const expression=new RegExp('CREATE TABLE IF NOT EXISTS autorevenue_ai_'+name+' \\(.*?\\)(?=["\'])');
   const ddl=source.match(expression)?.[0];
   assert.ok(ddl,'missing DDL for '+name);
   await db.query(ddl.replace('CREATE TABLE IF NOT EXISTS','CREATE TEMP TABLE'));
 }
 const tasks=syntheticTasks();
 const wire=fixtures().find(x=>x.id==='valid-minimal').input;
 const task=tasks[1],createdAt=task.createdAt;
 task.plan={...validateAgentPlan(wire),createdAt};
 task.planObservation=observeAcceptedPlan(task,wire,task.plan,{source:'scheduled',createdAt});
 // The module's non-main test export does not start schedulers.
 Object.assign(process.env,{ADMIN_PASSWORD:'isolated-shadow-test-password',SELF_IMPROVEMENT_SHADOW_ENABLED:'false',
   OPENAI_API_KEY:'',OPENAI_MODEL:'',GOOGLE_SERVICE_ACCOUNT_JSON:'',RESEND_API_KEY:'',STRIPE_SECRET_KEY:''});
 const {app,useTestDatabase,enqueueDurableScheduledJobs,processDurableJobQueue}=require('../server');
 useTestDatabase(db,tasks);
 const server=app.listen(0,'127.0.0.1');
 await new Promise(resolve=>server.once('listening',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const origin='http://127.0.0.1:'+server.address().port;
 const endpoint='/api/admin/self-improvement';
 const request=(p,token,body)=>fetch(origin+p,{method:body?'POST':'GET',
   headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});
 let res=await request(endpoint);assert.equal(res.status,401);
 res=await request(endpoint,'not-an-admin-session');assert.equal(res.status,401);
 res=await request('/api/login',null,{password:process.env.ADMIN_PASSWORD});assert.equal(res.status,200);
 const {token}=await res.json();
 res=await request(endpoint,token);assert.equal(res.status,200);assert.equal(res.headers.get('cache-control'),'no-store');
 const off=await res.json();assert.equal(off.schedulerEnabled,false);assert.equal(off.report.status,'candidate_for_prospective_test');
 assert.equal(off.report.applied,false);assert.equal(off.report.paidApiCalls,0);
 assert.equal(off.benchmark.baseline.passed,17);assert.equal(off.benchmark.candidate.passed,30);
 assert.equal(off.benchmark.status,'candidate_for_review');assert.equal(off.benchmark.applied,false);
 assert.equal(off.benchmark.modelAccuracyMeasured,false);assert.equal(off.benchmark.promptExecuted,false);assert.equal(off.benchmark.paidApiCalls,0);
 assert.equal(off.outcomeLearning.coverage.observedPlans,1);assert.equal(off.outcomeLearning.strictCompatible.plans,1);
 assert.equal(off.outcomeLearning.closedObservedPlans,1);assert.equal(off.outcomeLearning.applied,false);
 assert.equal(off.outcomeLearning.modelAccuracyMeasured,false);assert.equal(off.outcomeLearning.candidatePromptExecuted,false);assert.equal(off.outcomeLearning.paidApiCalls,0);
 assert.doesNotMatch(JSON.stringify(off.outcomeLearning),/planFingerprint|fixture-1|internal-fixture-title|synthetic fixture/);
 assert.doesNotMatch(JSON.stringify(off),/internal-fixture-title|synthetic fixture|fixture-0/);
 await enqueueDurableScheduledJobs();
 let num=await db.query("SELECT count(*)::int AS count FROM pg_temp.autorevenue_ai_jobs WHERE job_type='workspace.self_improvement'");
 assert.equal(num.rows[0].count,0);
 process.env.SELF_IMPROVEMENT_SHADOW_ENABLED='true';
 await enqueueDurableScheduledJobs();await enqueueDurableScheduledJobs();
 num=await db.query("SELECT count(*)::int AS count FROM pg_temp.autorevenue_ai_jobs WHERE job_type='workspace.self_improvement'");
 assert.equal(num.rows[0].count,1);
 // Only evaluate the synthetic self-improvement job, never unrelated scheduled jobs.
 await db.query("DELETE FROM pg_temp.autorevenue_ai_jobs WHERE job_type <> 'workspace.self_improvement'");
 assert.equal((await processDurableJobQueue()).processed,1);
 const job=(await db.query("SELECT * FROM pg_temp.autorevenue_ai_jobs WHERE job_type='workspace.self_improvement'")).rows[0];
 assert.equal(job.status,'completed');assert.equal(job.result.report.evidenceFingerprint,off.report.evidenceFingerprint);
 assert.equal(job.result.report.applied,false);assert.equal(job.result.report.externalActions,0);
 assert.equal(job.result.benchmark.fixtureFingerprint,off.benchmark.fixtureFingerprint);assert.equal(job.result.benchmark.applied,false);
 const report=await (await request(endpoint,token)).json();
 assert.equal(report.schedulerEnabled,true);assert.equal(report.history.length,1);
 assert.equal(report.history[0].evidenceFingerprint,job.result.report.evidenceFingerprint);
 assert.equal(report.history[0].benchmarkStatus,'candidate_for_review');
 assert.equal(job.result.outcomeLearning.coverage.observedPlans,1);assert.equal(job.result.outcomeLearning.closedObservedPlans,1);
 assert.equal(report.history[0].outcomeLearningStatus,'insufficient_evidence');
 // Disabling after enqueue is still effective when the worker claims a queued job.
 process.env.SELF_IMPROVEMENT_SHADOW_ENABLED='false';
 await db.query("INSERT INTO pg_temp.autorevenue_ai_jobs (job_type,dedupe_key,status,run_at) VALUES ('workspace.self_improvement','fixture-tomorrow','queued',now())");
 await processDurableJobQueue();
 const skipped=(await db.query("SELECT result FROM pg_temp.autorevenue_ai_jobs WHERE dedupe_key='fixture-tomorrow'")).rows[0].result;
 assert.deepEqual(skipped,{ok:true,skipped:true,reason:'shadow_disabled'});
 const actual=await (await request('/api/agent/tasks',token)).json();
 assert.deepEqual(actual.tasks.map(x=>({id:x.id,status:x.status})).sort((a,b)=>a.id.localeCompare(b.id)),
   tasks.map(x=>({id:x.id,status:x.status})).sort((a,b)=>a.id.localeCompare(b.id)));
 assert.equal((await (await request(endpoint,token)).json()).history.length,1);
 await request('/api/logout',token,{});
 assert.equal((await request(endpoint,token)).status,401);
});

test('dashboard evaluation shows candidate and handles errors using text only',async()=>{
 const js=fs.readFileSync(path.join(__dirname,'../public/app.js'),'utf8');
 const start=js.indexOf('async function refreshSelfImprovement(){'),end=js.indexOf('async function refreshAgentStatus(){');
 assert.ok(start>=0&&end>start);
 const elements=new Map();
 const $=id=>{if(!elements.has(id))elements.set(id,{addEventListener(){}});return elements.get(id);};
 let fail=false;
 const run=vm.runInNewContext(js.slice(start,end)+'\nrefreshSelfImprovement',{$,api:async endpoint=>{
   assert.equal(endpoint,'/api/admin/self-improvement');
   if(fail)throw Error('fixture failure');
   return {report:{status:'candidate_for_prospective_test',observedClosedTasks:100,baselineBrier:.25,candidateBrier:.12,nextAction:'review'},schedulerEnabled:true,benchmark:{mode:'shadow_only',status:'candidate_for_review',baseline:{passed:17,total:30},candidate:{passed:30,total:30},observed:{candidateAccepted:2,withSavedPlan:3}},outcomeLearning:{mode:'shadow_only',status:'insufficient_evidence',coverage:{observedPlans:4,legacyOrUnmatched:6},strictCompatible:{plans:3},closedObservedPlans:1,observed:{maturedUnresolved:2},suggestions:[],nextAction:'Collect evidence.'},history:[{benchmarkStatus:'candidate_for_review',outcomeLearningStatus:'insufficient_evidence'}]};
 }});
 await run();
 assert.match($('#improvement-status').textContent,/Candidate eligible/);
 assert.equal($('#improvement-evidence').textContent,'100');
 assert.equal($('#improvement-baseline').textContent,'0.2500');
 assert.equal($('#improvement-candidate').textContent,'0.1200');
 assert.equal($('#improvement-schedule').textContent,'Enabled');
 assert.equal($('#benchmark-baseline').textContent,'17/30');
 assert.equal($('#benchmark-candidate').textContent,'30/30');
 assert.equal($('#benchmark-observed').textContent,'2/3');
 assert.match($('#benchmark-status').textContent,/1 saved daily benchmarks.*model accuracy not measured/);
 assert.equal($('#learning-observed').textContent,'4');assert.equal($('#learning-compatible').textContent,'3/4');
 assert.equal($('#learning-closed').textContent,'1');assert.equal($('#learning-matured').textContent,'2');
 assert.match($('#learning-status').textContent,/6 historical or unmatched plans; 1 saved daily outcome evaluations/);
 assert.match($('#learning-candidates').textContent,/No candidate executed/);
 assert.equal($('#improvement-refresh').disabled,false);
 fail=true;await run();assert.match($('#improvement-status').textContent,/unavailable/);
 assert.equal($('#improvement-candidate').textContent,'—');
 assert.equal($('#benchmark-candidate').textContent,'—');
 assert.equal($('#learning-observed').textContent,'—');assert.equal($('#learning-candidates').textContent,'—');
 assert.equal($('#improvement-refresh').disabled,false);
});
