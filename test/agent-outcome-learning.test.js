'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {observeAcceptedPlan,outcomeLearningReport}=require('../lib/agent-outcome-learning');
const {validateAgentPlan}=require('../lib/agent-plan');
const {fixtures}=require('../lib/agent-benchmark-fixtures');
const now=Date.parse('2026-12-30T00:00:00Z'),day=86400000;
const iso=ms=>new Date(ms).toISOString();
const rawPlan=()=>structuredClone(fixtures().find(x=>x.id==='valid-minimal').input);
function fixture(id,{mismatch=false,age=20,status='New',source='manual',legacy=false,actual='verified count',confirmed=true}={}){
 const createdAt=iso(now-age*day);
 const task={id,type:'measurement',requiresApproval:false,status,title:'PRIVATE-TASK-TITLE',detail:'PRIVATE-TASK-DETAIL',executionLog:[]};
 const raw=rawPlan();
 raw.objective='PRIVATE-PLAN-OBJECTIVE';
 if(mismatch)raw.budgetCapUsd='0';
 const normalized=validateAgentPlan(raw);
 task.plan={...normalized,createdAt};
 if(!legacy)task.planObservation=observeAcceptedPlan(task,raw,normalized,{source,createdAt,fenceRemoved:mismatch});
 if(status==='Completed')task.result={ownerConfirmed:confirmed,recordedAt:iso(now-day),outcome:'PRIVATE-RESULT',actual};
 if(status==='Dismissed')task.executionLog=[{event:'status_changed',status:'Dismissed',at:iso(now-day),note:'PRIVATE-NOTE'}];
 return task;
}

test('observes original accepted contract, not normalized result, and stores metadata only',()=>{
 const normal=fixture('normal'),mismatch=fixture('mismatch',{mismatch:true,source:'scheduled'});
 assert.equal(normal.planObservation.strictContractAccepted,true);
 assert.equal(mismatch.planObservation.strictContractAccepted,false);
 assert.equal(mismatch.plan.budgetCapUsd,0);
 assert.equal(mismatch.planObservation.source,'scheduled');
 assert.equal(mismatch.planObservation.fenceRemoved,true);
 assert.doesNotMatch(JSON.stringify(mismatch.planObservation),/PRIVATE|budgetCapUsd|mismatch/);
 assert.equal(observeAcceptedPlan({...normal,requiresApproval:true},rawPlan(),normal.plan,{source:'manual',createdAt:normal.plan.createdAt}),null);
 assert.equal(observeAcceptedPlan({...normal,type:'seo_fix'},rawPlan(),normal.plan,{source:'manual',createdAt:normal.plan.createdAt}),null);
 assert.equal(observeAcceptedPlan(normal,rawPlan(),normal.plan,{source:'manual',createdAt:normal.plan.createdAt}),null,'different response cannot be linked to saved plan');
});

test('separates actual prospective observations, owner dispositions, unresolved outcomes and historical plans',()=>{
 const tasks=[fixture('complete',{status:'Completed'}),fixture('dismiss',{status:'Dismissed',mismatch:true}),
   fixture('pending',{age:1}),fixture('overdue',{mismatch:true}),fixture('old',{legacy:true,status:'Completed'}),
   {...fixture('outside'),requiresApproval:true}];
 const before=JSON.stringify(tasks),r=outcomeLearningReport(tasks,{now});
 assert.equal(r.status,'insufficient_evidence');
 assert.deepEqual(r.coverage,{eligibleTasks:5,withPlan:5,observedPlans:4,legacyOrUnmatched:1,excluded:1,invalidOrFuture:0,manual:4,scheduled:0,fencesRemoved:2});
 assert.equal(r.observed.ownerConfirmed,1);assert.equal(r.observed.dismissed,1);
 assert.equal(r.observed.actualRecorded,1);assert.equal(r.observed.unresolved,2);assert.equal(r.observed.maturedUnresolved,1);
 assert.equal(r.closedObservedPlans,2);assert.equal(r.legacy.ownerConfirmed,1);
 assert.equal(r.strictCompatible.plans,2);assert.equal(r.strictMismatch.plans,2);
 assert.equal(r.applied,false);assert.equal(r.requiresOwnerApproval,true);assert.equal(r.paidApiCalls,0);assert.equal(r.externalActions,0);
 assert.equal(r.modelAccuracyMeasured,false);assert.equal(r.causalImprovementMeasured,false);assert.equal(r.candidatePromptExecuted,false);
 assert.equal(JSON.stringify(tasks),before);assert.doesNotMatch(JSON.stringify(r),/PRIVATE|planFingerprint/);
});

test('rejects stale observations and excludes old, future, unconfirmed, or unlogged dispositions',()=>{
 const stale=fixture('stale',{status:'Completed'});stale.plan.target='new target';
 const oldResult=fixture('oldResult',{status:'Completed'});oldResult.result.recordedAt=iso(now-21*day);
 const futureResult=fixture('futureResult',{status:'Completed'});futureResult.result.recordedAt=iso(now+day);
 const unconfirmed=fixture('unconfirmed',{status:'Completed',confirmed:false});
 const noLog=fixture('no-log',{status:'Dismissed'});noLog.executionLog=[];
 const future=fixture('future',{age:-1});
 const unbound=fixture('unbound');unbound.planObservation.createdAt=iso(now-2*day);
 const r=outcomeLearningReport([stale,oldResult,futureResult,unconfirmed,noLog,future,unbound,oldResult],{now});
 assert.equal(r.coverage.observedPlans,4);
 assert.equal(r.coverage.legacyOrUnmatched,2);
 assert.equal(r.coverage.invalidOrFuture,1);assert.equal(r.coverage.excluded,1);
 assert.equal(r.closedObservedPlans,0);assert.equal(r.observed.unresolved,4);
 assert.equal(r.legacy.ownerConfirmed,1);
});

test('fixed evidence gates propose prospective tests but never activate candidates',()=>{
 const tasks=Array.from({length:20},(_,i)=>fixture('task-'+i,{mismatch:i<3,source:i%2?'scheduled':'manual',status:i<10?'Completed':'New'}));
 const early=outcomeLearningReport(tasks.slice(0,9),{now});
 assert.equal(early.status,'insufficient_evidence');assert.equal(early.suggestions.length,0);
 const r=outcomeLearningReport(tasks,{now});
 assert.equal(r.status,'candidate_for_prospective_test');assert.deepEqual(r.suggestions.map(x=>x.kind),['prompt','workflow']);
 assert.equal(r.coverage.scheduled,10);assert.equal(r.closedObservedPlans,10);assert.equal(r.observed.maturedUnresolved,10);
 assert.equal(r.applied,false);assert.equal(r.candidatePromptExecuted,false);
 const allCompleted=Array.from({length:20},(_,i)=>fixture('complete-'+i,{status:'Completed'}));
 assert.equal(outcomeLearningReport(allCompleted,{now}).status,'retain_baseline');
 assert.equal(outcomeLearningReport(allCompleted,{now}).suggestions.length,0);
});

test('legacy plans alone cannot trigger candidates and report input is bounded',()=>{
 const tasks=Array.from({length:510},(_,i)=>fixture('legacy-'+i,{legacy:true}));
 const r=outcomeLearningReport(tasks,{now});
 assert.equal(r.coverage.withPlan,500);assert.equal(r.coverage.observedPlans,0);assert.equal(r.legacy.maturedUnresolved,500);
 assert.equal(r.status,'insufficient_evidence');assert.deepEqual(r.suggestions,[]);
});
