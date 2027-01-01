const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const m=require('../lib/seo-membership');
const source=fs.readFileSync(require.resolve('../server'),'utf8');
// Only opt in to the existing isolated, loopback GitHub Actions service.
// Node runs this test file in its own child process. Never replace a deployed database.
if (process.env.GITHUB_ACTIONS==='true' && !process.env.RENDER && !process.env.DATABASE_URL &&
    !process.env.RENDER_SERVICE_NAME && process.env.WORKER_INTEGRATION_DATABASE_URL) {
  const fixture=new URL(process.env.WORKER_INTEGRATION_DATABASE_URL);
  if(fixture.protocol!=='postgresql:' || fixture.hostname!=='127.0.0.1' ||
     fixture.port!=='5432' || fixture.username!=='fixture' || fixture.search || fixture.hash ||
     fixture.pathname!=='/autorevenue_ai_integration_db') throw new Error('Expected the local CI fixture database');
  Object.assign(process.env,{DATABASE_URL:fixture.href,PGSSLMODE:'disable',RENDER_SERVICE_NAME:'autorevenue-ai-integration-check'});
}
test('SEO Super Agent registration, background audit, report isolation and expiry',{
  skip:!process.env.DATABASE_URL || process.env.RENDER_SERVICE_NAME!=='autorevenue-ai-integration-check',timeout:30000
},async t=>{
  const {Client}=require('pg');
  const client=new Client({connectionString:process.env.DATABASE_URL,ssl:process.env.PGSSLMODE==='disable'?false:{rejectUnauthorized:false}});
  await client.connect();
  t.after(()=>client.end());
  await client.query('SET search_path TO pg_temp, pg_catalog');
  await client.query(m.schema.replace('CREATE TABLE IF NOT EXISTS','CREATE TEMP TABLE'));
  // Use the same DDL as startup in a session with no access via search_path to app tables.
  for(const [,ddl] of source.matchAll(/await pool\.query\(["'](CREATE TABLE IF NOT EXISTS autorevenue_ai_(?:system_logs|state|sessions|ai_budget_daily|customer_login_tokens|customer_sessions|seo_customers|customer_automation_settings|customer_google_oauth|customer_google_oauth_states|customer_analytics_oauth|seo_projects|seo_reports|seo_audit_jobs|stripe_events|rate_limits|seo_monitoring|jobs) .*?)["']\);/g)){
    await client.query(ddl.replace('CREATE TABLE IF NOT EXISTS','CREATE TEMP TABLE'));
  }
  await client.query("ALTER TABLE autorevenue_ai_customer_google_oauth_states ADD COLUMN purpose text NOT NULL DEFAULT 'search_console'");
  const db={query:client.query.bind(client),connect:async()=>({...db,release(){}})};
  Object.assign(process.env,{PORT:'0',APP_BASE_URL:'https://example.invalid',RESEND_API_KEY:'fake',EMAIL_FROM:'test@example.invalid',GOOGLE_PAGESPEED_API_KEY:'',GOOGLE_OAUTH_CLIENT_ID:'google-fixture',
    GOOGLE_OAUTH_CLIENT_SECRET:'google-fixture-secret',APP_SESSION_SECRET:'fixture-secret-for-google-oauth-at-least-32-characters'});
  const audit={id:'fixture-audit',score:87,startedAt:new Date().toISOString(),pagesCrawled:15,
    pages:Array.from({length:15},(_,i)=>({url:'https://example.org/product/'+i,title:'Long "product" text '.repeat(170),
      issues:Array.from({length:12},()=>({severity:'High',code:'fixture',message:'Description "issue" '.repeat(170)}))})),
    issues:Array.from({length:45},()=>({severity:'High',code:'fixture',message:'Description "issue" '.repeat(170)}))};
  const crawler=require('../lib/seo-crawler');
  crawler.crawlWebsite=async website=>({...audit,website,target:website});
  crawler.inspectApprovedPages=async (website,targets)=>{
    assert.equal(new URL(website).origin,'https://example.org');
    assert.deepEqual(targets,[audit.pages[0].url]);
    return {pages:[{url:targets[0],resolvedUrl:targets[0],status:200,title:'Updated and confirmed',description:'Verified page description'}],
      errors:[],pagesCrawled:1,pageLimit:1};
  };
  Object.assign(process.env,{OPENAI_API_KEY:'fixture',OPENAI_MODEL:'fixture',AI_DAILY_BUDGET_USD:'1',
    OPENAI_INPUT_USD_PER_1M:'2',OPENAI_OUTPUT_USD_PER_1M:'8',AI_MAX_INPUT_CHARS:'10000',AI_MAX_OUTPUT_TOKENS:'4500',
    ADMIN_PASSWORD:'fixture-admin'});
  const growthRequests=[];
  require('openai');
  require.cache[require.resolve('openai')].exports=class {
    constructor(){
      this.chat={completions:{create:async req=>{
        growthRequests.push(req);
        assert.ok(JSON.stringify(req.messages).length<=10000);
        if(growthRequests.length===1)return {choices:[{finish_reason:'length',message:{content:'{'}}]};
        const plan={executiveSummary:'Fixture SEO plan',dataGaps:[],actions:[{title:'Review title',steps:['Confirm page title'],affectedUrls:[audit.pages[0].url]}]};
        const fenced=String.fromCharCode(96).repeat(3);
        return {choices:[{finish_reason:'stop',message:{content:fenced+'json\n'+JSON.stringify(plan)+'\n'+fenced}}]};
      }}};
    }
  };
  const Stripe=require('stripe');
  const signingSecret=require('node:crypto').randomUUID();
  const sdk=new Stripe('sk_test_fixture');
  const subscription={customer:'cus_fixture',id:'sub_fixture',livemode:false,status:'active',created:100,
    metadata:{productKey:m.productKey,customerEmail:'a@example.invalid'},latest_invoice:{status:'paid'},
    items:{data:[{current_period_end:Math.floor(Date.now()/1000)+86400,quantity:1,
      price:{currency:'usd',unit_amount:45600,recurring:{interval:'month',interval_count:1}}}]}};
  sdk.subscriptions.retrieve=async id=>{assert.equal(id,subscription.id);return subscription;};
  sdk.customers.create=async()=>({id:subscription.customer});
  sdk.coupons.retrieve=async id=>({id,livemode:false,valid:true,currency:'usd',amount_off:20700,duration:'repeating',duration_in_months:3,max_redemptions:5,times_redeemed:0});
  sdk.checkout.sessions.create=async data=>{
    assert.equal(data.customer,subscription.customer);
    assert.equal(data.subscription_data.metadata.customerEmail,subscription.metadata.customerEmail);
    assert.deepEqual(data.discounts,[{coupon:m.foundingCoupon}]);
    return {id:'cs_fixture',status:'open',currency:'usd',amount_total:24900,url:'https://example.invalid/checkout'};
  };
  require.cache[require.resolve('stripe')].exports=class {constructor(){return sdk;}};
  Object.assign(process.env,{STRIPE_MODE:'test',STRIPE_SECRET_KEY:'sk_test_fixture',STRIPE_WEBHOOK_SECRET:signingSecret});
  const {app,processDurableJobQueue,useTestDatabase}=require('../server');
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
    if(url==='https://oauth2.googleapis.com/token'){
      const type=options.body.get('grant_type'), code=options.body.get('code');
      if(type==='authorization_code')return Response.json({
        refresh_token:code+'-refresh',
        scope:'https://www.googleapis.com/auth/'+(code==='analytics'?'analytics.readonly':'webmasters.readonly')
      });
      return Response.json({access_token:options.body.get('refresh_token')+'-access'});
    }
    if(url==='https://searchconsole.googleapis.com/webmasters/v3/sites'){
      assert.equal(options.headers.authorization,'Bearer console-refresh-access');
      return Response.json({siteEntry:[{siteUrl:'sc-domain:example.org',permissionLevel:'siteOwner'}]});
    }
    if(url.startsWith('https://searchconsole.googleapis.com/webmasters/v3/sites/')){
      assert.equal(options.headers.authorization,'Bearer console-refresh-access');
      return Response.json({rows:[{keys:[audit.pages[0].url],clicks:3,impressions:30}]});
    }
    if(url.startsWith('https://analyticsadmin.googleapis.com/v1beta/properties/')){
      assert.equal(options.headers.authorization,'Bearer analytics-refresh-access');
      return Response.json({dataStreams:[{type:'WEB_DATA_STREAM',name:'properties/123/dataStreams/42',webStreamData:{defaultUri:'https://example.org'}}]});
    }
    if(url==='https://analyticsdata.googleapis.com/v1beta/properties/123:runReport'){
      assert.equal(options.headers.authorization,'Bearer analytics-refresh-access');
      return Response.json({
        dimensionHeaders:[{name:'landingPage'},{name:'dateRange'}],
        metricHeaders:[{name:'sessions'},{name:'ecommercePurchases'},{name:'purchaseRevenue'}],
        metadata:{currencyCode:'USD'},
        rows:[{dimensionValues:[{value:'/product/0'},{value:'after'}],metricValues:[{value:'4'},{value:'1'},{value:'54.25'}]}]
      });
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
  async function adminCall(endpoint,body,token) {
    const response=await fetch(origin+'/api/'+endpoint,{method:'POST',
      headers:{'Content-Type':'application/json',Authorization:token?'Bearer '+token:''},body:JSON.stringify(body)});
    const payload=await response.json();
    assert.equal(response.status,200,payload.error);
    return payload;
  }
  const admin=await adminCall('login',{password:'fixture-admin'});
  const adminAudit=await adminCall('seo/audit',{url:'https://example.org'},admin.token);
  const adminPlan=await adminCall('seo/agent/build-growth-plan',{auditId:adminAudit.audit.id},admin.token);
  assert.equal(adminPlan.report.actions[0].affectedUrls[0],audit.pages[0].url);
  assert.equal(growthRequests.length,2);
  const {jobId}=await call(path+'/audit-jobs',a,{},202);
  let job;
  for(let i=0;i<100;i++){
    await new Promise(resolve=>setTimeout(resolve,50));
    job=(await call('seo/audit-jobs/'+jobId,a)).job;
    if(['failed','completed'].includes(job.status))break;
  }
  assert.equal(job.status,'completed',job.error||job.status);
  assert.equal((await call(path+'/reports',a)).reports[0].payload.score,87);
  const customerPlan=await call(path+'/growth-plan',a,{},201);
  assert.equal(customerPlan.report.actions[0].affectedUrls[0],audit.pages[0].url);
  assert.equal(customerPlan.report.actions[0].approvalRequired,true);
  assert.equal((await call(path+'/growth-plan',a,{})).existing,true);
  await call(path+'/growth-plan',b,{},404);
  assert.equal(growthRequests.length,3);
  const testedAction=customerPlan.report.actions[0];
  const validatePath=path+'/growth-plan/'+customerPlan.report.id+'/actions/'+testedAction.actionId+'/validate';
  await call(validatePath,a,{},404);
  await call(validatePath,b,{},404);
  Object.assign(testedAction,{status:'implementation_approved',implementationPlan:{
    status:'approved_for_implementation',ownerApprovedAt:new Date(Date.now()-60*86400000).toISOString(),steps:[{targetUrl:audit.pages[0].url}]
  }});
  await client.query("UPDATE pg_temp.autorevenue_ai_seo_reports SET payload=jsonb_set(payload,'{actions}',$2::jsonb) WHERE id=$1",[customerPlan.report.id,JSON.stringify([testedAction])]);
  const validation=await call(validatePath,a,{},201);
  assert.equal(validation.report.status,'passed');
  assert.equal(validation.report.pages[0].before.title,audit.pages[0].title);
  assert.equal(validation.report.pages[0].title,'Updated and confirmed');
  assert.equal(validation.report.websiteWritesPerformed,false);
  async function callback(connection,code) {
    const state=new URL(connection.url).searchParams.get('state');
    return fetch(origin+'/api/customer/seo/google/callback?state='+state+'&code='+code,{redirect:'manual'});
  }
  const outdated=await call('seo/analytics/connect',a,{});
  const disconnected=await fetch(origin+'/api/customer/seo/analytics',{method:'DELETE',headers:{Authorization:'Bearer '+a}});
  assert.equal(disconnected.status,200);
  assert.equal((await callback(outdated,'analytics')).status,400);
  const analytics=await call('seo/analytics/connect',a,{});
  assert.equal(new URL(analytics.url).searchParams.get('scope'),'https://www.googleapis.com/auth/analytics.readonly');
  const consoleConnection=await call('seo/google/connect',a);
  assert.equal(new URL(consoleConnection.url).searchParams.get('scope'),'https://www.googleapis.com/auth/webmasters.readonly');
  assert.equal((await callback(analytics,'analytics')).status,302);
  assert.equal((await callback(analytics,'analytics')).status,400);
  assert.equal((await callback(consoleConnection,'console')).status,302);
  assert.equal((await call('seo/analytics/status',a)).connected,true);
  assert.equal((await call('seo/analytics/status',b)).connected,false);

  const outcomePath=path+'/validations/'+validation.report.id+'/outcomes';
  const deployment={deployedOn:new Date(Date.now()-40*86400000).toISOString().slice(0,10),
    deploymentNote:'Published the approved fixture title',days:28,analyticsPropertyId:'123'};
  await call(outcomePath,b,deployment,404);
  await call(outcomePath,a,{...deployment,deployedOn:new Date().toISOString().slice(0,10)},409);
  const outcome=(await call(outcomePath,a,deployment,201)).report;
  assert.equal(outcome.validationId,validation.report.id);
  assert.equal(outcome.deploymentSource,'customer_reported');
  assert.equal(outcome.pages[0].before.title,audit.pages[0].title);
  assert.equal(outcome.pages[0].periods.before.analytics,null);
  assert.equal(outcome.pages[0].periods.after.analytics.purchaseRevenue,54.25);
  assert.deepEqual(outcome.pages[0].periods.after.search,{clicks:3,impressions:30});
  assert.equal((await call(path+'/reports',a)).reports.some(report=>report.report_type==='seo_page_outcomes'),true);
  await call(path+'/reports',b,undefined,404);

  await client.query(`INSERT INTO autorevenue_ai_seo_monitoring(project_id,customer_id,enabled,next_run_at)
    SELECT id,customer_id,true,now() FROM autorevenue_ai_seo_projects WHERE id=$1`,[project.id]);
  await client.query("INSERT INTO autorevenue_ai_jobs(job_type,status) VALUES ('seo.monitoring','queued')");
  assert.equal((await processDurableJobQueue()).processed,1);
  const completed=(await client.query("SELECT result FROM autorevenue_ai_jobs WHERE status='completed'")).rows[0];
  assert.equal(completed.result.processed,1);
  assert.equal((await call(path+'/reports',a)).reports[0].report_type,'scheduled_technical_audit');
  await call(path+'/reports',b,undefined,404);
  await call('seo/audit-jobs/'+jobId,b,undefined,404);
  await call(path+'/audit-jobs',b,{},404);
  assert.equal((await call('seo/projects',b)).projects.length,0);
  const interrupted=await client.query(
    "INSERT INTO pg_temp.autorevenue_ai_seo_audit_jobs(id,customer_id,project_id,status,updated_at) SELECT gen_random_uuid(),customer_id,project_id,'running',now()-interval '6 minutes' FROM pg_temp.autorevenue_ai_seo_audit_jobs WHERE id=$1 RETURNING id",[jobId]);
  const staleId=interrupted.rows[0].id;
  const stale=(await call('seo/audit-jobs/'+staleId,a)).job;
  assert.equal(stale.status,'failed');
  assert.match(stale.error,/Check saved reports/);
  await call('seo/audit-jobs/'+staleId,b,undefined,404);
  assert.equal((await client.query('SELECT status FROM pg_temp.autorevenue_ai_seo_audit_jobs WHERE id=$1',[staleId])).rows[0].status,'running');
  await client.query("UPDATE pg_temp.seo_memberships SET trial_end=now() WHERE email='a@example.invalid'");
  const again=await login('a@example.invalid');
  assert.equal((await call('account',again)).access,'inactive');
  await call(path+'/reports',a,undefined,403);
  await call('seo/audit-jobs/'+jobId,again,undefined,403);
  assert.equal((await client.query('SELECT * FROM pg_temp.autorevenue_ai_seo_reports')).rowCount,5);
  await call('upgrade',again,{offer:'founding',confirmMonthlyUsd:249},409);
  const upgrade=await call('upgrade',again,{offer:'founding',confirmMonthlyUsd:249,confirmRenewalUsd:456,confirmDiscountMonths:3});
  assert.equal(upgrade.url,'https://example.invalid/checkout');
  assert.equal((await call('account',again)).access,'inactive');
  async function webhook(id,type,secret=signingSecret){
    const payload=JSON.stringify({id,type,livemode:false,data:{object:{id:subscription.id,customer:subscription.customer,subscription:subscription.id}}});
    const signature=sdk.webhooks.generateTestHeaderString({payload,secret});
    const resp=await fetch(origin+'/api/stripe/webhook',{method:'POST',headers:{'Content-Type':'application/json','stripe-signature':signature},body:payload});
    assert.equal(resp.status,secret===signingSecret?200:400);
    if(resp.ok)return resp.json();
  }
  await webhook('evt_bad','invoice.paid','wrong-secret');
  await webhook('evt_paid','invoice.paid');
  assert.equal((await webhook('evt_paid','invoice.paid')).duplicate,true);
  assert.equal((await call('account',again)).access,'active');
  await call(path+'/reports',again);
  await call('upgrade',again,{confirmMonthlyUsd:456},409);
  subscription.status='past_due';
  await webhook('evt_fail','invoice.payment_failed');
  await call(path+'/reports',again,undefined,403);
  subscription.status='active';
  await webhook('evt_recovered','invoice.paid');
  await call(path+'/reports',again);
  subscription.status='canceled';
  await webhook('evt_cancel','customer.subscription.deleted');
  await call(path+'/reports',again,undefined,403);
  assert.equal((await call('account',b)).access,'trial');
  console.log('SEO portal QA passed: signed events, payment recovery, cancellation, report isolation and job completion');
});
