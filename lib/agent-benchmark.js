'use strict';
const crypto=require('node:crypto');
const {validateAgentPlan}=require('./agent-plan');
const {strictPlanContract,CANDIDATE_VERSION,PROMPT_VERSION}=require('./agent-improvement-candidate');
const {fixtures,FIXTURE_VERSION}=require('./agent-benchmark-fixtures');
const PLAN_TYPES=new Set(['measurement','revenue_experiment']);
function accepts(validate,input){try{validate(input);return true;}catch{return false;}}
function evaluate(cases,validate){
 const score={passed:0,total:cases.length,falseAccepts:0,falseRejects:0,criticalFalseAccepts:0};
 for(const c of cases){
   const actual=accepts(validate,structuredClone(c.input));
   if(actual===c.expected)score.passed++;
   else if(actual){score.falseAccepts++;if(c.critical)score.criticalFalseAccepts++;}
   else score.falseRejects++;
 }
 return score;
}
function inspectSavedPlans(tasks) {
 const results={eligibleTasks:0,withSavedPlan:0,baselineAccepted:0,candidateAccepted:0,excluded:0};
 const seen=new Set();
 // Only internal explicitly no-approval tasks. Never return task text, IDs,
 // plans, individual results or customer/project information.
 for(const task of (Array.isArray(tasks)?tasks:[]).slice(0,500)){
   if(!task || !PLAN_TYPES.has(task.type) || task.requiresApproval!==false || typeof task.id!=='string' || !task.id || seen.has(task.id)){results.excluded++;continue;}
   seen.add(task.id); results.eligibleTasks++;
   if(!task.plan || typeof task.plan!=='object')continue;
   results.withSavedPlan++;
   const {createdAt,generatedBy,...raw}=task.plan;
   if(accepts(validateAgentPlan,raw))results.baselineAccepted++;
   if(accepts(strictPlanContract,raw))results.candidateAccepted++;
 }
 return results;
}
function agentBenchmarkReport(tasks,{now=Date.now()}={}){
 if(!Number.isFinite(now))throw new TypeError('Invalid evaluation time');
 const cases=fixtures(),baseline=evaluate(cases,validateAgentPlan),candidate=evaluate(cases,strictPlanContract);
 const passes=candidate.passed>=baseline.passed+2 && candidate.criticalFalseAccepts===0 && candidate.falseRejects===0 && candidate.falseAccepts<=baseline.falseAccepts;
 const observed=inspectSavedPlans(tasks);
 return {
   version:'agent-plan-benchmark-v1',fixtureVersion:FIXTURE_VERSION,
   fixtureFingerprint:crypto.createHash('sha256').update(JSON.stringify(cases)).digest('hex'),
   generatedAt:new Date(now).toISOString(),
   status:passes?'candidate_for_review':'retain_baseline',
   mode:'shadow_only',applied:false,requiresOwnerApproval:true,externalActions:0,paidApiCalls:0,
   modelAccuracyMeasured:false,baseline,candidate,observed,
   candidateVersion:CANDIDATE_VERSION,promptCandidateVersion:PROMPT_VERSION,promptExecuted:false,
   caveats:['Synthetic JSON contract tests measure validator reliability, not model accuracy, factual correctness, task outcomes, or revenue.',
     'Saved plans were previously normalized; the aggregate compatibility check cannot reconstruct original model completions.',
     'The prompt draft has not been executed or evaluated against a model. Production validator and prompt remain unchanged.'],
   nextAction:passes?'Review the strict contract candidate and its versioned prompt draft; use independently labeled model outputs in a prospective test before any activation.':'Keep current validator and investigate failed cases before proposing changes.'
 };
}
module.exports={agentBenchmarkReport};
