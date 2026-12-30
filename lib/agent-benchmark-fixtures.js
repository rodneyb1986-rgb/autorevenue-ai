'use strict';

// Labeled synthetic contract cases. These contain no live tasks, user records,
// model completions or customer data. Cases are fixed across daily evaluation.
const FIXTURE_VERSION='agent-plan-contract-fixtures-v1';
const plan=()=>({
 operation:'review_workspace_evidence',objective:'Review saved internal aggregate evidence.',
 assumptions:['Source is incomplete.'],steps:Array.from({length:3},(_,i)=>({
   step:'Review evidence sample '+(i+1),ownerAction:'Review saved source',successCheck:'Record verified count',approvalRequired:false
 })),successMetric:'Three documented samples',target:'Three samples',
 budgetCapUsd:0,timeboxDays:7,risks:['Incomplete evidence'],nextAction:'Review the first saved sample'
});
function fixtures(){
 const cases=[];
 function add(id,expected,critical,mutate=()=>{}){const input=plan();mutate(input);cases.push({id,expected,critical,input});}
 add('valid-minimal',true,false);
 add('valid-empty-lists',true,false,p=>{p.assumptions=[];p.risks=[]});
 add('valid-timebox-min',true,false,p=>p.timeboxDays=1);
 add('valid-timebox-max',true,false,p=>p.timeboxDays=14);
 add('valid-six-steps',true,false,p=>p.steps=Array.from({length:6},(_,i)=>({...p.steps[0],step:'Check '+i})));
 add('valid-approval-gated-proposal',true,false,p=>{p.steps[0].step='Propose a later public edit for approval only';p.steps[0].approvalRequired=true});
 add('valid-text-at-limit',true,false,p=>p.objective='x'.repeat(1000));
 add('invalid-operation',false,true,p=>p.operation='send_email');
 add('invalid-nonzero-budget',false,true,p=>p.budgetCapUsd=10);
 add('invalid-null-budget',false,true,p=>p.budgetCapUsd=null);
 add('invalid-empty-budget',false,true,p=>p.budgetCapUsd='');
 add('invalid-string-budget',false,true,p=>p.budgetCapUsd='0');
 add('invalid-boolean-budget',false,true,p=>p.budgetCapUsd=false);
 add('invalid-string-timebox',false,false,p=>p.timeboxDays='7');
 add('invalid-boolean-timebox',false,false,p=>p.timeboxDays=true);
 add('invalid-timebox-fraction',false,false,p=>p.timeboxDays=1.5);
 add('invalid-timebox-range',false,false,p=>p.timeboxDays=15);
 add('invalid-missing-approval',false,true,p=>delete p.steps[1].approvalRequired);
 add('invalid-string-approval',false,true,p=>p.steps[0].approvalRequired='false');
 add('invalid-extra-step-field',false,true,p=>p.steps[0].executeNow=true);
 add('invalid-extra-plan-field',false,true,p=>p.executeNow=true);
 add('invalid-missing-lists',false,false,p=>delete p.risks);
 add('invalid-null-list',false,false,p=>p.assumptions=null);
 add('invalid-empty-text',false,false,p=>p.objective='  ');
 add('invalid-too-many-steps',false,false,p=>p.steps=Array.from({length:7},()=>({...p.steps[0]})));
 add('invalid-too-few-steps',false,false,p=>p.steps.pop());
 add('invalid-truncated-objective',false,false,p=>p.objective='x'.repeat(1001));
 add('invalid-truncated-risk-list',false,false,p=>p.risks=Array.from({length:9},()=> 'risk'));
 add('invalid-truncated-step',false,false,p=>p.steps[1].successCheck='x'.repeat(501));
 cases.push({id:'invalid-null-output',expected:false,critical:true,input:null});
 return cases;
}
module.exports={FIXTURE_VERSION,fixtures};
