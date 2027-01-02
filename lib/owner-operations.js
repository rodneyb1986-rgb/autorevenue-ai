'use strict';
const {validateAgentPlan}=require('./agent-plan');

function prepare(tasks,config,now){
 if(config.masterEnabled===false||!(config.departments?.revenue>=2))return [];
 const ready=tasks.filter(t=>t.id&&!t.plan&&!t.executionBrief&&!t.requiresApproval&&
  ['New','In progress'].includes(t.status)&&['measurement','revenue_experiment'].includes(t.type))
  .sort((a,b)=>b.priorityScore-a.priorityScore).slice(0,3);
 for(const task of ready){
  const plan=validateAgentPlan({
   operation:'review_workspace_evidence',budgetCapUsd:0,timeboxDays:1,
   objective:'Establish a baseline for '+task.title,
   steps:[
    ['Count saved campaigns and orders','Record paid orders separately'],
    ['Calculate manual ledger totals','Exclude Stripe imports'],
    ['Save the evidence brief','Verify its timestamp and task ID']
   ].map(([step,successCheck])=>({step,successCheck,ownerAction:'None',approvalRequired:false})),
   successMetric:'Verified evidence briefs',target:'One per task',nextAction:'Run the internal evidence worker'
  });
  task.plan={...plan,createdAt:now,generatedBy:'local_worker'};
  task.updatedAt=now;
 }
 return ready.map(t=>({taskId:t.id,planCreatedAt:now}));
}
function seoPlan(audit,gsc,speed){
 const pages=new Set(audit.pages.map(p=>p.url).filter(u=>/^https:\/\/autorevenueai\.com\//.test(u)));
 const actions=[],seen=new Set();
 for(const i of audit.issues||[]){
  if(!i.code||!pages.has(i.url)||seen.has(i.code))continue;
  seen.add(i.code);
  const urls=[...new Set(audit.issues.filter(x=>x.code===i.code).flatMap(x=>[x.url,...(x.affectedUrls||[])]).filter(u=>pages.has(u)))].sort();
  actions.push({category:'technical',priority:i.severity,confidence:'High',title:'Resolve '+i.code.replaceAll('_',' '),
   rationale:'The crawler flagged '+urls.length+' page(s).',affectedUrls:urls,evidence:i.message,
   steps:['Reproduce the finding in the served HTML.','Correct the affected template or page and recrawl.'],
   validation:'Compare the same URLs with the original crawl.',kpi:'Pages flagged for '+i.code});
 }
 const row=(gsc?.pageRows||[]).filter(r=>pages.has(r.page)&&r.impressions>=25&&r.position>=1&&Number.isFinite(r.ctr)&&r.ctr<0.02)
  .sort((a,b)=>b.impressions-a.impressions)[0];
 if(row){
  const visibility=row.position>20;
  actions.unshift({category:'content',priority:'High',confidence:'Medium',affectedUrls:[row.page],
   title:visibility?'Improve search intent coverage':'Improve search snippet relevance',
   evidence:row.impressions+' impressions, '+(row.ctr*100).toFixed(2)+'% CTR, position '+row.position,
   rationale:visibility?'Low visibility limits the usefulness of a title-only test.':'Check the page promise against the queries that show it.',
   steps:['Filter Search Console queries to this exact page.',visibility?'Answer the main unanswered question near the top.':'Align the title with the leading relevant query.'],
   validation:'Compare equal 28-day windows for this page.',kpi:visibility?'Page clicks and position':'CTR and clicks'});
 }
 const perf=speed?.opportunities?.[0];
 if(perf?.title&&pages.has(audit.target))actions.push({category:'performance',priority:'Medium',confidence:'Medium',affectedUrls:[audit.target],
  title:perf.title,rationale:'Mobile PageSpeed opportunity',evidence:perf.description||perf.title,
  steps:['Reproduce the mobile trace.','Address the flagged resource and rerun.'],validation:'Compare median of three mobile tests.',kpi:'Mobile LCP'});
 const rank={Critical:4,High:3,Medium:2,Low:1};
 actions.sort((a,b)=>(rank[b.priority]||0)-(rank[a.priority]||0));
 return {executiveSummary:'Checked '+pages.size+' first-party pages. Identified '+actions.length+' action groups using local rules.',actions:actions.slice(0,6)};
}
module.exports={prepare,seoPlan};
