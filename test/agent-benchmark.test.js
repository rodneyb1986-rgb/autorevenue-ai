'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {agentBenchmarkReport}=require('../lib/agent-benchmark');
const {strictPlanContract,PROMPT_CANDIDATE}=require('../lib/agent-improvement-candidate');
const {fixtures}=require('../lib/agent-benchmark-fixtures');
const {validateAgentPlan}=require('../lib/agent-plan');
const now=Date.parse('2026-12-29T00:00:00Z');
const good=()=>fixtures().find(c=>c.id==='valid-minimal').input;
test('strict candidate passes every independently labeled synthetic case',()=>{
 for(const f of fixtures()) {
  if(f.expected)assert.doesNotThrow(()=>strictPlanContract(f.input),f.id);
  else assert.throws(()=>strictPlanContract(f.input),undefined,f.id);
 }
});
test('benchmark compares actual existing validator and candidate without changing either',()=>{
 const r=agentBenchmarkReport([],{now});
 assert.equal(r.status,'candidate_for_review');
 assert.equal(r.candidate.passed,r.candidate.total);
 assert.ok(r.baseline.passed<r.candidate.passed);
 assert.ok(r.baseline.criticalFalseAccepts>0);
 assert.equal(r.candidate.criticalFalseAccepts,0);
 assert.equal(r.candidate.falseRejects,0);
 assert.equal(r.applied,false);assert.equal(r.requiresOwnerApproval,true);assert.equal(r.modelAccuracyMeasured,false);
 assert.equal(r.promptExecuted,false);assert.equal(r.paidApiCalls,0);assert.equal(r.externalActions,0);
 // Existing validator is intentionally NOT changed by evaluating a candidate.
 assert.doesNotThrow(()=>validateAgentPlan({...good(),budgetCapUsd:null}));
});
test('saved task inspection is aggregate, restricted and non-mutating',()=>{
 const task={id:'PRIVATE_ID',type:'measurement',requiresApproval:false,plan:{...good(),createdAt:'2026-01-01',generatedBy:'scheduled_agent',objective:'PRIVATE_OBJECTIVE'}};
 const tasks=[task,{...task,id:'unapproved',requiresApproval:true},{...task,id:'client',type:'seo_fix'},{...task,id:'unknown',requiresApproval:undefined},{...task,id:'missing',plan:null}];
 const before=JSON.stringify(tasks),r=agentBenchmarkReport(tasks,{now});
 assert.deepEqual(r.observed,{eligibleTasks:2,withSavedPlan:1,baselineAccepted:1,candidateAccepted:1,excluded:3});
 assert.equal(JSON.stringify(tasks),before);
 assert.doesNotMatch(JSON.stringify(r),/PRIVATE_ID|PRIVATE_OBJECTIVE/);
});
test('stable benchmark identity, no model accuracy claims, and protected prompt constraints',()=>{
 const a=agentBenchmarkReport([],{now}),b=agentBenchmarkReport([],{now:now+1});
 assert.equal(a.fixtureFingerprint,b.fixtureFingerprint);
 assert.equal(a.modelAccuracyMeasured,false);
 assert.match(PROMPT_CANDIDATE,/budgetCapUsd must be the JSON number 0/);
 assert.match(PROMPT_CANDIDATE,/approvalRequired must be a JSON boolean/);
 assert.match(PROMPT_CANDIDATE,/must not be executed/);
});
