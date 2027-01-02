'use strict';
const {createHash,randomUUID}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const {TARGETS,patchMetadata}=require('./seo-auto-publisher');
const digest=s=>createHash('sha256').update(s).digest('hex');
const origin='https://autorevenueai.com';
const owners=['autorevenueai@gmail.com','rodneyb1986@gmail.com'];
const targets=new Map(TARGETS.map(t=>[t.url,t]));
const schema=`CREATE TABLE IF NOT EXISTS ar_owner_metadata (
 id uuid PRIMARY KEY, digest text UNIQUE NOT NULL, url text NOT NULL,
 source_hash text NOT NULL, before_tags jsonb NOT NULL, after_tags jsonb NOT NULL,
 approved_at text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), reverted_at timestamptz);
 CREATE UNIQUE INDEX IF NOT EXISTS ar_owner_active_url ON ar_owner_metadata(url) WHERE reverted_at IS NULL`;
function production(env){
 return env.RENDER_SERVICE_ID==='srv-dbuhog4ipgvc738vd7dg'&&env.RENDER_GIT_BRANCH==='main'&&
 env.IS_PULL_REQUEST!=='true'&&env.OWNER_METADATA_DISABLED!=='true';
}
function source(url){
 const target=targets.get(url);
 if(!target)throw Error('Unsupported page');
 return fs.readFileSync(path.join(__dirname,'..',target.path),'utf8');
}
function tags(html){
 return [html.match(/<title\b[^>]*>[\s\S]*?<\/title>/i)?.[0],
 html.match(/<meta\b(?=[^>]*\bname\s*=\s*(['"])description\1)[^>]*>/i)?.[0]];
}
function render(html,row){
 if(digest(html)!==row.source_hash)return html;
 return patchMetadata(html,row.after_tags);
}
function choices(rows,read=source,blocked=[]){
 const out=[];
 for(const row of rows){
  if(!owners.includes(row.email)||![origin,origin+'/'].includes(row.website))continue;
  const actions=Array.isArray(row.payload?.actions)?row.payload.actions:[];
  if(!actions.length)blocked.push({name:'Growth plan',reason:'empty'});
  for(const a of actions){
   const p=a?.implementationPlan,d=a?.draft;
   const name=String(a?.title||'Growth plan action');
   const skip=(reason,url)=>blocked.push({name,reason,url:targets.has(url)?url:null});
   if(row.enabled===false){skip('paused');continue}
   if(row.missing){skip('audit');continue}
   if(!d){skip(a?.status==='approved'?'draft':'review');continue}
   if(d.draftType!=='title_meta'){skip('other');continue}
   if(!Array.isArray(d.items)||!d.items.length){skip('draft');continue}
   if(!p){skip('plan');continue}
   if(a.status!=='implementation_approved'||p.status!=='approved_for_implementation'||!p.ownerApprovedAt){skip('approval');continue}
   if(p.site!==row.website){skip('site');continue}
   for(const [i,item] of d.items.entries()){
    const url=item?.targetUrl,step=p.steps?.[i];
    if(!targets.has(url)){skip('scope');continue}
    if(url!==step?.targetUrl||!row.pages.includes(url)){skip('target',url);continue}
    if(item.ownerInputsRequired?.length||step.ownerInputsRequired?.length){skip('inputs',url);continue}
    if(d.items.filter(x=>x?.targetUrl===url).length!==1){skip('duplicate',url);continue}
    const after={titleTag:item.titleTag,metaDescription:item.metaDescription};
    if(Object.values(after).some(v=>typeof v!=='string'||!v.trim()||/owner input|\[|\]|[<>]/i.test(v))){skip('copy',url);continue}
    if(after.titleTag.trim().length>60||after.metaDescription.trim().length>155){skip('length',url);continue}
    try{
     const html=read(url),patched=patchMetadata(html,after);
     if(html===patched){skip('unchanged',url);continue}
     const key=digest(JSON.stringify([row.id,a.actionId,p.ownerApprovedAt,url,after]));
     out.push({key,url,approved:p.ownerApprovedAt,name,
      sourceHash:digest(html),before:tags(html),after,preview:tags(patched)});
    }catch{skip('source',url)}
   }
  }
 }
 return out;
}
async function plans(db,lock=false,blocked=[]){
 const result=await db.query(`SELECT r.id,r.payload,p.website,c.email,b.id IS NULL AS missing,
 (coalesce(s.master_enabled,true) AND coalesce(s.seo_level,2)>=2) AS enabled,
 ARRAY(SELECT page->>'url' FROM jsonb_array_elements(CASE WHEN jsonb_typeof(b.payload->'pages')='array' THEN b.payload->'pages' ELSE '[]'::jsonb END) page) AS pages
 FROM autorevenue_ai_seo_reports r
 JOIN autorevenue_ai_seo_customers c ON c.id=r.customer_id
 JOIN autorevenue_ai_seo_projects p ON p.id=r.project_id AND p.customer_id=c.id
 LEFT JOIN autorevenue_ai_seo_reports b ON b.id::text=r.payload->>'sourceAuditId'
 AND b.project_id=p.id AND b.customer_id=c.id AND b.report_type='technical_audit'
 LEFT JOIN autorevenue_ai_customer_automation_settings s ON s.customer_id=c.id
 WHERE c.email=ANY($1::text[]) AND p.website=ANY($2::text[]) AND r.report_type='growth_plan'

 ORDER BY r.created_at DESC LIMIT 30`+(lock?' FOR UPDATE OF r':''),[owners,[origin,origin+'/']]);
 return choices(result.rows,source,blocked);
}
async function inspect(db){
 const blocked=[];
 const rows=(await db.query('SELECT * FROM ar_owner_metadata ORDER BY (reverted_at IS NULL) DESC,created_at DESC LIMIT 100')).rows;
 const candidates=(await plans(db,false,blocked)).filter(x=>{
  const prior=rows.find(r=>r.digest===x.key);
  const reason=prior?(prior.reverted_at?'reverted':'active'):rows.some(r=>!r.reverted_at&&r.url===x.url)?'active':null;
  if(reason)blocked.push({name:x.name,url:x.url,reason});
  return !reason;
 });
 return {candidates,blocked,rows};
}
async function reportCounts(db){
 if(!production(process.env))return;
 const {candidates,blocked}=await inspect(db);
 const counts={eligible:candidates.length};
 for(const {reason} of blocked)counts[reason]=(counts[reason]||0)+1;
 console.info('Owner metadata checks',JSON.stringify(counts));
}
async function apply(pool,key,hash){
 const db=await pool.connect();
 try{
  await db.query('BEGIN');
  const item=(await plans(db,true)).find(x=>x.key===key&&x.sourceHash===hash);
  if(!item)throw Error('Review again');
  const id=randomUUID();
  await db.query(`INSERT INTO ar_owner_metadata(id,digest,url,source_hash,before_tags,after_tags,approved_at)
   VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7)`,[id,key,item.url,hash,JSON.stringify(item.before),JSON.stringify(item.after),item.approved]);
  await db.query('COMMIT');
  return id;
 }catch(e){await db.query('ROLLBACK');throw e}finally{db.release()}
}
async function revert(db,id){
 return (await db.query('UPDATE ar_owner_metadata SET reverted_at=now() WHERE id=$1 AND reverted_at IS NULL',[id])).rowCount===1;
}
function mount(app,{pool,auth,limit,allowed}){
 const route='/api/admin/owner-metadata';
 const ready=(req,res,next)=>{
  res.set('Cache-Control','no-store');
  if(!production(process.env)||!pool())return res.status(503).json({error:'Requires the production owner workspace.'});
  next();
 };
 app.get(route,auth,ready,async(req,res)=>{
  try{
   const {candidates,blocked,rows}=await inspect(pool());
   res.json({candidates,blocked,history:rows.map(r=>({id:r.id,url:r.url,at:r.created_at,reverted:r.reverted_at,
    before:r.before_tags,after:r.after_tags,stale:!r.reverted_at&&digest(source(r.url))!==r.source_hash}))});
  }catch{res.status(503).json({error:'Could not load publishing history.'})}
 });
 app.post(route+'/publish',auth,ready,limit,allowed,async(req,res)=>{
  try{
   const {key,sourceHash,confirm}=req.body;
   if(confirm!=='publish' || typeof key!=='string'||typeof sourceHash!=='string')return res.sendStatus(400);
   const id=await apply(pool(),key,sourceHash);
   res.json({id});
  }catch{res.status(409).json({error:'Publish could not be confirmed. Reload history and review the current approval.'})}
 });
 app.post(route+'/rollback',auth,ready,limit,async(req,res)=>{
  try{
   if(req.body?.confirm!=='rollback'||!await revert(pool(),req.body.id))return res.status(409).json({error:'No current change to roll back.'});
   res.json({ok:true});
  }catch{res.status(503).json({error:'Check history before retrying rollback.'})}
 });
 app.use(async(req,res,next)=>{
  if(!production(process.env)||!['HEAD','GET'].includes(req.method)||!pool())return next();
  const url=origin+req.path;
  if(!targets.has(url))return next();
  try{
   const row=(await pool().query({text:'SELECT source_hash,after_tags FROM ar_owner_metadata WHERE url=$1 AND reverted_at IS NULL',values:[url],query_timeout:1500})).rows[0];
   if(!row)return next();
   res.set('Cache-Control','no-store').type('html').send(render(source(url),row));
  }catch{next()}
 });
}
module.exports={reportCounts,mount,schema,choices,apply,revert,render,production,source};

// Source-bound, first-party copy shipped with this release. Never infer customer approval.
const releases=[
 [origin+'/', 'a01237317ac660d1c9509fd9fe324e9c3a58524d83ba76f2a2bf96fc312c0ddb',
  'Free SEO Title Checker for Small Business | AutoRevenue AI',
  'Compare a page title with your target search phrase in your browser. Try the free SEO title checker without an account or credit card.'],
 [origin+'/how-much-does-seo-cost-small-business.html','62b926e2d24de97e9c512074a922353ab1c762dec20f3be828172419ef8db270',
  'How Much Does Small Business SEO Cost? | AutoRevenue AI',
  'Compare one-time SEO projects with monthly management, see example package prices and learn what to ask before accepting an SEO quote.']
];
function releaseItems(read=source){
 const items=[];
 for(const [url,sourceHash,titleTag,metaDescription] of releases){
  const html=read(url);
  if(digest(html)!==sourceHash)continue;
  const after={titleTag,metaDescription},preview=tags(patchMetadata(html,after));
  items.push({url,sourceHash,after,preview,before:tags(html),key:digest(JSON.stringify([url,sourceHash,after]))});
 }
 return items;
}
async function autopublish(db,env,enabled){
 if(!production(env)||env.SEO_AUTO_PUBLISH_METADATA==='false'||!enabled())return {skipped:true,reason:'paused'};
 const {candidates}=await inspect(db);
 const reserved=new Set(candidates.map(x=>x.url));
 const published=[];
 for(const item of [...candidates,...releaseItems().filter(x=>!reserved.has(x.url))]){
  if(!enabled())break;
  // Never replace an active edit or resurrect any rolled-back page.
  if((await db.query('SELECT 1 FROM ar_owner_metadata WHERE url=$1 LIMIT 1',[item.url])).rows.length)continue;
  if(item.approved){
   if(candidates.filter(x=>x.url===item.url).length!==1)continue;
   await apply(db,item.key,item.sourceHash);
  }else{
   const result=await db.query(`INSERT INTO ar_owner_metadata(id,digest,url,source_hash,before_tags,after_tags,approved_at)
    SELECT $1,$2,$3,$4,$5::jsonb,$6::jsonb,$7 WHERE NOT EXISTS
    (SELECT 1 FROM ar_owner_metadata WHERE url=$3) ON CONFLICT DO NOTHING`,
    [randomUUID(),item.key,item.url,item.sourceHash,JSON.stringify(item.before),JSON.stringify(item.after),'owner-autonomy-v1']);
   if(!result.rowCount)continue;
  }
  const saved=(await db.query('SELECT source_hash,after_tags FROM ar_owner_metadata WHERE url=$1 AND reverted_at IS NULL',[item.url])).rows[0];
  if(!saved||!item.preview.every(tag=>tag&&render(source(item.url),saved).includes(tag)))throw Error('Owner metadata verification failed');
  published.push(item.url);
 }
 return {ok:true,published};
}
module.exports.autopublish=autopublish;
module.exports.releaseItems=releaseItems;
