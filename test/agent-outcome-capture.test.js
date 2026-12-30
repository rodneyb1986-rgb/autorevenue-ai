'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {observeAcceptedPlan}=require('../lib/agent-outcome-learning');
const {validateAgentPlan}=require('../lib/agent-plan');
const {fixtures}=require('../lib/agent-benchmark-fixtures');
const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
const extract=(start,end)=>{
 const i=source.indexOf(start),j=source.indexOf(end,i);
 assert.ok(i>=0&&j>i);
 return source.slice(i,j);
};
const manual=extract("app.post('/api/agent/tasks/:id/plan'", "app.post('/api/agent/tasks/:id/result'");
const scheduled=extract('async function prepareHighestPriorityTaskPlan(tasks)', 'async function executeSafeInternalTaskPlan(target)');

async function run({mode='manual',enabled=true,approval=false,bad=false,fenced=false}={}){
 const task={id:'fixture',type:'measurement',title:'Fixture',detail:'Fixture only',requiresApproval:approval,status:'New',priorityScore:60,executionLog:[]};
 const original=structuredClone(fixtures().find(x=>x.id==='valid-minimal').input);
 original.budgetCapUsd=bad?10:'0';
 let raw=JSON.stringify(original);if(fenced)raw='\x60\x60\x60json\n'+raw+'\n\x60\x60\x60';
 let calls=0,saves=0,usage=0,budgetQueries=0,handler;
 const context={state:{agentTasks:[task]},structuredClone,Date,JSON,console:{error(){}},validateAgentPlan,observeAcceptedPlan,
   selfImprovementShadowEnabled:()=>enabled,process:{env:{OPENAI_API_KEY:'test-only',OPENAI_MODEL:'fake',AI_MAX_REQUESTS_PER_DAY:'100'}},
   require:name=>{assert.equal(name,'openai');return function FakeModel(){};},
   createBudgetedOpenAI:()=>({chat:{completions:{create:async()=>{calls++;return {choices:[{message:{content:raw}}]};}}}}),
   saveState:async next=>{saves++;context.state=next;},
   recordAIUsage:async()=>{usage++;},requireAuth:()=>{},limited:()=>()=>{},aiDailyBudget:()=>{},
   app:{post(...args){handler=args.at(-1);}},
   parseDailyLimit:()=>100,DAY_MS:86400000,pool:{query:async()=>{budgetQueries++;return {rows:[{hit_count:1}]};}}
 };
 vm.createContext(context);
 let response;
 if(mode==='manual'){
   vm.runInContext(manual,context);
   const res={code:200,status(n){this.code=n;return this;},json(body){response={code:this.code,body};return this;}};
   await handler({params:{id:task.id}},res);
 }else{
   const prepare=vm.runInContext(scheduled+'\nprepareHighestPriorityTaskPlan',context);
   if(bad)await assert.rejects(prepare(context.state.agentTasks));
   else response=await prepare(context.state.agentTasks);
 }
 return {task:context.state.agentTasks[0],response,calls,saves,usage,budgetQueries};
}

for(const mode of ['manual','scheduled']){
 test(mode+' planner records metadata without changing the original call, budget, or normalized plan',async()=>{
   const r=await run({mode,fenced:true});
   assert.equal(r.calls,1);assert.equal(r.saves,1);assert.equal(r.usage,1);
   assert.equal(r.budgetQueries,mode==='scheduled'?1:0);
   assert.equal(r.task.plan.budgetCapUsd,0);
   assert.equal(r.task.planObservation.strictContractAccepted,false);
   assert.equal(r.task.planObservation.fenceRemoved,true);
   assert.equal(r.task.planObservation.source,mode);
   const off=await run({mode,enabled:false});
   assert.equal(off.calls,1);assert.equal(off.saves,1);assert.equal(off.task.planObservation,undefined);
   const approval=await run({mode,approval:true});
   assert.equal(approval.task.planObservation,undefined);assert.equal(approval.saves,1);
   const rejected=await run({mode,bad:true});
   assert.equal(rejected.calls,1);assert.equal(rejected.saves,0);assert.equal(rejected.usage,0);
   assert.equal(rejected.task.plan,undefined);assert.equal(rejected.task.planObservation,undefined);
 });
}
