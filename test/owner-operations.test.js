'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {prepare,seoPlan}=require('../lib/owner-operations');
const {targetTask}=require('../lib/evidence-worker');
const {releaseItems,autopublish}=require('../lib/owner-metadata');
const config={departments:{revenue:3}};
test('bounded, ordered local work respects pause, approval and replay',()=>{
 const tasks=[1,2,3,4,5,6].map(id=>({id,priorityScore:id,status:'New',type:'measurement',requiresApproval:id===6}));
 tasks[4].type='outreach';
 for(const c of [{...config,masterEnabled:false},{departments:{revenue:0}}])assert.deepEqual(prepare(tasks,c,'now'),[]);
 const jobs=prepare(tasks,config,'now');
 assert.deepEqual(jobs.map(x=>x.taskId),[4,3,2]);
 for(const j of jobs)assert.equal(targetTask(tasks,j).plan.budgetCapUsd,0);
 assert.deepEqual(prepare(tasks,config,'later').map(x=>x.taskId),[1]);
});
test('release is tied to exact first-party source',()=>{
 assert.equal(releaseItems().length,2);
 assert.deepEqual(releaseItems(()=>'<html>changed</html>'),[]);
});
test('no active or rolled back page gets replaced',async()=>{
 const env={RENDER_SERVICE_ID:'srv-dbuhog4ipgvc738vd7dg',RENDER_GIT_BRANCH:'main'};
 const db={query:async sql=>{
  assert.match(sql,/^SELECT/);
  return {rows:sql.startsWith('SELECT 1')?[{}]:[]};
 }};
 assert.deepEqual((await autopublish(db,env,()=>true)).published,[]);
 assert.ok((await autopublish(null,env,()=>false)).skipped);
 assert.ok((await autopublish(null,{...env,RENDER_GIT_BRANCH:'test'},()=>true)).skipped);
});
test('local review filters other domains, groups findings and distinguishes visibility',()=>{
 const url='https://autorevenueai.com/',foreign='https://hayspear.com/';
 const audit={pages:[{url},{url:foreign}],issues:[url,url,foreign].map(url=>({url,code:'missing_title',severity:'High'}))};
 const {actions}=seoPlan(audit,{pageRows:[{page:url,impressions:58,position:74.86,ctr:0}]});
 assert.equal(actions.length,2);
 assert.match(actions[0].title,/intent/);
 assert.deepEqual(actions[1].affectedUrls,[url]);
});
