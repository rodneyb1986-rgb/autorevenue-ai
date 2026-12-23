const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const m=require('../lib/seo-membership');
const source=fs.readFileSync(require.resolve('../server'),'utf8');
test('SEO Super Agent registration, background audit, report isolation and expiry',{
  skip:!process.env.DATABASE_URL || process.env.RENDER_SERVICE_NAME!=='autorevenue-ai-2-0-test',timeout:30000
},async t=>{
  const {Client}=require('pg');
  const client=new Client({connectionString:process.env.DATABASE_URL,ssl:process.env.PGSSLMODE==='disable'?false:{rejectUnauthorized:false}});
  await client.connect();
  t.after(()=>client.end());
  await client.query('SET search_path TO pg_temp, pg_catalog');
  await client.query(m.schema.replace('CREATE TABLE IF NOT EXISTS','CREATE TEMP TABLE'));
  // Use the same DDL as startup in a session with no access via search_path to app tables.
  for(const [,ddl] of source.matchAll(/await pool\.query\(["'](CREATE TABLE IF NOT EXISTS autorevenue_ai_(?:system_logs|customer_login_tokens|customer_sessions|seo_customers|customer_automation_settings|customer_google_oauth|seo_projects|seo_reports|seo_audit_jobs|rate_limits) .*?)["']\);/g)){
    await client.query(ddl.replace('CREATE TABLE IF NOT EXISTS','CREATE TEMP TABLE'));
  }
  const db={query:client.query.bind(client),connect:async()=>({...db,release(){}})};
  Object.assign(process.env,{PORT:'0',APP_BASE_URL:'https://example.invalid',RESEND_API_KEY:'fake',EMAIL_FROM:'test@example.invalid',GOOGLE_PAGESPEED_API_KEY:''});
  require('../lib/seo-crawler').crawlWebsite=async website=>({website,score:87});
  const {app,useTestDatabase}=require('../server');
  useTestDatabase(db);
  const server=app.listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  t.after(()=>server.close());
  const origin='http://127.0.0.1:'+server.address().port;
  const real=global.fetch;
  let magic;
  global.fetch=async(url,options)=>{
    if(url==='https://api.resend.com/emails'){
      magic=JSON.parse(options.body).html.match(/token=([a-f0-9]{64})/)[1];
      return Response.json({});
    }
    assert.ok(url.startsWith('http://127.0.0.1:'));
    return real(url.replace('http://127.0.0.1:0/',origin+'/'),options);
  };
  async function call(path,token,body,status=200){
    const resp=await fetch(origin+'/api/customer/'+path,{method:body?'POST':'GET',
      headers:{'Content-Type':'application/json',Authorization:token?'Bearer '+token:''},body:JSON.stringify(body)});
    const result=await resp.json();
    assert.equal(resp.status,status,path+' '+(result.error||resp.status));
    return result;
  }
  async function login(email){
    await call('request-link',null,{email});
    const result=await call('verify-link',null,{token:magic});
    await call('verify-link',null,{token:magic},400);
    return result.token;
  }
  const a=await login('a@example.invalid'),b=await login('b@example.invalid');
  const account=await call('account',a);
  assert.equal(account.access,'trial');
  assert.ok(Math.abs(Date.parse(account.trialEnd)-Date.now()-14*86400000)<30000);
  await call('upgrade',a,{},409);
  await call('seo/hayspear/products',a,undefined,403);
  const {project}=await call('seo/projects',a,{name:'QA',website:'https://example.org'},201);
  const path='seo/projects/'+project.id;
  const {jobId}=await call(path+'/audit-jobs',a,{},202);
  let job;
  for(let i=0;i<100;i++){
    await new Promise(resolve=>setTimeout(resolve,50));
    job=(await call('seo/audit-jobs/'+jobId,a)).job;
    if(['failed','completed'].includes(job.status))break;
  }
  assert.equal(job.status,'completed',job.error||job.status);
  assert.equal((await call(path+'/reports',a)).reports[0].payload.score,87);
  await call(path+'/reports',b,undefined,404);
  await call('seo/audit-jobs/'+jobId,b,undefined,404);
  await call(path+'/audit-jobs',b,{},404);
  assert.equal((await call('seo/projects',b)).projects.length,0);
  await client.query("UPDATE pg_temp.seo_memberships SET trial_end=now() WHERE email='a@example.invalid'");
  const again=await login('a@example.invalid');
  assert.equal((await call('account',again)).access,'inactive');
  await call(path+'/reports',a,undefined,403);
  await call('seo/audit-jobs/'+jobId,again,undefined,403);
  assert.equal((await client.query('SELECT * FROM pg_temp.autorevenue_ai_seo_reports')).rowCount,1);
});
