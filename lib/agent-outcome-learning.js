'use strict';
const {createHash}=require('node:crypto');
const {validateAgentPlan}=require('./agent-plan');
const {strictPlanContract,PROMPT_VERSION}=require('./agent-improvement-candidate');

const VERSION='agent-outcome-learning-v1';
const OBSERVATION_VERSION='accepted-plan-observation-v1';
const BASELINE_VERSION='existing-planner-v1';
const WORKFLOW_VERSION='owner-outcome-review-v1';
const TYPES=new Set(['measurement','revenue_experiment']);
const SOURCES=new Set(['manual','scheduled']);
const DAY=86400000;
const eligible=task=>Boolean(task && TYPES.has(task.type) && task.requiresApproval===false && typeof task.id==='string' && task.id);
const validTime=x=>typeof x==='string'?Date.parse(x):NaN;
const digest=plan=>createHash('sha256').update(JSON.stringify(validateAgentPlan(plan))).digest('hex');
const strictMatch=plan=>{try{strictPlanContract(plan);return true;}catch{return false;}};

// Called only after the existing validator accepts a completion and before the
// existing plan save. Observes the original parsed wire contract, not the
// normalized plan; no original response, content, task ID or user details are copied.
function observeAcceptedPlan(task,original,normalized,{source,createdAt,fenceRemoved=false}={}){
 if(!eligible(task)||!SOURCES.has(source)||!Number.isFinite(validTime(createdAt)))return null;
 try{
   const fingerprint=digest(normalized);
   if(digest(original)!==fingerprint)return null;
   return {version:OBSERVATION_VERSION,baselineVersion:BASELINE_VERSION,source,createdAt,
     planFingerprint:fingerprint,strictContractAccepted:strictMatch(original),fenceRemoved:fenceRemoved===true};
 }catch{return null;}
}
function compatibleObservation(task){
 const o=task.planObservation,p=task.plan;
 if(!o||!p||o.version!==OBSERVATION_VERSION||o.baselineVersion!==BASELINE_VERSION||
   !SOURCES.has(o.source)||o.createdAt!==p.createdAt||typeof o.strictContractAccepted!=='boolean'||
   typeof o.fenceRemoved!=='boolean'||!Number.isFinite(validTime(o.createdAt)))return null;
 try{return digest(p)===o.planFingerprint?o:null;}catch{return null;}
}
function disposition(task,start,now){
 const r=task.result,recorded=validTime(r?.recordedAt);
 // Owner confirmed completion is a disposition, not proof of goal attainment,
 // revenue, correctness, or causal impact. Old results cannot label new plans.
 if(task.status==='Completed'&&r?.ownerConfirmed===true&&recorded>=start&&recorded<=now&&
   typeof r.outcome==='string'&&r.outcome.trim())return {kind:'ownerConfirmed',actualRecorded:typeof r.actual==='string'&&Boolean(r.actual.trim())};
 if(task.status==='Dismissed'){
   const found=(Array.isArray(task.executionLog)?task.executionLog:[]).some(event=>{
     const at=validTime(event?.at);
     return event?.event==='status_changed'&&event.status==='Dismissed'&&at>=start&&at<=now;
   });
   if(found)return {kind:'dismissed',actualRecorded:false};
 }
 return {kind:'unresolved',actualRecorded:false};
}
const emptyCohort=()=>({plans:0,ownerConfirmed:0,dismissed:0,unresolved:0,actualRecorded:0,matured:0,maturedUnresolved:0});
function add(cohort,label,matured){
 cohort.plans++;cohort[label.kind]++;
 if(label.actualRecorded)cohort.actualRecorded++;
 if(matured){cohort.matured++;if(label.kind==='unresolved')cohort.maturedUnresolved++;}
}
function outcomeLearningReport(tasks,{now=Date.now()}={}){
 if(!Number.isFinite(now))throw new TypeError('Invalid evaluation time');
 const compatible=emptyCohort(),mismatch=emptyCohort(),legacy=emptyCohort(),observed=emptyCohort();
 const coverage={eligibleTasks:0,withPlan:0,observedPlans:0,legacyOrUnmatched:0,excluded:0,invalidOrFuture:0,manual:0,scheduled:0,fencesRemoved:0};
 const seen=new Set();
 for(const task of (Array.isArray(tasks)?tasks:[]).slice(0,500)){
   if(!eligible(task)||seen.has(task.id)){coverage.excluded++;continue;}
   seen.add(task.id);coverage.eligibleTasks++;
   if(!task.plan||typeof task.plan!=='object')continue;
   coverage.withPlan++;
   const start=validTime(task.plan.createdAt);
   let normalized;
   try{normalized=validateAgentPlan(task.plan);}catch{coverage.invalidOrFuture++;continue;}
   if(!Number.isFinite(start)||start>now){coverage.invalidOrFuture++;continue;}
   const label=disposition(task,start,now),matured=now>=start+normalized.timeboxDays*DAY;
   const o=compatibleObservation(task);
   if(!o){coverage.legacyOrUnmatched++;add(legacy,label,matured);continue;}
   coverage.observedPlans++;coverage[o.source]++;
   if(o.fenceRemoved)coverage.fencesRemoved++;
   add(observed,label,matured);add(o.strictContractAccepted?compatible:mismatch,label,matured);
 }
 const closed=observed.ownerConfirmed+observed.dismissed;
 const thresholds={minObservedPlans:20,minStrictMismatches:3,minMaturedPlans:10,minMaturedUnresolved:5,minClosedPlans:10};
 // These are diagnostic gates, not claims that a candidate is better.
 // Fixed thresholds and separate cohort counts prevent promoting on a single case,
 // treating unresolved cases as failures, or mixing normalized legacy evidence in trial data.
 const promptReady=coverage.observedPlans>=thresholds.minObservedPlans&&mismatch.plans>=thresholds.minStrictMismatches;
 const workflowReady=observed.matured>=thresholds.minMaturedPlans&&observed.maturedUnresolved>=thresholds.minMaturedUnresolved;
 const suggestions=[];
 if(promptReady)suggestions.push({id:PROMPT_VERSION,kind:'prompt',status:'propose_prospective_test',reason:'Repeated strict wire-contract mismatches among accepted original responses. Test the explicit contract draft on independently labeled future outputs.'});
 if(workflowReady)suggestions.push({id:WORKFLOW_VERSION,kind:'workflow',status:'propose_prospective_test',reason:'Repeated unresolved plans past their planned timebox. Test an internal owner-outcome review queue; do not automatically complete, dismiss, escalate or contact anyone.'});
 const enough=coverage.observedPlans>=thresholds.minObservedPlans&&observed.matured>=thresholds.minMaturedPlans&&closed>=thresholds.minClosedPlans;
 return {version:VERSION,baselineVersion:BASELINE_VERSION,generatedAt:new Date(now).toISOString(),
   mode:'shadow_only',applied:false,requiresOwnerApproval:true,paidApiCalls:0,externalActions:0,
   status:suggestions.length?'candidate_for_prospective_test':enough?'retain_baseline':'insufficient_evidence',
   coverage,observed,strictCompatible:compatible,strictMismatch:mismatch,legacy,thresholds,
   suggestions,closedObservedPlans:closed,candidatePromptExecuted:false,modelAccuracyMeasured:false,causalImprovementMeasured:false,
   caveats:['Records only latest successfully saved eligible plans; rejected responses and superseded plans are not sampled. Strict conformance is not factual accuracy.',
     'Historical normalized plans are shown separately; original response conformance cannot be reconstructed.',
     'Owner-confirmed completion is not measured business success. Dismissal is an owner disposition, and unresolved plans are not counted as failures.',
     'Candidate prompts and workflows have not been executed; cohort differences are descriptive, not causal.'],
   nextAction:suggestions.length?'Review proposed prospective tests; keep active prompt and workflow unchanged until a separately authorized evaluation and release.':enough?'Keep current workflow; continue collecting real accepted-plan and outcome evidence.':'Collect new accepted-plan observations and owner-confirmed dispositions from normal operations; no extra model calls.'
 };
}
module.exports={observeAcceptedPlan,outcomeLearningReport};
