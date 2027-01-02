'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {choices,render,production,apply,revert,schema,source,mount}=require('../lib/owner-metadata');
const url='https://autorevenueai.com/';
function fixture(){
 return {id:'plan',email:'autorevenueai@gmail.com',website:url,pages:[url],payload:{sourceAuditId:'audit',actions:[{
  actionId:'1',status:'implementation_approved',draft:{draftType:'title_meta',items:[{targetUrl:url,titleTag:'Test & review',metaDescription:'A test description.'}]},
  implementationPlan:{site:url,status:'approved_for_implementation',ownerApprovedAt:'2027-01-01',steps:[{targetUrl:url}]}
 }]}};
}
test('only approved first party metadata on audited pages is eligible',()=>{
 assert.equal(choices([fixture()]).length,1);
 for(const edit of [(r,a)=>r.email='other@example.org',(r,a)=>r.website='https://hayspear.com/',
  (r,a)=>r.pages=[], (r,a)=>a.status='approved',(r,a)=>delete a.implementationPlan.ownerApprovedAt,
  (r,a)=>a.draft.draftType='technical_change',(r,a)=>a.draft.items[0].ownerInputsRequired=['price'],
  (r,a)=>a.draft.items[0].titleTag='<script>',(r,a)=>a.draft.items[0].targetUrl='https://autorevenueai.com.evil.example/',
  (r,a)=>a.implementationPlan.steps[0].targetUrl=url+'private']){
  const r=fixture();edit(r,r.payload.actions[0]);assert.deepEqual(choices([r]),[]);
 }
 assert.equal(production({RENDER_GIT_BRANCH:'main'}),false);
});
test('only the two previewed tags change and source drift suspends overrides',()=>{
 const [c]=choices([fixture()]),html=source(url),row={source_hash:c.sourceHash,after_tags:c.after};
 assert.equal(render(html,row),html.replace(c.before[0],c.preview[0]).replace(c.before[1],c.preview[1]));
 assert.match(render(html,row),/Test &amp; review/);
 assert.equal(render(html+' ',row),html+' ');
});
const local=process.env.GITHUB_ACTIONS==='true'&&process.env.WORKER_INTEGRATION_DATABASE_URL==='postgresql://fixture:fixture-only@127.0.0.1:5432/autorevenue_ai_integration_db';
test('owner-only publish, public page, replay protection and rollback on isolated Postgres',{skip:!local},async t=>{
 const client=new (require('pg').Client)({connectionString:process.env.WORKER_INTEGRATION_DATABASE_URL});
 await client.connect();t.after(()=>client.end());
 const db={query:client.query.bind(client),connect:async()=>({query:client.query.bind(client),release(){}})};
 await db.query(`SET search_path TO pg_temp,pg_catalog;
 CREATE TEMP TABLE autorevenue_ai_seo_customers(id text,email text);
 CREATE TEMP TABLE autorevenue_ai_seo_projects(id text,customer_id text,website text);
 CREATE TEMP TABLE autorevenue_ai_customer_automation_settings(customer_id text,master_enabled boolean,seo_level int);
 CREATE TEMP TABLE autorevenue_ai_seo_reports(id text,customer_id text,project_id text,report_type text,payload jsonb,created_at timestamptz default now());
 INSERT INTO autorevenue_ai_seo_customers VALUES('c','autorevenueai@gmail.com');
 INSERT INTO autorevenue_ai_seo_projects VALUES('p','c','https://autorevenueai.com/');
 `+schema.replace('CREATE TABLE','CREATE TEMP TABLE'));
 await db.query("INSERT INTO autorevenue_ai_seo_reports VALUES ('audit','c','p','technical_audit',$1),('plan','c','p','growth_plan',$2)",[{pages:[{url}]},fixture().payload]);
 const express=require('express'),app=express();app.use(express.json());
 Object.assign(process.env,{RENDER_SERVICE_ID:'srv-dbuhog4ipgvc738vd7dg',RENDER_GIT_BRANCH:'main',IS_PULL_REQUEST:'false'});
 const next=(req,res,done)=>done();
 mount(app,{pool:()=>db,auth:(req,res,done)=>req.headers.authorization==='owner'?done():res.sendStatus(401),limit:next,allowed:next});
 app.get('/',(req,res)=>res.send(source(url)));
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));t.after(()=>server.close());
 const base='http://127.0.0.1:'+server.address().port,api=base+'/api/admin/owner-metadata';
 const headers={authorization:'owner','content-type':'application/json'};
 const post=(action,body)=>fetch(api+'/'+action,{method:'POST',headers,body:JSON.stringify({confirm:action,...body})});
 assert.equal((await fetch(api)).status,401);
 const [c]=(await (await fetch(api,{headers})).json()).candidates;
 assert.equal((await post('publish',{...c,sourceHash:'stale'})).status,409);
 const receipt=await (await post('publish',{...c,titleTag:'untrusted'})).json();
 assert.ok(receipt.id);
 assert.match(await (await fetch(base)).text(),/Test &amp; review/);
 assert.equal((await post('publish',c)).status,409);
 assert.equal((await post('rollback',receipt)).status,200);
 assert.equal(await (await fetch(base)).text(),source(url));
 assert.equal((await post('publish',c)).status,409);
});
test('explain ineligible owner actions without disclosing other tenants or offering a write',()=>{
 for(const [reason,edit] of [
  ['paused',r=>r.enabled=false],['audit',r=>r.missing=true],
  ['other',(r,a)=>a.draft.draftType='technical_change'],
  ['length',(r,a)=>a.draft.items[0].titleTag='x'.repeat(61)],
  ['approval',(r,a)=>delete a.implementationPlan.ownerApprovedAt],
  ['inputs',(r,a)=>a.draft.items[0].ownerInputsRequired=['missing']],
  ['target',r=>r.pages=[]],['scope',(r,a)=>a.draft.items[0].targetUrl='https://example.invalid/']
 ]){
  const r=fixture(),blocked=[];
  edit(r,r.payload.actions[0]);
  assert.deepEqual(choices([r,{...r,email:'other@example.org'}],source,blocked),[]);
  assert.deepEqual(blocked.map(x=>x.reason),[reason]);
  assert.ok(!JSON.stringify(blocked).includes('example.invalid'));
 }
});
