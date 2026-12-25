const $=s=>document.querySelector(s),$$=s=>document.querySelectorAll(s);
const KEY='autorevenue_session';let serverLogs=[];let token=sessionStorage.getItem(KEY)||'',state={opportunities:[],campaigns:[],content:[],revenue:[],approvals:[],activity:[],settings:{niche:'',monthlyGoal:500,autonomy:'approval',strategies:['affiliate','digital-products','lead-generation','content']}},generatedAsset='',generatedGolfPitch='',aiPricingConfigured=false;
function money(n){return new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(Number(n)||0)}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function headers(){return {'Content-Type':'application/json','Authorization':'Bearer '+token}}
async function api(url,opts={}){const r=await fetch(url,{...opts,headers:{...headers(),...(opts.headers||{})}}),j=await r.json().catch(()=>({}));if(r.status===401){logoutLocal();throw Error('Session expired. Sign in again.')}if(!r.ok){const error=Error(j.error||('Request failed (HTTP '+r.status+' '+r.statusText+')'));error.status=r.status;throw error}return j}
function showLogin(){$('#login-screen').classList.remove('hidden');$('#app').classList.add('hidden')}
function showApp(){$('#login-screen').classList.add('hidden');$('#app').classList.remove('hidden')}
function logoutLocal(){token='';sessionStorage.removeItem(KEY);showLogin()}
async function loadState(){await reloadEditableState();render();await checkSystem();await verifyCheckoutReturn();await loadAgentRuns();loadAdminOverview()}
async function verifyCheckoutReturn(){
 const url=new URL(window.location.href),checkout=url.searchParams.get('checkout');
 if(!checkout)return;
 const sessionId=url.searchParams.get('session_id');
 url.searchParams.delete('checkout');url.searchParams.delete('session_id');
 window.history.replaceState({},'',url.pathname+url.search+url.hash);
 const out=$('#commerce-result');out.classList.remove('hidden');
 if(checkout==='cancelled'){out.textContent='Checkout was cancelled. No payment was recorded.';return;}
 if(checkout!=='success'){out.textContent='Unknown checkout return status.';return;}
 if(!sessionId){out.textContent='Stripe returned success without a checkout session ID. No payment has been assumed.';return;}
 out.textContent='Verifying payment directly with Stripe…';
 try{
  const result=await api('/api/commerce/checkout-session?session_id='+encodeURIComponent(sessionId));
  if(result.verified){
   await reloadEditableState();render();
   out.textContent='Payment verified by Stripe. '+(result.order?.productName||'Your order')+' · '+money(result.order?.amountTotal)+' '+(result.order?.currency||'USD')+'. The order and revenue ledger are up to date.';
  }else{
   out.textContent='Stripe has not marked this checkout as paid yet ('+(result.paymentStatus||'pending')+'). No revenue or access has been granted. Refresh this page in a moment or check the webhook delivery.';
  }
 }catch(error){out.textContent='Payment verification could not be completed: '+error.message+'. No payment is assumed from the success URL alone.';}
}
$('#login-form').addEventListener('submit',async e=>{e.preventDefault();const form=$('#login-form'),button=form.querySelector('button[type="submit"]'),password=$('#login-password').value,error=$('#login-error');if(!password){error.textContent='Enter your admin password.';return;}button.disabled=true;button.textContent='Signing in…';error.textContent='';let phase='contacting sign-in service';try{const r=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password})}),j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.error||'Sign-in failed. Please try again.');if(!j.token)throw Error('The server did not return a sign-in session.');token=j.token;sessionStorage.setItem(KEY,token);phase='loading workspace';await reloadEditableState();$('#login-password').value='';showApp();try{render();loadAdminOverview();await checkSystem();await verifyCheckoutReturn();await loadAgentChat();try{await refreshAgentStatus()}catch(agentError){console.warn('Agent status refresh failed:',agentError.message)}}catch(uiError){console.error('Dashboard initialization failed:',uiError);const status=$('#system-state');if(status)status.textContent='Signed in; dashboard needs a refresh. '+(uiError.message||'UI error');} }catch(err){token='';sessionStorage.removeItem(KEY);showLogin();$('#login-password').value=password;error.textContent=phase+': '+(err.message||'Sign-in failed. Please try again.');error.classList.remove('hidden');$('#login-password').focus();}finally{button.disabled=false;button.textContent='Sign in';}});
window.__arLoginBound=true;
const editableWorkspaceLists = ['opportunities', 'campaigns', 'content', 'revenue', 'approvals', 'golfOpportunities'];
const savedWorkspaceSections = new Map();

function rememberWorkspaceSection(key) {
 savedWorkspaceSections.set(key, JSON.stringify(state[key] || []));
}

async function reloadEditableState() {
 state = await api('/api/state');
 state.settings = state.settings || {};
 editableWorkspaceLists.forEach(rememberWorkspaceSection);
}

async function save(...sections) {
 const activity = state.activity[0];
 const records = sections.map(key => [key, savedWorkspaceSections.get(key), structuredClone(state[key])]);
 try {
  const entries = await Promise.all(records.map(async ([key, snapshot, rows]) => {
   const bytes = new TextEncoder().encode(snapshot ?? '[]');
   const digest = await crypto.subtle.digest('SHA-256', bytes);
   const expected = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
   return [key, { expected, rows }];
  }));
  const result = await api('/api/state', { method: 'PATCH', body: JSON.stringify({ changes: Object.fromEntries(entries), activity }) });
  for (const [key, rows] of Object.entries(result.sections)) {
   state[key] = rows;
   rememberWorkspaceSection(key);
  }
  state.activity = result.activity;
  render();
 } catch (error) {
  if (error.status === 409) {
   await reloadEditableState();
   render();
  }
  throw error;
 }
}
async function checkSystem(){try{const h=await fetch('/api/health').then(r=>r.json());aiPricingConfigured=Boolean(h.aiCostRatesConfigured);$('#system-state').textContent=h.aiConfigured?'AI configured':'AI setup required';$('#system-state').className='status '+(h.aiConfigured?'ok':'warn');const items=[['Admin password',h.authConfigured],['OpenAI connection',h.aiConfigured],['PostgreSQL storage',h.storageReady&&h.persistentStorage],['Stripe test key',h.stripeTestConfigured],['Stripe webhook',h.stripeWebhookConfigured],['Automatic delivery email',h.emailDeliveryConfigured]];$('#config-status').innerHTML=items.map(x=>'<div class="config"><strong>'+esc(x[0])+'</strong><small class="'+(x[1]?'ok':'warn')+'">'+(x[1]?'Configured':'Needs setup')+'</small></div>').join('')}catch{$('#system-state').textContent='Server check failed'}}
$('#test-ai').addEventListener('click',async()=>{
 const button=$('#test-ai'),status=$('#ai-test-result');
 button.disabled=true;status.textContent='Testing OpenAI connection…';
 try{
  const result=await api('/api/ai/test',{method:'POST',body:JSON.stringify({})});
  status.textContent='Connected · '+result.model;
  status.className='ok';
 }catch(error){
  status.textContent=error.message;
  status.className='warn';
 }finally{button.disabled=false}
});

async function loadSelfSiteExecutionStatus(){
 const state=$('#self-seo-ready-state'),details=$('#self-seo-ready-details'),note=$('#self-seo-ready-note'),button=$('#self-seo-ready-refresh');
 if(!state||!details||!note)return;
 if(button)button.disabled=true;
 state.textContent='CHECKING…';note.textContent='Checking test-only execution configuration…';
 try{
  const data=await api('/api/admin/seo/self-site/status');
  const result=data.checks||data;
  const checks=[
   ['GitHub repository',result.repositoryConfigured],
   ['Allowed test branch',result.configuredBranchCorrect],
   ['Deployed test branch',result.deployedBranchCorrect],
   ['Test service detected',result.testServiceDetected],
   ['GitHub token present',result.githubTokenConfigured],
   ['Persistent audit storage',result.persistentAuditStorage]
  ];
  details.className='config-grid';
  details.innerHTML=checks.map(([label,ok])=>'<div class="config"><strong>'+esc(label)+'</strong><small class="'+(ok?'ok':'warn')+'">'+(ok?'Ready':'Needs attention')+'</small></div>').join('');
  const ready=Boolean(data.executionReady)&&checks.every(x=>x[1]===true);
  state.textContent=ready?'READY · TEST ONLY':'NOT READY';
  state.className='tag '+(ready?'ok':'warn');
  note.textContent=ready?'All checks passed. No SEO changes have been executed. Production writes remain disabled.':'One or more checks need attention. SEO execution remains paused. Production writes remain disabled.';
 }catch(error){
  details.innerHTML='<div class="empty">Could not retrieve readiness: '+esc(error.message)+'</div>';
  state.textContent='CHECK FAILED';state.className='tag warn';note.textContent='No changes were made.';
 }finally{if(button)button.disabled=false}
}
document.addEventListener('click',e=>{if(e.target&&e.target.id==='self-seo-ready-refresh')loadSelfSiteExecutionStatus();});

function view(name){if(name==='approvals'){refreshContentReviews();} if(name==='agents'){loadAgentWorkerStatus();loadAgentRuns();} if(name==='logs'){refreshLogs();} if(name==='seo'){loadSeoArticleDrafts();loadSelfSiteExecutionStatus();loadSeoAutomationStatus();loadSeoAudits();loadSavedSeoGrowthPlan();refreshSeoApprovalQueue();loadSeoIntegrations();loadSeoReportHistory();} if(name==='client-intake'){loadClientIntakes();} $$('.view').forEach(x=>x.classList.add('hidden'));const target=$('#view-'+name);if(!target){console.error('Unknown workspace view:',name);return;}target.classList.remove('hidden');$$('.nav').forEach(x=>x.classList.toggle('active',x.dataset.view===name));const names={dashboard:'Admin overview',customers:'SEO customers',leads:'Prospect Pipeline',suppliers:'Supplier Partners',opportunities:'Opportunity Finder',content:'Content Studio',agents:'Agent runs & job queue',seo:'SEO Super Agent Command Center','client-intake':'Website & SEO Client Intake',campaigns:'Campaign Planner',revenue:'Revenue & Profit',approvals:'Approval Queue',golf:'Golf Gear Opportunities',commerce:'Billing & checkout',settings:'Settings',logs:'Audit log'};$('#page-title').textContent=names[name]||'Admin overview';window.scrollTo({top:0})}
$$('.nav').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.view)view(b.dataset.view);}));

function collectLogEvents(){
 const out=[];
 const add=(source,rows)=>{(Array.isArray(rows)?rows:[]).forEach((item,index)=>{
  if(!item||typeof item!=='object')return;
  const rawStatus=String(item.status||item.result||item.outcome||item.state||'').toLowerCase();
  const text=String(item.message||item.summary||item.title||item.task||item.name||item.action||item.event||item.type||source+' event');
  const severity=/fail|error|exception|denied|crash/.test(rawStatus+' '+text.toLowerCase())?'error':/warn|pending|attention|retry|blocked/.test(rawStatus+' '+text.toLowerCase())?'warning':/success|complete|completed|sent|published|committed|paid/.test(rawStatus)?'success':'info';
  const timestamp=item.at||item.createdAt||item.startedAt||item.completedAt||item.updatedAt||item.recordedAt||item.date||null;
  const details=JSON.stringify(item,null,2);
  out.push({source,message:text,severity,timestamp,details,id:String(item.id||item.runId||source+'-'+index)});
 });};
 add('Activity',state.activity);
 serverLogs.forEach((item,index)=>out.push({source:'Server requests',message:String(item.message||item.event||'Server event'),severity:item.level||'info',timestamp:item.created_at||item.createdAt||null,details:JSON.stringify(item,null,2),id:String(item.id||'server-'+index)}));
 add('Agent runs',state.agentRuns);
 add('Automation',state.automationRuns);
 add('Agent tasks',state.agentTasks);
 add('AI usage',state.aiUsage);
 add('SEO audits',state.seoAudits);
 ['seoSearchConsoleReports','seoPageSpeedReports','seoCompetitorReports','seoStrategyReports','seoKeywordResearchReports','seoOnPageReports','seoLocalReports'].forEach(key=>add('SEO reports',state[key]));
 return out.sort((a,b)=>new Date(b.timestamp||0)-new Date(a.timestamp||0));
}
function filteredLogEvents(){
 const q=($('#logs-search')?.value||'').trim().toLowerCase(),source=$('#logs-source')?.value||'all',severity=$('#logs-severity')?.value||'all',hours=$('#logs-range')?.value||'all';
 const cutoff=hours==='all'?0:Date.now()-Number(hours)*3600000;
 return collectLogEvents().filter(x=>(source==='all'||x.source===source)&&(severity==='all'||x.severity===severity)&&(!cutoff||!x.timestamp||new Date(x.timestamp).getTime()>=cutoff)&&(!q||(x.message+' '+x.details+' '+x.source).toLowerCase().includes(q)));
}
function renderLogs(){
 const all=collectLogEvents(),rows=filteredLogEvents(),errors=all.filter(x=>x.severity==='error').length,warnings=all.filter(x=>x.severity==='warning').length;
 $('#logs-total').textContent=all.length.toLocaleString();$('#logs-errors').textContent=errors.toLocaleString();$('#logs-warnings').textContent=warnings.toLocaleString();
 $('#logs-latest').textContent=all[0]?.timestamp?new Date(all[0].timestamp).toLocaleString():'—';
 $('#logs-status').textContent='Showing '+rows.length.toLocaleString()+' of '+all.length.toLocaleString()+' recorded events · refreshed '+new Date().toLocaleTimeString();
 $('#logs-list').innerHTML=rows.length?rows.map((x,i)=>'<details class="log-entry"><summary><span class="log-level '+x.severity+'">'+esc(x.severity.toUpperCase())+'</span><span class="log-source">'+esc(x.source)+'</span><span class="log-message">'+esc(x.message)+'</span><time>'+esc(x.timestamp?new Date(x.timestamp).toLocaleString():'Timestamp unavailable')+'</time></summary><pre>'+esc(x.details)+'</pre></details>').join(''):'<div class="empty">No recorded events match these filters.</div>';
}
async function refreshLogs(){
 const status=$('#logs-status'),button=$('#logs-refresh');if(button)button.disabled=true;
 try{const [logData,workspace]=await Promise.all([api('/api/admin/logs?limit=500'),api('/api/state')]);serverLogs=Array.isArray(logData.logs)?logData.logs:[];state=workspace;state.settings=state.settings||{};renderLogs();}
 catch(error){if(status)status.textContent='Could not refresh server logs: '+error.message+' · Workspace events remain available after the page reloads.';renderLogs();}
 finally{if(button)button.disabled=false;}
}
['logs-search','logs-source','logs-severity','logs-range'].forEach(id=>{const el=$('#'+id);if(el)el.addEventListener(id==='logs-search'?'input':'change',renderLogs);});
$('#logs-refresh')?.addEventListener('click',refreshLogs);
$('#logs-export')?.addEventListener('click',()=>{
 const rows=filteredLogEvents(),quote=value=>'"'+String(value??'').replace(/"/g,'""')+'"';
 const csv=[['timestamp','severity','source','message','details'],...rows.map(x=>[x.timestamp||'',x.severity,x.source,x.message,x.details])].map(row=>row.map(quote).join(',')).join('\r\n');
 const blob=new Blob([csv],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='autorevenue-system-logs.csv';a.click();URL.revokeObjectURL(url);
});



async function loadSeoArticleDrafts(){
 const box=$('#seo-article-drafts');if(!box)return;
 try{
  const data=await api('/api/seo/articles/drafts');
  const rows=data.drafts||[];
  box.innerHTML=rows.length?rows.map(d=>{
   const validation=d.validation||{},article=d.article||{};
   const preview=String(article.html||'').replace(/<script\b[\s\S]*?<\/script>/gi,' ').replace(/<style\b[\s\S]*?<\/style>/gi,' ').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
   const check=Object.entries(validation).map(([k,v])=>'<small>'+esc(k.replace(/[A-Z]/g,' x').replace(/_/g,' '))+': '+esc(typeof v==='object'?JSON.stringify(v):v)+'</small>').join(' · ');
   return '<article class="record"><div><strong>'+esc(d.title||d.slug)+'</strong><p>Target query: '+esc(d.target_query||'—')+'</p><small>Status: '+esc(d.status)+' · '+esc(validation.wordCount||0)+' words · '+esc(d.created_at?new Date(d.created_at).toLocaleString():'')+'</small><p>'+esc(article.description||'')+'</p><details><summary>Review article preview and validation</summary><p>'+esc(preview.slice(0,12000))+'</p><small>URL: '+esc(d.published_url||('https://autorevenueai.com/articles/'+d.slug+'.html'))+'</small><p>'+check+'</p><small>Content hash: '+esc(d.content_hash||'')+'</small></details>'+(d.verification?'<p>Live verification: '+esc(JSON.stringify(d.verification))+'</p>':'')+(d.error_message?'<p class="error">'+esc(d.error_message)+'</p>':'')+'</div><div class="record-actions">'+(d.status==='ready_for_approval'?'<button class="mini primary" data-seo-article-publish="'+esc(d.id)+'" type="button">Approve & publish to test</button><button class="mini" data-seo-article-reject="'+esc(d.id)+'" type="button">Reject</button>':'')+(d.status==='published'||d.status==='verification_failed'?'<button class="mini" data-seo-article-verify="'+esc(d.id)+'" type="button">Verify live page</button>':'')+'</div></article>';
  }).join(''):'<div class="empty">No SEO article drafts yet. Refresh Search Console data, then generate a draft.</div>';
 }catch(error){box.innerHTML='<div class="empty">'+esc(error.message)+'</div>';}
}
$('#seo-article-generate')?.addEventListener('click',async()=>{
 const button=$('#seo-article-generate'),status=$('#seo-article-status');
 if(!window.confirm('Generate one new article draft using observed Search Console data? This does not publish anything.'))return;
 button.disabled=true;status.textContent='Researching Search Console opportunities and checking existing pages for overlap…';
 try{const data=await api('/api/seo/articles/drafts',{method:'POST',body:JSON.stringify({})});status.textContent='Draft created. Review the article and validation checks below; nothing has been published.';await loadSeoArticleDrafts();}
 catch(error){status.textContent=error.message;}
 finally{button.disabled=false;}
});
$('#seo-article-refresh')?.addEventListener('click',loadSeoArticleDrafts);
$('#seo-article-drafts')?.addEventListener('click',async event=>{
 const publish=event.target.closest('[data-seo-article-publish]'),reject=event.target.closest('[data-seo-article-reject]'),verify=event.target.closest('[data-seo-article-verify]');
 const status=$('#seo-article-status');
 if(publish){
  if(!window.confirm('Approve this exact article and publish it to the isolated AutoRevenue AI TEST service? This does not publish to production.'))return;
  publish.disabled=true;status.textContent='Publishing approved article and sitemap to the test branch…';
  try{const data=await api('/api/seo/articles/drafts/'+encodeURIComponent(publish.dataset.seoArticlePublish)+'/publish',{method:'POST',body:JSON.stringify({})});status.textContent='Committed to test branch ('+data.published.commitSha+'). Wait for the test deployment, then run live verification.';await loadSeoArticleDrafts();}
  catch(error){status.textContent=error.message;publish.disabled=false;}
 }else if(reject){
  if(!window.confirm('Reject this article draft?'))return;
  reject.disabled=true;try{await api('/api/seo/articles/drafts/'+encodeURIComponent(reject.dataset.seoArticleReject)+'/reject',{method:'POST',body:JSON.stringify({})});status.textContent='Draft rejected.';await loadSeoArticleDrafts();}catch(error){status.textContent=error.message;reject.disabled=false;}
 }else if(verify){
  verify.disabled=true;status.textContent='Checking live HTTP status, canonical, indexability, H1 and sitemap…';
  try{const result=await api('/api/seo/articles/drafts/'+encodeURIComponent(verify.dataset.seoArticleVerify)+'/verify',{method:'POST',body:JSON.stringify({})});status.textContent=(result.ok?'All live checks passed. ':'Live verification failed: ')+JSON.stringify(result.checks);await loadSeoArticleDrafts();}
  catch(error){status.textContent=error.message;verify.disabled=false;}
 }
});


function seoSearchConsoleHost(value){try{const raw=String(value||'').trim();const url=raw.startsWith('sc-domain:')?'https://'+raw.slice(10):raw;return new URL(url).hostname.toLowerCase().replace(/^www\./,'')}catch{return ''}}
async function loadSeoIntegrations(){
 try{
  const data=await api('/api/seo/integrations/status');
  const g=data.searchConsole||{};
  $('#seo-gsc-connection').textContent=g.oauthConnected?'Connected with Google account · Read-only Search Console access · '+(g.siteUrl||'Choose a property below'):g.configured?'Google Search Console authentication configured · '+(g.siteUrl||'Choose a property below'):'Not connected · Configure Google OAuth client credentials in the test Render service, then connect your Google account.';
  $('#seo-google-connect').classList.toggle('hidden',Boolean(g.oauthConnected));
  $('#seo-google-connect').disabled=!g.oauthClientConfigured;
  $('#seo-google-connect-status').textContent=g.oauthConnected?'Google account connected':g.oauthClientConfigured?'Ready to authorize Google':'OAuth client ID and secret still need setup in Render.';
  if(g.oauthConnected){
   await loadSearchConsoleProperties(g.siteUrl||'');
   try{
    const saved=await api('/api/seo/reports');
    const host=seoSearchConsoleHost(g.siteUrl||$('#seo-gsc-property').value);
    const latest=(saved.searchConsole||[]).filter(report=>host&&seoSearchConsoleHost(report.siteUrl)===host).sort((a,b)=>String(b.endDate||'').localeCompare(String(a.endDate||''))||String(b.startDate||'').localeCompare(String(a.startDate||'')))[0];
    if(latest)renderSearchConsole(latest);
    else $('#seo-gsc-result').innerHTML='<div class="empty">Google is connected. No saved Search Console report exists for this property yet. Select the property and fetch a report.</div>';
   }catch(error){$('#seo-gsc-result').innerHTML='<div class="empty">Google is connected, but saved reports could not be loaded: '+esc(error.message)+'</div>'}
  }else $('#seo-gsc-result').innerHTML='<div class="empty">Connect Google Search Console, then fetch a report to view clicks, impressions, CTR and query/page data.</div>';
 }catch(error){$('#seo-gsc-connection').textContent=error.message}
}
async function loadSearchConsoleProperties(preferred=''){
 const button=$('#seo-gsc-load-properties'),select=$('#seo-gsc-property'),status=$('#seo-gsc-property-status');
 if(!button||!select||!status)return;
 button.disabled=true;status.textContent='Loading properties available to this Google account…';
 try{
  const data=await api('/api/seo/search-console/properties');
  const properties=Array.isArray(data.properties)?data.properties:[];
  select.innerHTML='<option value="">Choose a Search Console property</option>'+properties.map(p=>'<option value="'+esc(p.siteUrl)+'">'+esc(p.siteUrl)+' · '+esc(p.permissionLevel)+'</option>').join('');
  const desired=preferred||data.selectedProperty||'';
  if(desired&&properties.some(p=>p.siteUrl===desired))select.value=desired;
  else if(properties.length===1)select.value=properties[0].siteUrl;
  if(!properties.length){
   status.textContent='Google authorization works, but this account has no Search Console properties available. Add this Google account as a user of the Hayspear property, then reload.';
  }else{
   status.textContent='Found '+properties.length+' accessible propert'+(properties.length===1?'y':'ies')+'. Select the exact Hayspear property before fetching a report.';
  }
 }catch(error){
  status.textContent=error.message;
  select.innerHTML='<option value="">Could not load properties</option>';
 }finally{button.disabled=false}
}
$('#seo-gsc-load-properties').addEventListener('click',()=>loadSearchConsoleProperties());
$('#seo-google-connect').addEventListener('click',async()=>{
 const button=$('#seo-google-connect'),status=$('#seo-google-connect-status');
 button.disabled=true;status.textContent='Opening Google authorization…';
 try{const data=await api('/api/seo/google/connect');window.location.assign(data.url)}
 catch(error){status.textContent=error.message;button.disabled=false}
});
function renderSearchConsole(report){
 const pct=(Number(report.ctr||0)*100).toFixed(2)+'%';
 const metrics=[['Clicks',Math.round(report.clicks||0).toLocaleString()],['Impressions',Math.round(report.impressions||0).toLocaleString()],['CTR',pct],['Average position',report.averagePosition==null?'—':Number(report.averagePosition).toFixed(1)]];
 const rows=(report.queryRows||[]).slice(0,10).map(x=>'<div class="record"><div><strong>'+esc(x.query)+'</strong><small>'+esc(x.clicks)+' clicks · '+esc(x.impressions)+' impressions · position '+esc(Number(x.position).toFixed(1))+'</small></div></div>').join('');
 const opportunities=(report.keywordOpportunities||[]).slice(0,12).map(x=>'<div class="record"><div><strong>'+esc(x.query)+'</strong><small>'+esc(x.priorityBand||'Unscored')+' priority · score '+esc(x.priorityScore??'—')+'/80 · '+esc(x.opportunityType)+' · '+esc(x.impressions)+' impressions · '+esc(x.clicks)+' clicks · '+(Number(x.ctr||0)*100).toFixed(2)+'% CTR · avg. position '+Number(x.position||0).toFixed(1)+'</small><p>'+esc(x.recommendedAction)+'</p></div></div>').join('');
 const pages=(report.pageRows||[]).slice(0,8).map(x=>'<div class="record"><div><strong>'+esc(x.page)+'</strong><small>'+esc(x.clicks)+' clicks · '+esc(x.impressions)+' impressions</small></div></div>').join('');
 $('#seo-gsc-result').innerHTML='<div class="metrics">'+metrics.map(x=>'<article class="metric"><span>'+esc(x[0])+'</span><strong>'+esc(x[1])+'</strong></article>').join('')+'</div><p class="muted">'+esc(report.siteUrl)+' · '+esc(report.startDate)+' to '+esc(report.endDate)+'</p><h4>Keyword opportunities · observed Search Console data</h4>'+(opportunities||'<div class="empty">No queries outside the top three with impressions were returned. Fetch a longer date range or check again after more data accumulates.</div>')+'<p class="muted footnote">Priority scores are transparent triage heuristics using impressions, position band and relative CTR within the report; they are not ranking, traffic or revenue forecasts. Average position is aggregated across the selected date range and is not a fixed rank.</p><h4>Top queries</h4>'+(rows||'<div class="empty">No query rows returned.</div>')+'<h4>Top pages</h4>'+(pages||'<div class="empty">No page rows returned.</div>')+'<p class="muted footnote">'+esc(report.note||'')+'</p>';
}
$('#seo-keyword-run').addEventListener('click',async()=>{
 const button=$('#seo-keyword-run'),status=$('#seo-keyword-status'),box=$('#seo-keyword-results');
 const website=$('#seo-keyword-website').value.trim()||$('#seo-target-url').value.trim();
 const seedTerms=$('#seo-keyword-seeds').value.split(',').map(x=>x.trim()).filter(Boolean).slice(0,20);
 button.disabled=true;status.textContent='Discovering free autocomplete ideas and analyzing Search Console and crawl topics…';box.textContent='Building keyword research…';
 try{
  const data=await api('/api/seo/keyword-research',{method:'POST',body:JSON.stringify({website,seedTerms,locationCode:Number($('#seo-keyword-location')?.value||2840),languageCode:$('#seo-keyword-language')?.value||'en'})});
  const r=data.report,e=r.evidence||{},fmt=n=>Number(n||0).toLocaleString();
  const clusters=(r.clusters||[]).map(c=>'<article class="record"><div><strong>'+esc(c.name)+'</strong><small>'+esc(c.intent)+' · '+c.keywords.length+' observed queries · '+fmt(c.totalImpressions)+' impressions · '+fmt(c.totalClicks)+' clicks</small></div></article>').join('');
  const keywords=(r.measuredKeywords||[]).slice(0,30).map(k=>'<article class="record"><div><strong>'+esc(k.query)+'</strong><small>'+esc(k.intent)+' · '+fmt(k.impressions)+' impressions · '+fmt(k.clicks)+' clicks · '+(Number(k.ctr||0)*100).toFixed(2)+'% CTR · average position '+Number(k.averagePosition||0).toFixed(1)+'</small></div></article>').join('');
  const free=(r.freeDiscovery||[]).map(k=>'<article class="record"><div><strong>'+esc(k.query)+'</strong><small>Google autocomplete · seed: '+esc(k.seed)+'</small><p>Discovery idea only; search volume and difficulty are not supplied.</p></div></article>').join('');
  const seeds=(r.seedSuggestions||[]).map(x=>'<article class="record"><div><strong>'+esc(x.query)+'</strong><small>'+esc(x.intent)+' · '+esc(x.status)+'</small><p>'+esc(x.note)+'</p></div></article>').join('');
  const paid=(r.externalKeywords||[]).map(k=>'<article class="record"><div><strong>'+esc(k.query)+'</strong><small>Third-party estimate · '+fmt(k.searchVolume)+' estimated searches/month · CPC '+(k.cpc==null?'Not supplied':'$'+Number(k.cpc).toFixed(2))+'</small></div></article>').join('');
  const limitations=(r.limitations||[]).map(x=>'<li>'+esc(x)+'</li>').join('');
  box.innerHTML='<div class="metrics"><article class="metric"><span>Observed queries</span><strong>'+fmt(e.queryCount)+'</strong></article><article class="metric"><span>Crawled pages</span><strong>'+fmt(e.crawledPages)+'</strong></article><article class="metric"><span>Keyword clusters</span><strong>'+fmt((r.clusters||[]).length)+'</strong></article><article class="metric"><span>Free ideas</span><strong>'+fmt((r.freeDiscovery||[]).length)+'</strong></article></div>'+
   '<p class="muted">'+esc(r.website||'Seed research only')+'</p>'+
   '<h4>Observed Search Console clusters</h4>'+(clusters||'<div class="empty">No Search Console clusters yet.</div>')+
   '<h4>Measured keyword opportunities</h4>'+(keywords||'<div class="empty">No measured queries yet.</div>')+
   '<h4>Free Google autocomplete ideas</h4>'+(free||'<div class="empty">No autocomplete suggestions. Try broader seed terms.</div>')+
   '<h4>Optional paid keyword estimates</h4>'+(paid||'<div class="empty">No paid estimates. Free research remains available.</div>')+
   '<h4>Unvalidated seed topics</h4>'+(seeds||'<p class="muted">No seeds supplied.</p>')+
   '<h4>Evidence limits</h4><ul>'+limitations+'</ul><p class="muted footnote">'+esc(e.metricsNote||'Suggestions are not verified demand metrics.')+'</p>';
  status.textContent='Research complete · free and measured sources are separated.';
 }catch(error){box.textContent=error.message;status.textContent='Research failed.'}
 finally{button.disabled=false}
});

// Customer intake administration
async function loadClientIntakes(){
 try{
  const data=await api('/api/client-intakes');
  const invites=(data.invites||[]).map(x=>'<article class="record"><div><strong>Intake link · '+esc(x.contactName)+'</strong><small>'+esc(x.email)+' · Expires '+new Date(x.expiresAt).toLocaleDateString()+'</small></div></article>').join('');
  const rows=(data.intakes||[]).map(x=>{
   const p=x.profile||{};
   const detail=[p.businessType,p.website,p.primaryGoal,p.serviceAreas].filter(Boolean).map(esc).join(' · ');
   const actions='<button class="mini" data-client-copy="'+esc(x.id)+'">Copy profile summary</button>';
   return '<article class="record"><div><strong>'+esc(p.businessName||'Business')+'</strong><small>'+esc(p.contactName)+' · '+esc(p.email)+' · Submitted '+new Date(x.submittedAt).toLocaleDateString()+'</small><p>'+detail+'</p><p>Services: '+esc(p.servicesProducts)+'</p><p>Target customers: '+esc(p.targetCustomers||'Not provided')+'</p><p>Competitors: '+esc(p.competitors||'Not provided')+'</p><p>Website platform: '+esc(p.cmsPlatform||'Not provided')+'</p><p>Google Analytics: '+esc(p.analyticsAccess||'Not specified')+' · Search Console: '+esc(p.searchConsoleAccess||'Not specified')+' · CMS: '+esc(p.cmsAccess||'Not specified')+'</p></div><div class="record-actions">'+actions+'</div></article>';
  }).join('');
  $('#client-intake-list').innerHTML=(rows||'<div class="empty">No customer submissions yet.</div>')+(invites?'<h4 class="subhead">Open invitations</h4>'+invites:'');
  $$('[data-client-copy]').forEach(b=>b.addEventListener('click',()=>{const x=(data.intakes||[]).find(y=>y.id===b.dataset.clientCopy);if(!x)return;const p=x.profile||{};const summary=Object.entries(p).map(([k,v])=>k+': '+(v||'Not provided')).join('\n');navigator.clipboard?.writeText(summary).then(()=>{b.textContent='Copied';}).catch(()=>{b.textContent='Copy unavailable';});}));
 }catch(e){$('#client-intake-list').textContent=e.message}
}
$('#client-create-invite').addEventListener('click',async()=>{
 const b=$('#client-create-invite'),status=$('#client-invite-status'),out=$('#client-invite-result');
 b.disabled=true;status.textContent='Creating secure customer link…';out.innerHTML='';
 try{
  const result=await api('/api/client-intake/invites',{method:'POST',body:JSON.stringify({contactName:$('#client-invite-name').value,email:$('#client-invite-email').value})});
  out.innerHTML='<article class="record"><div><strong>Secure intake link created</strong><p><a href="'+esc(result.url)+'" target="_blank" rel="noopener">'+esc(result.url)+'</a></p><small>Expires '+new Date(result.expiresAt).toLocaleString()+' · One submission only</small></div><button class="mini" id="client-copy-invite" type="button">Copy link</button></article>';
  $('#client-copy-invite').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(result.url);$('#client-copy-invite').textContent='Copied';}catch{$('#client-copy-invite').textContent='Copy unavailable';}});
  status.textContent='Send this link to the customer. It is private and expires in 30 days.';
  $('#client-invite-name').value='';$('#client-invite-email').value='';await loadClientIntakes();
 }catch(e){status.textContent=e.message}
 finally{b.disabled=false}
});
$('#client-intake-refresh').addEventListener('click',loadClientIntakes);
function renderPageSpeed(report){
 const scores=Object.entries(report.scores||{}).map(([k,v])=>'<article class="metric"><span>'+esc(k.replace(/-/g,' '))+'</span><strong>'+esc(v==null?'—':v+'/100')+'</strong></article>').join('');
 const metrics=Object.entries(report.labMetrics||{}).map(([k,v])=>'<div class="record"><div><strong>'+esc(k.toUpperCase())+'</strong><small>'+esc(v?.displayValue||'Not available')+'</small></div></div>').join('');
 const field=report.fieldData||{};const fieldMetrics=Object.entries(field.metrics||{}).map(([k,v])=>{const unit=k==='cumulative_layout_shift'?'': ' ms';const value=v.p75==null?'Not available':(typeof v.p75==='number'?Number(v.p75).toLocaleString()+unit:v.p75);return '<div class="record"><div><strong>'+esc(k.replaceAll('_',' ').toUpperCase())+' · FIELD P75</strong><small>'+esc(value)+'</small></div></div>'}).join('');
 const opportunities=(report.opportunities||[]).map(x=>'<div class="record"><div><strong>'+esc(x.title)+'</strong><small>'+esc(x.displayValue||x.description||'')+'</small></div></div>').join('');
 $('#seo-pagespeed-result').innerHTML='<div class="metrics">'+scores+'</div><h4>Mobile lab metrics</h4>'+metrics+'<h4>Field Core Web Vitals (Chrome UX Report)</h4>'+(field.available?fieldMetrics:'<p class="muted">'+esc(field.reason||'No field data returned.')+'</p>')+'<p class="muted footnote">'+esc(field.note||'')+'</p><h4>Improvement opportunities</h4>'+(opportunities||'<div class="empty">No Lighthouse opportunities were returned.</div>')+'<p class="muted footnote">'+esc(report.note||'')+'</p><a href="'+esc(report.reportUrl||report.url)+'" target="_blank" rel="noopener">Open tested page</a>';
}
let latestCompetitorReport=null;
function renderCompetitorReport(report){
 latestCompetitorReport=report;
 const cards=[report.yourSite,...(report.competitors||[])].map((x,i)=>'<div class="record"><div><strong>'+(i===0?'Your site · ':'Competitor · ')+esc(x.target)+'</strong><small>'+esc(x.pagesCrawled)+' pages · '+esc(x.issues)+' findings · High '+esc(x.counts?.High||0)+' · Medium '+esc(x.counts?.Medium||0)+' · Low '+esc(x.counts?.Low||0)+'</small><p>'+esc((x.commonIssues||[]).join(', '))+'</p></div></div>').join('');
 const allGaps=report.contentTopicGaps||[];
 const renderGap=x=>{
  const validation=x.searchConsoleValidation||{status:'unvalidated',matchedQueries:[],priorityBand:'Unvalidated'};
  const evidence=(validation.matchedQueries||[]).map(q=>'<li>'+esc(q.query)+' · '+esc(q.impressions)+' impressions · '+esc(q.clicks)+' clicks · '+(Number(q.ctr||0)*100).toFixed(2)+'% CTR · avg. position '+Number(q.position||0).toFixed(1)+'</li>').join('');
  const demand=validation.status==='matched'
   ?'<small><b>Measured Search Console match · '+esc(validation.priorityBand)+' · '+esc(validation.priorityScore)+'/80</b></small><ul>'+evidence+'</ul><small>'+esc(validation.sourceRange||'')+'</small>'
   :'<small><b>Demand not verified</b> · Competitor title/H1 observation only; not proof of keyword demand.</small>';
  return '<div class="record"><div><strong>'+esc(x.topic)+'</strong><small>Observed on '+esc(x.competitor)+'</small>'+demand+'<p><a href="'+esc(x.url)+'" target="_blank" rel="noopener noreferrer">View competitor page</a></p></div></div>';
 };
 const matchedGaps=allGaps.filter(x=>x.searchConsoleValidation?.status==='matched');
 const unvalidatedGaps=allGaps.filter(x=>x.searchConsoleValidation?.status!=='matched');
 const visibleUnvalidated=unvalidatedGaps.slice(0,6);
 const additionalUnvalidated=unvalidatedGaps.slice(6);
 const gaps=matchedGaps.map(renderGap).join('')+
  (unvalidatedGaps.length?'<h5>Unvalidated competitor topics · '+unvalidatedGaps.length+'</h5><p class="muted">These are research leads only. Validate demand before treating them as keyword targets.</p>'+visibleUnvalidated.map(renderGap).join('')+(additionalUnvalidated.length?'<details class="seo-diagnostic-notes"><summary>Show '+additionalUnvalidated.length+' more unvalidated topics</summary>'+additionalUnvalidated.map(renderGap).join('')+'</details>':''):'');
 const button=report.contentTopicGaps?.length?'<div class="button-row"><button id="seo-create-gap-tasks" class="btn primary" type="button">Create approval tasks from topic gaps</button><span id="seo-gap-task-status" class="muted" role="status">Creates research tasks only. Nothing is published.</span></div>':'';
 $('#seo-competitor-result').innerHTML=cards+'<h4>Potential content topic gaps · title/H1 evidence</h4>'+(gaps||'<div class="empty">No distinct competitor title/H1 topics were found in this crawl sample.</div>')+button+'<p class="muted footnote">'+esc(report.searchConsoleValidationAvailable?'Demand matching uses observed queries from the matching Search Console property. Unmatched topics remain unvalidated. ':'No matching Search Console property was available; all topic demand remains unvalidated. ')+esc(report.coverageNote||'')+'</p>';
 const create=$('#seo-create-gap-tasks');
 if(create)create.addEventListener('click',async()=>{
  const status=$('#seo-gap-task-status');create.disabled=true;status.textContent='Creating approval-required research tasks…';
  try{const data=await api('/api/seo/competitors/'+encodeURIComponent(report.id)+'/create-tasks',{method:'POST',body:JSON.stringify({})});status.textContent=data.created+' new approval tasks created from '+data.candidates+' topic gaps. Open Agent Tasks to review them.'}
  catch(error){status.textContent=error.message;create.disabled=false}
 });
}
async function loadSeoReportHistory(){
 try{
  const data=await api('/api/seo/reports');
  const items=[
   ...(data.searchConsole||[]).map(x=>({kind:'Search Console',date:x.fetchedAt,detail:x.siteUrl+' · '+x.clicks+' clicks · '+x.impressions+' impressions'})),
   ...(data.pageSpeed||[]).map(x=>({kind:'PageSpeed mobile',date:x.fetchedAt,detail:x.url+' · Performance '+(x.scores?.performance??'—')+'/100'})),
   ...(data.competitors||[]).map(x=>({kind:'Competitor comparison',date:x.createdAt,detail:x.yourSite?.target+' · '+(x.competitors||[]).length+' competitors'})),
   ...(data.onPage||[]).map(x=>({kind:'On-page SEO review',date:x.createdAt,detail:x.target+' · '+(x.summary?.pagesReviewed||0)+' pages reviewed'})),
   ...(data.local||[]).map(x=>({kind:'Local SEO review',date:x.createdAt,detail:x.target+' · '+(x.findings||[]).length+' recommendations'})),
   ...(data.contentDrafts||[]).map(x=>({kind:'SEO content draft · not published',date:x.createdAt,detail:x.topic+' · '+x.target}))
  ].sort((a,b)=>new Date(b.date)-new Date(a.date)).slice(0,15);
  $('#seo-report-history').innerHTML=items.map(x=>'<div class="record"><div><strong>'+esc(x.kind)+'</strong><p>'+esc(x.detail)+'</p><small>'+esc(new Date(x.date).toLocaleString())+'</small></div></div>').join('')||'<div class="empty">No saved reports yet.</div>';
 }catch(error){$('#seo-report-history').textContent=error.message}
}
$('#seo-gsc-run').addEventListener('click',async()=>{
 const button=$('#seo-gsc-run'),box=$('#seo-gsc-result'),property=$('#seo-gsc-property').value.trim(),days=Number($('#seo-gsc-range').value)||28;
 button.disabled=true;box.textContent='Requesting verified Search Console data…';
 const end=new Date(Date.now()-3*86400000),start=new Date(Date.now()-(days+3)*86400000);
 try{const data=await api('/api/seo/search-console',{method:'POST',body:JSON.stringify({siteUrl:property,startDate:start.toISOString().slice(0,10),endDate:end.toISOString().slice(0,10)})});renderSearchConsole(data.report)}
 catch(error){box.textContent=error.message}
 finally{button.disabled=false}
});
$('#seo-pagespeed-run').addEventListener('click',async()=>{
 const button=$('#seo-pagespeed-run'),box=$('#seo-pagespeed-result'),url=$('#seo-target-url').value.trim();
 if(!url){box.textContent='Enter your website URL in the Technical SEO audit field first.';return}
 button.disabled=true;box.textContent='Running mobile Lighthouse test. This may take up to a minute…';
 try{const data=await api('/api/seo/pagespeed',{method:'POST',body:JSON.stringify({url})});renderPageSpeed(data.report)}
 catch(error){box.textContent=error.message}
 finally{button.disabled=false}
});
$('#seo-competitor-run').addEventListener('click',async()=>{
 const button=$('#seo-competitor-run'),box=$('#seo-competitor-result');
 const target=$('#seo-competitor-target').value.trim(),competitors=['seo-competitor-1','seo-competitor-2','seo-competitor-3'].map(id=>$('#'+id).value.trim()).filter(Boolean);
 if(!target||!competitors.length){box.textContent='Enter your website and at least one competitor URL.';return}
 button.disabled=true;box.textContent='Crawling public pages for a directional comparison…';
 try{const data=await api('/api/seo/competitors',{method:'POST',body:JSON.stringify({target,competitors})});renderCompetitorReport(data.report)}
 catch(error){box.textContent=error.message}
 finally{button.disabled=false}
});
$('#seo-data-tasks').addEventListener('click',async()=>{
 const button=$('#seo-data-tasks'),status=$('#seo-data-task-status');button.disabled=true;status.textContent='Converting observed Google data into prioritized tasks…';
 try{const data=await api('/api/seo/agent/create-data-tasks',{method:'POST',body:JSON.stringify({})});status.textContent=data.created+' new approval tasks created from '+data.candidates+' evidence items. Open Agent Tasks to plan them.'}
 catch(error){status.textContent=error.message}
 finally{button.disabled=false}
});
$('#seo-create-tasks').addEventListener('click',async()=>{
 if(!latestSeoAudit?.id)return;
 const button=$('#seo-create-tasks'),status=$('#seo-task-status');button.disabled=true;status.textContent='Creating approval-required tasks…';
 try{const data=await api('/api/seo/audits/'+encodeURIComponent(latestSeoAudit.id)+'/create-tasks',{method:'POST',body:JSON.stringify({})});status.textContent=data.created+' approval tasks added. Open Agent Tasks to plan them.'}
 catch(error){status.textContent=error.message}
 finally{button.disabled=false}
});

async function loadSeoAutomationStatus(){
 const box=$('#seo-automation-summary');if(!box)return;
 try{const data=await api('/api/seo/automation/status');const rows=Object.entries(data.functions||{}).map(([key,item])=>'<span class="seo-permission-chip"><strong>'+esc(item.name)+'</strong> · '+(item.enabled?'Level '+item.effectiveLevel:'OFF')+'</span>').join('');
 box.innerHTML='<p>Main SEO level: <strong>'+esc(data.parentLevel)+'</strong> · Master switch: <strong>'+(data.masterEnabled?'ON':'PAUSED')+'</strong></p><div class="seo-permission-list">'+rows+'</div><small>'+esc(data.ceilingRule)+'</small>';
 }catch(error){box.textContent='Could not load SEO function permissions: '+error.message}
}
$('#seo-onpage-run').addEventListener('click',async()=>{
 const button=$('#seo-onpage-run'),box=$('#seo-onpage-results');
 if(!latestSeoAudit?.id){box.textContent='Run a technical SEO audit first.';return}
 button.disabled=true;box.textContent='Reviewing on-page signals from the saved crawl…';
 try{const data=await api('/api/seo/on-page/audit',{method:'POST',body:JSON.stringify({auditId:latestSeoAudit.id})}),r=data.report;
 box.innerHTML='<div class="record"><strong>'+esc(r.summary.pagesReviewed)+' pages reviewed · '+esc(r.summary.findings)+' finding groups</strong><p>'+esc(r.scope.coverageNote)+'</p><h5>Findings</h5>'+(r.findings||[]).map(x=>'<div class="item"><strong>'+esc(x.severity)+' · '+esc(x.code)+'</strong><p>'+esc(x.affectedPages)+' sampled pages affected</p></div>').join('')+'<h5>Duplicate titles</h5>'+(r.duplicateTitles||[]).map(x=>'<p>'+esc(x.value)+' · '+esc(x.urls.join(', '))+'</p>').join('')+'<h5>Duplicate descriptions</h5>'+(r.duplicateDescriptions||[]).map(x=>'<p>'+esc(x.value)+' · '+esc(x.urls.join(', '))+'</p>').join('')+'<p class="muted">Saved report · '+esc(r.createdAt)+'</p></div>';
 }catch(error){box.textContent=error.message}finally{button.disabled=false}
});
$('#seo-content-run').addEventListener('click',async()=>{
 const button=$('#seo-content-run'),box=$('#seo-content-results'),topic=$('#seo-content-topic').value.trim(),targetUrl=$('#seo-content-url').value.trim();
 if(!latestSeoAudit?.id){box.textContent='Run a technical SEO audit first.';return}
 if(!topic){box.textContent='Enter a topic or page purpose.';return}
 button.disabled=true;box.textContent='Preparing an evidence-based draft…';
 try{const data=await api('/api/seo/content/draft',{method:'POST',body:JSON.stringify({auditId:latestSeoAudit.id,topic,targetUrl})}),d=data.draft;
 box.innerHTML='<article class="record"><div><strong>Draft · owner review required</strong><h4>'+esc(d.titleTag)+'</h4><p><b>Meta description:</b> '+esc(d.metaDescription)+'</p><p><b>H1:</b> '+esc(d.h1)+'</p><p><b>Search intent hypothesis:</b> '+esc(d.searchIntentHypothesis||'Not supplied')+'</p><h5>Content draft</h5><pre class="seo-content-preview">'+esc(d.draft)+'</pre><h5>Fact checks</h5><ul>'+(d.factChecks||[]).map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul><h5>Internal links</h5><ul>'+(d.internalLinkSuggestions||[]).map(x=>'<li>'+esc(x.anchorText||'Suggested link')+' · '+esc(x.url)+'</li>').join('')+'</ul><p class="muted">Saved draft · not published · no website changes made.</p></div></article>';
 }catch(error){box.textContent=error.message}finally{button.disabled=false}
});
$('#seo-local-run').addEventListener('click',async()=>{
 const button=$('#seo-local-run'),box=$('#seo-local-results');
 if(!latestSeoAudit?.id){box.textContent='Run a technical SEO audit first.';return}
 button.disabled=true;box.textContent='Checking supplied business details and crawl signals…';
 try{const data=await api('/api/seo/local/audit',{method:'POST',body:JSON.stringify({auditId:latestSeoAudit.id,businessName:$('#seo-local-name').value,address:$('#seo-local-address').value,phone:$('#seo-local-phone').value,serviceAreas:$('#seo-local-areas').value.split(',').map(x=>x.trim()).filter(Boolean)})}),r=data.report;
 box.innerHTML='<article class="record"><div><strong>Local SEO review · '+esc(r.summary.findings)+' recommendations</strong><p>'+esc(r.summary.pagesSampled)+' pages sampled · LocalBusiness schema detected on '+esc(r.summary.localBusinessSchemaPages.length)+' pages</p>'+(r.findings||[]).map(x=>'<div class="item"><strong>'+esc(x.priority)+' · '+esc(x.item)+'</strong><p>'+esc(x.evidence)+'</p><p>'+esc(x.action)+'</p></div>').join('')+'<h5>Backlink data</h5><p>'+esc(r.backlinkEvidence.note)+'</p><h5>Business profile data</h5><p>'+esc(r.businessProfileEvidence.note)+'</p><p class="muted">No backlink counts, local rankings or profile ownership were measured.</p></div></article>';
 }catch(error){box.textContent=error.message}finally{button.disabled=false}
});

let latestSeoAudit=null;
$('#seo-build-strategy-report').addEventListener('click',async()=>{
 const button=$('#seo-build-strategy-report'),status=$('#seo-strategy-report-status');if(!latestSeoAudit?.id){status.textContent='Run a technical audit first.';return}
 button.disabled=true;status.textContent='Building scope, findings, implementation, measurement and evidence limitations…';
 try{const data=await api('/api/seo/agent/build-audit-report',{method:'POST',body:JSON.stringify({auditId:latestSeoAudit.id})});renderSeoStrategyReport(data.report);status.textContent='Six-part report saved. All proposed changes remain approval-required.'}
 catch(error){status.textContent=error.message}
 finally{button.disabled=false}
});

function renderIndexingDiagnostics(report){
 if(!report)return '';
 const s=report.summary||{}, urls=report.urls||[], actions=report.prioritizedActions||[];
 const stat=(label,value)=>'<div class="seo-diagnostic-stat"><small>'+esc(label)+'</small><strong>'+esc(value??0)+'</strong></div>';
 const statusText=row=>row.verdict==='PASS'?'Indexed':(/unknown to google/i.test(row.coverageState||'')?'Unknown to Google':row.verdict||'Unavailable');
 return '<section class="seo-diagnostics"><h4>Indexing diagnostic</h4><div class="seo-diagnostic-stats">'+stat('URLs inspected',s.urlsInspected)+stat('Indexed',s.indexed)+stat('Unknown to Google',s.unknownToGoogle)+stat('Excluded / blocked',s.excludedOrBlocked)+stat('Crawl sample',s.sampledPagesCrawled)+stat('Sitemap URLs found',s.sitemapUrlsDiscovered)+'</div><h5>URL-by-URL findings</h5><div class="seo-diagnostic-urls">'+urls.map(row=>'<article class="seo-diagnostic-url"><div><b>'+esc(statusText(row))+'</b><small>'+esc(row.url)+'</small></div><p>Coverage: '+esc(row.coverageState)+' · Robots: '+esc(row.robotsTxtState)+' · Fetch: '+esc(row.pageFetchState)+'</p>'+(row.declaredCanonical?'<p>Declared canonical: '+esc(row.declaredCanonical)+'</p>':'')+(row.googleCanonical?'<p>Google canonical: '+esc(row.googleCanonical)+'</p>':'')+(row.observations||[]).map(note=>'<p>'+esc(note)+'</p>').join('')+(row.metrics?'<small>Search Console · previous '+esc(row.metrics.prior?.clicks||0)+' clicks / '+esc(row.metrics.prior?.impressions||0)+' impressions · current '+esc(row.metrics.current?.clicks||0)+' clicks / '+esc(row.metrics.current?.impressions||0)+' impressions'+(row.metrics.hasSearchConsoleRows?'':' · no page-level rows returned')+'</small>':'')+'</article>').join('')+'</div><h5>Prioritized repair queue</h5>'+(actions.length?actions.map((action,i)=>'<article class="seo-diagnostic-action"><b>'+esc(i+1)+'. '+esc(action.title)+'</b><small>'+esc(action.priority)+' priority</small><p>'+esc(action.rationale)+'</p><p><b>Evidence:</b> '+esc(action.evidence)+'</p><p><b>Recommended verification:</b> '+esc(action.ownerCheck)+'</p><span>Review only · no changes applied</span></article>').join(''):'<p>No high-confidence indexing repair was identified from this sample. Continue monitoring and expand the crawl sample.</p>')+'<details class="seo-diagnostic-notes"><summary>Interpretation and limitations</summary><ul>'+((report.interpretation||[]).map(x=>'<li>'+esc(x)+'</li>').join(''))+'</ul><p>'+esc(report.safety||'Read-only diagnostic.')+'</p></details></section>';
}
async function refreshSeoApprovalQueue(){
 const box=$('#seo-approval-queue');if(!box)return;
 try{
  const data=await api('/api/agent/tasks');
  const tasks=(data.tasks||[]).filter(t=>String(t.type||'').startsWith('seo_')&&t.status!=='Dismissed');
  if(!tasks.length){box.innerHTML='<div class="empty">No SEO approval tasks yet. Build a growth plan to generate evidence-based recommendations.</div>';return;}
  box.innerHTML=tasks.slice(0,20).map(t=>'<article class="record"><div><strong>'+esc(t.title)+'</strong><p>'+esc(t.detail)+'</p><small>'+esc(t.priorityBand)+' priority · '+esc(t.confidence||'Unrated')+' confidence · '+esc(t.status)+'</small>'+
   (t.plan?'<div class="agent-task-plan"><b>Work plan · '+esc(t.plan.timeboxDays)+' days · Budget cap '+money(t.plan.budgetCapUsd)+'</b><p>'+esc(t.plan.objective)+'</p><p>'+esc(t.plan.steps.map(x=>x.step+' — '+x.ownerAction).join(' · '))+'</p></div>':'')+
   '<div class="button-row">'+(t.status!=='Approved'?'<button class="mini" data-seo-task-plan="'+esc(t.id)+'">'+(t.plan?'Rebuild work plan':'Build work plan')+'</button>':'')+
   (t.plan&&t.status!=='Approved'?'<button class="mini primary" data-seo-task-approve="'+esc(t.id)+'">Approve this task</button>':'')+
   (t.status==='Approved'&&!t.executionResult?'<button class="mini primary" data-seo-task-execute="'+esc(t.id)+'">Run approved analysis</button>':'')+(t.ownerApprovedAt&&t.executionResult?.evidence?.operation==='read_only_seo_evidence_review'&&/index|indexed|indexing|search console|measurement baseline|unknown to google|url inspection|coverage/i.test(String(t.title||'')+' '+String(t.detail||''))?'<button class="mini primary" data-seo-task-execute="'+esc(t.id)+'" data-seo-task-upgrade="true">Run verified indexing baseline</button>':'')+(t.status==='Approved'&&!t.executionResult?'<span class="tag">APPROVED · READY</span>':'')+(t.executionResult?'<div class="agent-task-plan"><b>Execution result · '+esc(t.executionResult.status)+'</b><p>Completed '+esc(new Date(t.executionResult.completedAt).toLocaleString())+'</p><p>'+esc(t.executionResult.nextAction)+'</p>'+renderIndexingDiagnostics(t.executionResult.evidence?.diagnostics)+'</div>':'')+(t.executionResult?.evidence?.operation==='read_only_seo_evidence_review'&&!t.stagingProposal&&!/index|indexed|indexing|search console|measurement baseline|unknown to google|url inspection|coverage/i.test(String(t.title||'')+' '+String(t.detail||''))?'<button class="mini primary" data-seo-task-stage="'+esc(t.id)+'">Prepare staging proposal</button>':'')+(t.executionResult?.evidence?.operation==='approved_search_console_indexing_baseline'?'<p class="muted">Indexing verification completed. Review diagnostics before deciding whether a separate staging change is justified.</p>':'')+(t.stagingProposal?'<div class="agent-task-plan"><b>Staging proposal · '+esc(t.stagingProposal.status)+'</b><p>Prepared '+esc(new Date(t.stagingProposal.generatedAt).toLocaleString())+' · '+t.stagingProposal.artifacts.length+' review artifacts · Not applied</p>'+t.stagingProposal.artifacts.map((p,i)=>'<div class="record"><b>'+esc(i+1)+'. '+esc(p.finding)+' · '+esc(p.type)+'</b><p>'+esc(p.change)+'</p>'+(p.afterSnippet?'<pre>'+esc(p.afterSnippet)+'</pre>':'')+(p.observedEvidence?'<p>'+esc(p.observedEvidence)+'</p>':'')+'<small>Target: '+esc(p.targetUrl)+' · Human review required</small></div>').join('')+'<p>'+esc(t.stagingProposal.safety.join(' '))+'</p></div>':'')+
   (t.status!=='Dismissed'?'<button class="mini secondary" data-seo-task-dismiss="'+esc(t.id)+'">Reject / dismiss</button>':'')+
   '</div><small class="muted">Approval authorizes the internal plan only. Publishing, spending, outreach, and website changes still require separate approval.</small></div></article>').join('');
 }catch(error){box.innerHTML='<div class="empty">Could not load approval queue: '+esc(error.message)+'</div>';}
}
$('#seo-approval-queue').addEventListener('click',async e=>{
 const plan=e.target.closest('[data-seo-task-plan]'),approve=e.target.closest('[data-seo-task-approve]'),dismiss=e.target.closest('[data-seo-task-dismiss]'),execute=e.target.closest('[data-seo-task-execute]'),stage=e.target.closest('[data-seo-task-stage]');
 const button=plan||approve||dismiss||execute||stage;if(!button)return;button.disabled=true;
 try{
  if(plan){await api('/api/agent/tasks/'+encodeURIComponent(plan.dataset.seoTaskPlan)+'/plan',{method:'POST',body:JSON.stringify({})});}
  if(execute){await api('/api/agent/tasks/'+encodeURIComponent(execute.dataset.seoTaskExecute)+'/execute',{method:'POST',body:JSON.stringify({upgradeToVerifiedBaseline:execute.dataset.seoTaskUpgrade==='true'})});}
  if(stage){await api('/api/agent/tasks/'+encodeURIComponent(stage.dataset.seoTaskStage)+'/staging-proposal',{method:'POST',body:JSON.stringify({})});}
  if(approve){await api('/api/agent/tasks/'+encodeURIComponent(approve.dataset.seoTaskApprove),{method:'PATCH',body:JSON.stringify({status:'Approved',note:'Approved from SEO Super Agent approval queue.'})});}
  if(dismiss){if(!confirm('Reject and dismiss this SEO recommendation?')){button.disabled=false;return;}await api('/api/agent/tasks/'+encodeURIComponent(dismiss.dataset.seoTaskDismiss),{method:'PATCH',body:JSON.stringify({status:'Dismissed',note:'Rejected from SEO Super Agent approval queue.'})});}
  await refreshSeoApprovalQueue();
  if(typeof refreshPersistentAgentTasks==='function')await refreshPersistentAgentTasks();
 }catch(error){alert(error.message);button.disabled=false;}
});
$('#seo-build-growth-plan').addEventListener('click',async()=>{
 const button=$('#seo-build-growth-plan'),status=$('#seo-growth-plan-status'),box=$('#seo-growth-plan');
 if(!latestSeoAudit?.id){status.textContent='Run a technical audit first.';return}
 button.disabled=true;status.textContent='SEO Super Agent is analyzing crawl evidence, Search Console opportunities and PageSpeed data…';
 try{
  const data=await api('/api/seo/agent/build-growth-plan',{method:'POST',body:JSON.stringify({auditId:latestSeoAudit.id})});
  const r=data.report;
  const escList=(items)=>'<ul>'+((items||[]).map(x=>'<li>'+esc(x)+'</li>').join('')||'<li>None supplied.</li>')+'</ul>';
  box.innerHTML='<article class="record"><div><strong>Executive summary</strong><p>'+esc(r.executiveSummary)+'</p>'+(r.executedFrom?'<small>Generated from '+esc(r.executedFrom.environment)+' deployment · '+esc(r.executedFrom.branch)+' · '+esc(r.executedFrom.service)+'</small>':'')+'<small>'+esc(r.evidenceScope.pagesSampled)+' pages sampled · Search Console: '+(r.evidenceScope.searchConsoleRange?esc(r.evidenceScope.searchConsoleRange.startDate)+' to '+esc(r.evidenceScope.searchConsoleRange.endDate):'not connected for this property')+' · PageSpeed: '+(r.evidenceScope.pageSpeedAvailable?'available':'not available')+'</small></div></article>'+
   '<article class="record"><div><strong>Prioritized action plan · '+r.actions.length+' actions</strong>'+r.actions.map((a,i)=>'<div class="record"><div><b>'+esc(i+1)+'. '+esc(a.title)+'</b><p>'+esc(a.rationale)+'</p><small>'+esc(a.priority)+' priority · '+esc(a.confidence)+' confidence · effort '+esc(a.effort)+' · '+esc(a.category)+'</small>'+(a.implementationStatus&&a.implementationStatus!=='not_detected_in_test_source'?'<p><b>Implementation status:</b> '+esc(a.implementationStatus.replaceAll('_',' '))+'</p>':'')+'<p><b>Evidence:</b> '+esc(a.evidence)+'</p><p><b>URLs:</b> '+esc(a.affectedUrls.join(', ')||'Not established')+'</p><b>Steps</b>'+escList(a.steps)+'<p><b>Validation:</b> '+esc(a.validation)+'</p><p><b>KPI:</b> '+esc(a.kpi)+'</p><small>Approval required before implementation.</small></div></div>').join('')+'</div></article>'+
   '<article class="record"><div><strong>Evidence gaps</strong>'+escList(r.dataGaps)+'</div></article>';
  if(r.generationMode==='rules_based_budget_fallback'){
   const reused=Array.isArray(r.existingTasks)?r.existingTasks:[];
   const dismissed=reused.filter(t=>t.status==='Dismissed').length;
   const visible=reused.length-dismissed;
   status.textContent=r.createdTasks+' new approval-required tasks created; '+visible+' existing tasks reused'+(dismissed?'; '+dismissed+' previously dismissed tasks left dismissed':'')+'. Review the queue below.';
  }else{
   status.textContent=r.createdTasks+' new approval-required tasks created; existing duplicates were not added again. Review the queue below.';
  }
  await refreshSeoApprovalQueue();
  await loadSeoReportHistory();
 }catch(error){
  const message=String(error?.message||'Unknown error');
  status.textContent=message==='Failed to fetch'
   ?'The browser could not reach the test server. Check that the test site is online, then retry. If it happens again, send the time of the attempt so the server trace can be checked.'
   :message;
  console.error('SEO Super Agent growth plan request failed:',error);
 }
 finally{button.disabled=false}
});

function renderSeoStrategyReport(r){
 const box=$('#seo-strategy-report');if(!box)return;
 const list=(items,fn)=>'<ul>'+((items||[]).map(fn).join('')||'<li>None recorded.</li>')+'</ul>';
 box.innerHTML='<article class="record"><div><strong>1. Scope and evidence</strong><p>'+esc(r.target)+' · '+esc(r.scope.pagesSampled)+' pages sampled · '+esc(r.scope.crawlDate||'Crawl date unavailable')+'</p><p>'+esc(r.scope.coverage)+'</p><small>Sources: '+esc((r.scope.sources||[]).join(', '))+'</small></div></article>'+
 '<article class="record"><div><strong>2. Executive findings</strong>'+list(r.executiveFindings,x=>'<li><b>'+esc(x.severity)+' · '+esc(x.code)+'</b>: '+esc(x.evidence)+'</li>')+'</div></article>'+
 '<article class="record"><div><strong>3. Findings and recommended fixes</strong>'+list(r.findings,x=>'<li><b>'+esc(x.severity)+' · '+esc(x.code)+'</b><br>'+esc(x.evidence)+'<br><small>URLs: '+esc((x.urls||[]).join(', ')||'Not specified')+' · Confidence: '+esc(x.confidence)+'</small><br>'+esc(x.recommendedFix)+'</li>')+'</div></article>'+
 '<article class="record"><div><strong>4. Implementation plan</strong>'+list(r.implementationPlan,x=>'<li><b>'+esc(x.order)+'. '+esc(x.task)+'</b><br><small>Owner: '+esc(x.owner)+' · Effort: '+esc(x.effort)+' · Approval required: Yes</small><br>Staging: '+esc(x.stagingTest)+'<br>Rollback: '+esc(x.rollback)+'</li>')+'</div></article>'+
 '<article class="record"><div><strong>5. Measurement plan</strong>'+list(r.measurementPlan,x=>'<li>Baseline: '+esc(x.baseline)+'<br>KPI: '+esc(x.kpi)+'<br>Source/window: '+esc(x.source)+' · '+esc(x.window)+'<br>Recheck: '+esc(x.recheck)+'</li>')+'</div></article>'+
 '<article class="record"><div><strong>6. Unverified items and data needed</strong>'+list(r.unverified.concat(r.scope.limitations||[]),x=>'<li>'+esc(x)+'</li>')+'</div></article>';
}
function renderSeoAudit(audit){
 latestSeoAudit=audit;$('#seo-create-tasks').disabled=false;$('#seo-build-strategy-report').disabled=false;$('#seo-build-growth-plan').disabled=false;
 const counts=audit.counts||{};
 const graph=audit.linkGraph||{};
 const summary=[['Pages crawled',audit.pagesCrawled||0],['Internal links found',graph.internalLinksDiscovered??'—'],['Unique link targets',graph.uniqueInternalTargets??'—'],['Sitemap pages crawled',graph.sitemapPagesCrawled??'—'],['Orphan pages',graph.orphanPages??'—'],['Broken internal links',graph.brokenInternalLinks??'—'],['Uncrawled link targets',graph.uncrawledInternalTargets??'—'],['Fetch errors',graph.fetchErrors??'—'],['High severity',counts.High||0],['Medium severity',counts.Medium||0],['Low severity',counts.Low||0]];
 $('#seo-audit-summary').innerHTML=summary.map(x=>'<article class="metric"><span>'+esc(x[0])+'</span><strong>'+esc(x[1])+'</strong></article>').join('');
 $('#seo-audit-coverage').textContent=audit.coverageNote||'';
 const order={Critical:0,High:1,Medium:2,Low:3};
 const issues=[...(audit.issues||[])].sort((a,b)=>(order[a.severity]??9)-(order[b.severity]??9));
 const urlList=(items)=>{const list=Array.isArray(items)?items.filter(Boolean):[];if(!list.length)return '';const shown=list.slice(0,5).map(url=>'<li><a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(url)+'</a></li>').join('');return '<ul>'+shown+'</ul>'+(list.length>5?'<small>+'+(list.length-5)+' more URL(s)</small>':'')};
 $('#seo-audit-findings').innerHTML=issues.length?issues.map(issue=>'<div class="record"><div><strong>'+esc(issue.severity)+' · '+esc(issue.code)+'</strong><p>'+esc(issue.message)+'</p>'+(issue.url?'<small>Target: <a href="'+esc(issue.url)+'" target="_blank" rel="noopener noreferrer">'+esc(issue.url)+'</a></small>':'')+(issue.affectedUrls?.length?'<p><b>Affected pages ('+issue.affectedUrls.length+')</b>'+urlList(issue.affectedUrls)+'</p>':'')+(issue.sourceUrls?.length?'<p><b>Pages linking to this URL ('+issue.sourceUrls.length+')</b>'+urlList(issue.sourceUrls)+'</p>':'')+'</div></div>').join(''):'<div class="empty">No issues were detected in the pages that were crawled. This does not prove the whole site is issue-free.</div>';
 $('#seo-audit-pages').innerHTML=(audit.pages||[]).map(page=>'<div class="record"><div><strong>HTTP '+esc(page.status)+' · '+esc(page.title||'Untitled page')+'</strong><p>'+esc(page.url)+'</p><small>'+esc(page.issues.length)+' page findings · '+esc(page.internalLinks.length)+' internal links · '+esc(page.imageCount)+' images</small></div></div>').join('')||'<div class="empty">No HTML pages were crawled.</div>';
}
async function loadSavedSeoGrowthPlan(){
 const status=$('#seo-growth-plan-status'),box=$('#seo-growth-plan');if(!status||!box)return;
 try{
  const data=await api('/api/seo/growth-plan'),r=data.report;
  if(!r){if(!box.innerHTML.trim())status.textContent='No saved growth plan found yet. Run an audit and generate one.';return;}
  const escList=items=>'<ul>'+((items||[]).map(x=>'<li>'+esc(x)+'</li>').join('')||'<li>None supplied.</li>')+'</ul>';
  box.innerHTML='<article class="record"><div><strong>Executive summary</strong><p>'+esc(r.executiveSummary)+'</p><small>'+esc(r.evidenceScope?.pagesSampled??'—')+' pages sampled · Search Console: '+(r.evidenceScope?.searchConsoleRange?esc(r.evidenceScope.searchConsoleRange.startDate)+' to '+esc(r.evidenceScope.searchConsoleRange.endDate):'not connected for this property')+' · PageSpeed: '+(r.evidenceScope?.pageSpeedAvailable?'available':'not available')+'</small></div></article>'+
   '<article class="record"><div><strong>Prioritized action plan · '+(r.actions||[]).length+' actions</strong>'+(r.actions||[]).map((a,i)=>'<div class="record"><div><b>'+esc(i+1)+'. '+esc(a.title)+'</b><p>'+esc(a.rationale)+'</p><small>'+esc(a.priority)+' priority · '+esc(a.confidence)+' confidence · effort '+esc(a.effort)+' · '+esc(a.category)+'</small><p><b>Evidence:</b> '+esc(a.evidence)+'</p><p><b>URLs:</b> '+esc((a.affectedUrls||[]).join(', ')||'Not established')+'</p><b>Steps</b>'+escList(a.steps)+'<p><b>Validation:</b> '+esc(a.validation)+'</p><p><b>KPI:</b> '+esc(a.kpi)+'</p><small>Approval required before implementation.</small></div></div>').join('')+'</div></article>'+
   '<article class="record"><div><strong>Evidence gaps</strong>'+escList(r.dataGaps)+'</div></article>';
  status.textContent='Saved growth plan restored · '+(r.actions||[]).length+' recommendations. Existing approval tasks loaded below.';
 }catch(error){status.textContent='Could not load saved growth plan: '+error.message;}
}
async function loadSeoAudits(){
 try{
  const data=await api('/api/seo/audits');
  $('#seo-audit-history').innerHTML=(data.audits||[]).map(audit=>'<div class="record"><div><strong>'+esc(audit.target)+'</strong><p>'+esc(audit.pagesCrawled)+' pages · '+esc(audit.issues.length)+' findings</p><small>'+esc(new Date(audit.startedAt).toLocaleString())+'</small></div><div class="record-actions"><button class="mini" data-seo-audit="'+esc(audit.id)+'">View</button></div></div>').join('')||'<div class="empty">No saved audits yet.</div>';
  if(!latestSeoAudit&&data.audits?.[0])renderSeoAudit(data.audits[0]);
 }catch(error){$('#seo-audit-history').textContent=error.message}
}
$('#run-seo-audit').addEventListener('click',async()=>{
 const button=$('#run-seo-audit'),status=$('#seo-audit-status'),url=$('#seo-target-url').value.trim();
 if(!url){status.textContent='Enter a website URL first.';return}
 button.disabled=true;status.textContent='Crawling public pages and checking technical signals…';
 try{
  const data=await api('/api/seo/audit',{method:'POST',body:JSON.stringify({url})});
  renderSeoAudit(data.audit);await loadSeoAudits();
  status.textContent='Completed · '+data.audit.pagesCrawled+' pages crawled · '+data.audit.issues.length+' findings';
 }catch(error){status.textContent=error.message}
 finally{button.disabled=false}
});
$('#run-seo-agent').addEventListener('click',async()=>{
 const button=$('#run-seo-agent'),auditStatus=$('#seo-audit-status'),planStatus=$('#seo-growth-plan-status'),url=$('#seo-target-url').value.trim();
 if(!url){auditStatus.textContent='Enter a website URL first.';return}
 button.disabled=true;
 auditStatus.textContent='SEO Super Agent: crawling the site and collecting technical evidence…';
 planStatus.textContent='Waiting for the audit to finish…';
 try{
  const auditData=await api('/api/seo/audit',{method:'POST',body:JSON.stringify({url})});
  renderSeoAudit(auditData.audit);await loadSeoAudits();
  auditStatus.textContent='Audit complete · '+auditData.audit.pagesCrawled+' pages · '+auditData.audit.issues.length+' findings';
  planStatus.textContent='SEO Super Agent: prioritizing findings and preparing approval-required work…';
  const planData=await api('/api/seo/agent/build-growth-plan',{method:'POST',body:JSON.stringify({auditId:auditData.audit.id})});
  const r=planData.report;
  const escList=(items)=>'<ul>'+((items||[]).map(x=>'<li>'+esc(x)+'</li>').join('')||'<li>None supplied.</li>')+'</ul>';
  $('#seo-growth-plan').innerHTML='<article class="record"><div><strong>Executive summary</strong><p>'+esc(r.executiveSummary)+'</p><small>'+esc(r.evidenceScope.pagesSampled)+' pages sampled · Search Console: '+(r.evidenceScope.searchConsoleRange?esc(r.evidenceScope.searchConsoleRange.startDate)+' to '+esc(r.evidenceScope.searchConsoleRange.endDate):'not connected for this property')+' · PageSpeed: '+(r.evidenceScope.pageSpeedAvailable?'available':'not available')+'</small></div></article>'+
   '<article class="record"><div><strong>Prioritized action plan · '+r.actions.length+' actions</strong>'+r.actions.map((a,i)=>'<div class="record"><div><b>'+esc(i+1)+'. '+esc(a.title)+'</b><p>'+esc(a.rationale)+'</p><small>'+esc(a.priority)+' priority · '+esc(a.confidence)+' confidence · effort '+esc(a.effort)+' · '+esc(a.category)+'</small><p><b>Evidence:</b> '+esc(a.evidence)+'</p><p><b>URLs:</b> '+esc(a.affectedUrls.join(', ')||'Not established')+'</p><b>Steps</b>'+escList(a.steps)+'<p><b>Validation:</b> '+esc(a.validation)+'</p><p><b>KPI:</b> '+esc(a.kpi)+'</p><small>Approval required before implementation.</small></div></div>').join('')+'</div></article>'+
   '<article class="record"><div><strong>Evidence gaps</strong>'+escList(r.dataGaps)+'</div></article>';
  planStatus.textContent=r.createdTasks+' new approval-required tasks added to Agent Tasks. No website changes, publishing, outreach or spending occurred.';
  await loadSeoReportHistory();
 }catch(error){
  const message=error.message||'SEO Super Agent run failed.';
  planStatus.textContent='Agent stopped: '+message+'. If the audit completed, its findings remain saved for a later planning attempt.';
 }finally{button.disabled=false}
});
$('#seo-audit-history').addEventListener('click',async event=>{
 const button=event.target.closest('[data-seo-audit]');if(!button)return;
 try{const data=await api('/api/seo/audits');const audit=(data.audits||[]).find(item=>item.id===button.dataset.seoAudit);if(audit)renderSeoAudit(audit)}catch(error){$('#seo-audit-status').textContent=error.message}
});

$$('[data-go]').forEach(b=>b.addEventListener('click',()=>view(b.dataset.go)));$('#new-content').onclick=()=>view('content');


function addActivity(message){state.activity.unshift({message,at:new Date().toISOString()});state.activity=state.activity.slice(0,40)}
function record(title,body,status,actions){let buttons=actions.map(a=>'<button class="mini" data-action="'+a[1]+'">'+esc(a[0])+'</button>').join('');const displayBody=String(body||'').replace(/\\n/g,'\n');return '<div class="record"><div><strong>'+esc(title)+'</strong><p>'+esc(displayBody)+'</p><small>'+esc(status||'')+'</small></div><div class="record-actions">'+buttons+'</div></div>'}
function renderDashboardCharts(){
 const revenue=Array.isArray(state.revenue)?state.revenue:[];
 const now=new Date(),months=[];
 for(let offset=5;offset>=0;offset--){
  const d=new Date(now.getFullYear(),now.getMonth()-offset,1);
  const key=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
  months.push({key,label:d.toLocaleDateString('en-US',{month:'short'}),income:0,expense:0});
 }
 for(const entry of revenue){
  const key=String(entry.date||'').slice(0,7),bucket=months.find(m=>m.key===key);
  if(!bucket)continue;
  const amount=Math.max(0,Number(entry.amount)||0);
  if(entry.type==='Income')bucket.income+=amount;
  else if(entry.type==='Expense')bucket.expense+=amount;
 }
 const chart=$('#revenue-chart');
 if(!chart)return;
 const max=Math.max(1,...months.flatMap(m=>[m.income,m.expense]));
 const W=620,H=220,left=48,right=12,top=16,bottom=36,plotH=H-top-bottom;
 const groupW=(W-left-right)/months.length,barW=Math.min(24,groupW*.26);
 const grid=[0,.5,1].map(t=>{
  const y=top+plotH*(1-t),label=max*t>=1000?'$'+(max*t/1000).toFixed(1)+'k':money(max*t);
  return '<line x1="'+left+'" y1="'+y+'" x2="'+(W-right)+'" y2="'+y+'" stroke="#2a3d56" stroke-dasharray="3 5"/><text x="'+(left-8)+'" y="'+(y+4)+'" fill="#8fa3be" font-size="10" text-anchor="end">'+label+'</text>';
 }).join('');
 const bars=months.map((m,i)=>{
  const center=left+groupW*(i+.5),incomeH=m.income/max*plotH,expenseH=m.expense/max*plotH;
  return '<rect x="'+(center-barW-2)+'" y="'+(top+plotH-incomeH)+'" width="'+barW+'" height="'+Math.max(0,incomeH)+'" rx="3" fill="#55c7e8"/><rect x="'+(center+2)+'" y="'+(top+plotH-expenseH)+'" width="'+barW+'" height="'+Math.max(0,expenseH)+'" rx="3" fill="#a78bfa"/><text x="'+center+'" y="'+(H-10)+'" fill="#8fa3be" font-size="11" text-anchor="middle">'+m.label+'</text>';
 }).join('');
 chart.innerHTML='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Monthly income and expenses">'+grid+bars+'</svg>';
}
function render(){
 const income=state.revenue.filter(x=>x.type==='Income').reduce((a,x)=>a+Number(x.amount),0),expense=state.revenue.filter(x=>x.type==='Expense').reduce((a,x)=>a+Number(x.amount),0);
 $('#m-net').textContent=money(income-expense);$('#m-content').textContent=state.content.length;$('#m-ideas').textContent=state.opportunities.length;$('#m-approvals').textContent=state.approvals.filter(x=>x.status==='Pending').length;const digitalOrders=(state.orders||[]).filter(x=>x.paymentStatus==='paid'&&x.deliveryToken);const emailSent=digitalOrders.filter(x=>x.deliveryEmailStatus==='sent').length;const emailNeedsAttention=digitalOrders.length-emailSent;$('#m-email').textContent=emailSent+' / '+digitalOrders.length;$('#m-email-note').textContent=digitalOrders.length?emailNeedsAttention+' need attention':'No paid digital orders yet';

 $('#activity').innerHTML=state.activity.length?state.activity.slice(0,8).map(x=>'<div class="activity-item">'+esc(x.message)+'<small>'+esc(new Date(x.at).toLocaleString())+'</small></div>').join(''):'<div class="empty">Your activity will appear here.</div>';
 $('#idea-list').innerHTML=state.opportunities.map((x,i)=>record(x.title,x.body||x.description||'',x.status||'Saved',[['Build 7-day experiment','build-experiment:'+x.id],['Delete','delete-idea:'+i]])).join('')||'<div class="empty">No saved opportunities yet.</div>';
 $('#experiment-list').innerHTML=(state.experiments||[]).map(x=>record(x.opportunityTitle+' · 7-day experiment',x.plan?.successThreshold||'Validation plan saved.',x.status||'Draft',[['View experiment','view-experiment:'+x.id]])).join('')||'<div class="empty">No validation experiments built yet.</div>';
 $('#asset-list').innerHTML=state.content.map((x,i)=>record(x.title,x.body,x.status||'Draft',[['Request approval','approve-content:'+i],['Delete','delete-content:'+i]])).join('')||'<div class="empty">No saved content assets.</div>';
 $('#campaign-list').innerHTML=state.campaigns.map((x,i)=>{const m=x.metrics||[],sum=k=>m.reduce((a,v)=>a+Number(v[k]||0),0);return record(x.name,x.channel+' · '+(x.goal||'No target')+' · '+x.duration+'\\n'+(x.plan||'')+'\\nSnapshots: '+m.length+' · Clicks: '+sum('clicks')+' · Leads: '+sum('leads')+' · Sales: '+sum('conversions')+' · Spend: '+money(sum('spend'))+' · Attributed revenue: '+money(sum('revenue'))+' · Net: '+money(sum('revenue')-sum('spend')),x.status||'Planned',[['Create content brief','content-from-campaign:'+x.id],['Request approval','approve-campaign:'+i],['Delete','delete-campaign:'+i]])}).join('')||'<div class="empty">No campaign plans yet.</div>';
 const metricSelect=$('#metric-campaign');if(metricSelect){const selected=metricSelect.value;metricSelect.innerHTML='<option value="">Select a campaign</option>'+state.campaigns.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>').join('');metricSelect.value=selected;}
 const summary=$('#campaign-metrics-summary');if(summary){const c=state.campaigns.find(x=>String(x.id)===String(metricSelect?.value));if(c){const m=c.metrics||[],sum=k=>m.reduce((a,v)=>a+Number(v[k]||0),0),imp=sum('impressions'),clicks=sum('clicks'),leads=sum('leads'),sales=sum('conversions'),spend=sum('spend'),rev=sum('revenue');summary.textContent='Snapshots: '+m.length+' · CTR: '+(imp?(clicks/imp*100).toFixed(2):'0.00')+'% · Lead rate: '+(clicks?(leads/clicks*100).toFixed(2):'0.00')+'% · Conversion rate: '+(clicks?(sales/clicks*100).toFixed(2):'0.00')+'% · ROI: '+(spend?((rev-spend)/spend*100).toFixed(1):'—')+'% · Net: '+money(rev-spend)}else summary.textContent='Select a campaign to view its performance summary.'}
 const campaignSpend=state.campaigns.reduce((a,c)=>a+(c.metrics||[]).reduce((n,m)=>n+Number(m.spend||0),0),0),campaignRevenue=state.campaigns.reduce((a,c)=>a+(c.metrics||[]).reduce((n,m)=>n+Number(m.revenue||0),0),0);
 const monthKey=new Date().toISOString().slice(0,7),monthIncome=state.revenue.filter(x=>x.type==='Income'&&String(x.date||'').startsWith(monthKey)).reduce((n,x)=>n+Number(x.amount||0),0),monthExpense=state.revenue.filter(x=>x.type==='Expense'&&String(x.date||'').startsWith(monthKey)).reduce((n,x)=>n+Number(x.amount||0),0),monthNet=monthIncome-monthExpense,goal=Math.max(0,Number(state.settings.monthlyGoal||0)),goalPct=goal?Math.max(0,Math.min(100,monthNet/goal*100)):0;
 $('#month-income').textContent=money(monthIncome);$('#month-expenses').textContent=money(monthExpense);$('#month-net').textContent=money(monthNet);$('#month-goal').textContent=goal?money(goal):'Not set';$('#month-goal-progress').textContent=goal?goalPct.toFixed(1)+'% of monthly net goal':'Set a monthly goal in Settings';$('#month-goal-bar').style.width=goal?goalPct+'%':'0%';
 $('#actual-income').textContent=money(income);$('#actual-expenses').textContent=money(expense);$('#actual-net').textContent=money(income-expense);$('#campaign-attributed').textContent=money(campaignRevenue);$('#campaign-spend').textContent=money(campaignSpend);$('#campaign-net').textContent=money(campaignRevenue-campaignSpend);const golfPipeline=state.golfOpportunities||[];$('#golf-active-count').textContent=golfPipeline.filter(x=>['Eligible','Application drafted','Applied (manual)','Follow-up','Accepted'].includes(x.status)).length;$('#golf-due-count').textContent=golfPipeline.filter(x=>x.nextFollowUp&&x.nextFollowUp<=new Date().toISOString().slice(0,10)&&!['Declined','Received'].includes(x.status)).length;$('#golf-received-count').textContent=golfPipeline.filter(x=>x.status==='Received').length;
 $('#entry-list').innerHTML=state.revenue.slice().reverse().map(x=>record((x.type==='Income'?'+':'−')+money(x.amount)+' · '+x.source,x.date,x.type,[])).join('')||'<div class="empty">No transactions recorded.</div>';
 const stripeList=$('#stripe-transaction-list');if(stripeList&&!stripeList.dataset.loaded)stripeList.innerHTML='<div class="empty">Select Refresh Stripe transactions to load the latest records from Stripe.</div>';
 const golfRows=state.golfOpportunities||[];const golfDue=golfRows.filter(x=>x.nextFollowUp&&x.nextFollowUp<=new Date().toISOString().slice(0,10)&&!['Declined','Received'].includes(x.status));$('#golf-list').innerHTML='<p class="muted">Pipeline: '+golfRows.length+' total · '+golfRows.filter(x=>['Eligible','Application drafted','Applied (manual)','Follow-up'].includes(x.status)).length+' active · '+golfRows.filter(x=>x.status==='Received').length+' received · '+golfDue.length+' follow-ups due. Benefits are not counted as earnings until received.</p>'+golfRows.map((x,i)=>record(x.brand+' · '+x.type,x.equipment+'\\nBenefit: '+(x.benefit||'Not confirmed')+'\\nDeadline: '+(x.deadline||'Not specified')+' · Follow-up: '+(x.nextFollowUp||'Not set')+'\\n'+(x.notes||'')+'\\nProgram: '+(x.url||'')+'\\nSource: '+(x.sourceUrl||'Not recorded')+'\\n'+(x.verificationStatus||'Terms not verified'),'<select class="golf-status" data-golf-status="'+esc(x.id)+'">'+['To research','Eligible','Application drafted','Applied (manual)','Follow-up','Accepted','Declined','Received'].map(v=>'<option'+((x.status||'To research')===v?' selected':'')+'>'+v+'</option>').join('')+'</select>',[['Delete','golf-delete:'+i]])).join('')||'<div class="empty">No golf gear opportunities saved yet.</div>';
 $('#commerce-list').innerHTML=(state.products||[]).map((x,i)=>record(x.name,(x.type==='physical'?'Physical':'Digital')+' · '+(x.billing==='subscription'?'Subscription · '+x.interval:'One-time')+' · '+money(x.amount),x.active?'Active':'Inactive',[['Create test checkout','commerce-checkout:'+x.id]])).join('')||'<div class="empty">No products created yet.</div>';
 $('#commerce-orders').innerHTML=(state.orders||[]).map(order=>{
  const details=(order.customerEmail||'No customer email')+' · '+money(order.amountTotal)+' '+esc(order.currency||'USD')+' · '+(order.mode==='subscription'?'Subscription':'One-time');
  const emailState=order.deliveryEmailStatus||'not sent';
  const emailStatus=order.deliveryToken?' · Email: '+emailState:'';
  const status=(order.paymentStatus||'unknown')+' · Fulfillment: '+(order.fulfillmentStatus||'pending')+emailStatus;
  const emailMeta=order.deliveryToken?'<small class="delivery-email-meta">'+(emailState==='sent'?'Email submitted to Resend'+(order.deliveryEmailSentAt?' · '+esc(new Date(order.deliveryEmailSentAt).toLocaleString()):''):emailState==='failed'?'Email failed · '+esc(order.deliveryEmailError||'No provider details'):'Email has not been sent yet')+'</small>':'';
  const action=order.paymentStatus==='paid'&&order.fulfillmentStatus!=='fulfilled'?[['Mark fulfilled','commerce-fulfill:'+order.id]]:[];
  if(order.deliveryToken&&order.paymentStatus==='paid'&&emailState!=='sent')action.push(['Retry delivery email','commerce-email-retry:'+order.id]);
  const delivery=order.deliveryToken
   ? '<div class="download-row"><a class="btn secondary" href="/download/'+encodeURIComponent(order.deliveryToken)+'" target="_blank" rel="noopener">Download digital product</a><button class="mini" type="button" data-copy-download="'+esc(location.origin+'/download/'+order.deliveryToken)+'">Copy download link</button></div>'
   : '';
  return '<div class="record"><div><strong>'+esc(order.productName||'Stripe order')+'</strong><p>'+details+'</p><small>'+esc(status)+'</small>'+emailMeta+delivery+'</div><div class="record-actions">'+action.map(a=>'<button class="mini" data-action="'+esc(a[1])+'">'+esc(a[0])+'</button>').join('')+'</div></div>';
 }).join('')||'<div class="empty">No Stripe orders received yet. Completed payments will appear here after the webhook is delivered.</div>';
 $('#approval-list').innerHTML=state.approvals.map((x,i)=>record(x.title,x.details||'',x.status,x.status==='Pending'?[['Approve','approve:'+i],['Reject','reject:'+i]]:[])).join('')||'<div class="empty">No approvals waiting.</div>';
 const aiRows=Array.isArray(state.aiUsage)?state.aiUsage:[],today=new Date().toISOString().slice(0,10),month=today.slice(0,7),todayRows=aiRows.filter(x=>String(x.createdAt||'').startsWith(today)),monthRows=aiRows.filter(x=>String(x.createdAt||'').startsWith(month)),tokens=rows=>rows.reduce((n,x)=>n+Number(x.totalTokens||0),0);
 const usageBox=$('#ai-usage-summary');if(usageBox)usageBox.textContent='Today: '+todayRows.length+' requests · '+tokens(todayRows).toLocaleString()+' tokens | This month: '+monthRows.length+' requests · '+tokens(monthRows).toLocaleString()+' tokens.';const costBox=$('#ai-cost-summary');if(costBox){const cost=rows=>rows.reduce((n,x)=>n+Number(x.estimatedCostUsd||0),0);costBox.textContent=aiPricingConfigured?'Estimated API cost · today: '+money(cost(todayRows))+' · this month: '+money(cost(monthRows))+'. Based on the per-million-token rates configured in Render.':'API cost estimates are not enabled yet. Configure OPENAI_INPUT_USD_PER_1M and OPENAI_OUTPUT_USD_PER_1M in Render using the rates for your selected model.';}
 const automation=state.settings.automation||{masterEnabled:true,departments:{"seo":2,"content":3,"social":2,"leads":1,"revenue":3,"email":0}};
 $('#automation-master').checked=automation.masterEnabled!==false;
 $$('.automation-level').forEach(select=>{select.value=String(automation.departments?.[select.dataset.department]??0);});
  const seoFunctions=automation.seoFunctions||{};
  $$('.seo-function-level').forEach(select=>{select.value=String(seoFunctions[select.dataset.seoFunction]??2);});
  const parentSeo=Number(automation.departments?.seo??2);
  const effectiveBox=$('#seo-automation-effective');
  if(effectiveBox)effectiveBox.textContent='Main SEO level: '+parentSeo+'. Each function is limited to the lower of its selected level and '+parentSeo+'.';
 $('#setting-niche').value=state.settings.niche||'';$('#setting-goal').value=state.settings.monthlyGoal??500;$('#setting-autonomy').value=state.settings.autonomy||'approval';$$('.strategy').forEach(c=>c.checked=(state.settings.strategies||[]).includes(c.value));

}
document.addEventListener('click',e=>{
 const button=e.target.closest('button[data-action]');
 if(!button)return;
 const action=button.dataset.action||'';
 // Checkout and order controls have dedicated handlers that call their own APIs.
 if(action.startsWith('commerce-checkout:')||action.startsWith('commerce-fulfill:')||action.startsWith('commerce-email-retry:'))return;
 if(button.dataset.actionRunning==='true')return;
 button.dataset.actionRunning='true';
 Promise.resolve(handleAction(action,button)).catch(error=>alert(error.message||'That action could not be completed.')).finally(()=>{button.dataset.actionRunning='false'});
});
async function handleAction(action,button){const parts=action.split(':'),kind=parts[0],i=Number(parts[1]);
 if(kind==='delete-content'||kind==='approve-content'){
  const draft=state.content[i];
  if(draft)await saveContentChange(kind==='delete-content'?'delete-draft':'request-approval',button,{source:draft});
  return;
 }
 if(kind==='approve'||kind==='reject'){
  const approval=state.approvals[i];
  if(approval)await saveContentChange(kind,button,{source:approval});
  return;
 }
 if(kind==='build-experiment'){
  const button=[...document.querySelectorAll('[data-action]')].find(x=>x.dataset.action===action);
  if(button){button.disabled=true;button.textContent='Building…'}
  try{const result=await api('/api/experiments/build',{method:'POST',body:JSON.stringify({opportunityId:parts.slice(1).join(':')})});await loadState();view('opportunities');const panel=$('#experiment-list');if(panel)panel.scrollIntoView({behavior:'smooth',block:'center'});alert('Seven-day experiment created. Campaign and content drafts were saved. Nothing was published and no customers were contacted.');}
  catch(error){alert(error.message);if(button){button.disabled=false;button.textContent='Build 7-day experiment'}}
  return;
 }
 if(kind==='view-experiment'){const item=(state.experiments||[]).find(x=>String(x.id)===parts.slice(1).join(':'));if(item){const p=item.plan||{};const lines=[p.targetCustomer,p.problem,p.offer,'Pricing hypothesis: '+p.pricingHypothesis,'Success threshold: '+p.successThreshold,'Failure / pivot: '+p.failureOrPivotThreshold,'','7-DAY PLAN',...(p.sevenDayPlan||[]).map(x=>'Day '+x.day+': '+x.task+' | Evidence: '+x.evidenceToCapture),'','COST MODEL',JSON.stringify(p.costModel||{},null,2),'','RISKS',...(p.risks||[]),'','NEXT ACTION',p.nextAction||''];alert(lines.join('\\n'));}return;}
if(kind==='campaign-from-idea'){const idea=state.opportunities.find(x=>String(x.id)===String(parts[1]));if(idea){state.campaigns.unshift({id:Date.now(),name:'Validation: '+idea.title,channel:'Website / blog',goal:'Validate demand for '+idea.offer,duration:(idea.validationDays||14)+' days',plan:'Target customer: '+(idea.customer||'To define')+'\\nProblem: '+(idea.problem||'')+'\\nOffer: '+(idea.offer||'')+'\\nMonetization hypothesis: '+(idea.monetization||'')+'\\nValidation steps: '+(idea.validationSteps||[]).join(' | ')+'\\nMain risk: '+(idea.mainRisk||'')+'\\nAI score: '+(idea.score??'N/A')+'/100; hypothesis only.',status:'Draft · validation required',sourceOpportunityId:idea.id,created:new Date().toISOString()});view('campaigns');}} if(kind==='content-from-campaign'){const campaign=state.campaigns.find(x=>String(x.id)===String(parts[1]));if(campaign){const brief='CAMPAIGN: '+campaign.name+'\\nCHANNEL: '+(campaign.channel||'To decide')+'\\nGOAL: '+(campaign.goal||'')+'\\nAUDIENCE / OFFER / PLAN:\\n'+(campaign.plan||'')+'\\n\\nCreate useful, truthful content that supports this campaign goal. Include a clear call to action, but do not invent product claims, customer results, pricing, or guarantees. Treat this as a draft for human review.';state.content.unshift({id:Date.now(),title:'Content brief: '+campaign.name,type:'Campaign content brief',body:brief,status:'Draft',campaignId:campaign.id,created:new Date().toISOString()});addActivity('Created content brief for '+campaign.name);view('content');}} if(kind==='delete-idea')state.opportunities.splice(i,1);if(kind==='delete-campaign')state.campaigns.splice(i,1);if(kind==='approve-campaign'){const x=state.campaigns[i];state.approvals.unshift({id:Date.now(),title:'Campaign: '+x.name,details:x.plan,status:'Pending',created:new Date().toISOString()})}if(kind==='golf-delete'){state.golfOpportunities.splice(i,1)}if(kind==='golf-applied'){state.golfOpportunities[i].status='Application prepared / submitted manually';state.golfOpportunities[i].updatedAt=new Date().toISOString()}const section = {
 'campaign-from-idea': 'campaigns',
 'content-from-campaign': 'content',
 'delete-idea': 'opportunities',
 'delete-campaign': 'campaigns',
 'approve-campaign': 'approvals',
 'golf-delete': 'golfOpportunities',
 'golf-applied': 'golfOpportunities'
}[kind];
if(section){addActivity(kind.replaceAll('-',' ')+' updated');try{await save(section)}catch(e){alert(e.message)}}}

function renderAgentSnapshot(snapshot,lastRun){
 const counts=snapshot?.counts||{},tasks=Array.isArray(snapshot?.tasks)?snapshot.tasks:[];
 const byUrgency=tasks.slice().sort((x,y)=>(Number(y.priorityScore)||0)-(Number(x.priorityScore)||0));
 const top=byUrgency[0];
 $('#agent-task-count').textContent=Number(counts.tasks||0);
 $('#agent-due-count').textContent='—';
 $('#agent-approval-count').textContent=Number(counts.pendingApprovals||0);
 $('#agent-blocked-count').textContent=Number(counts.failedDeliveries||0);
 $('#agent-queue-count').textContent=tasks.length+' items';
 $('#agent-state').textContent=tasks.length?'ATTENTION REQUIRED':'REVIEW COMPLETE';
 $('#agent-state').className='agent-state '+(tasks.length?'attention':'ready');
 $('#agent-last-run').textContent=lastRun?.created?'Last review · '+new Date(lastRun.created).toLocaleString():'Status refreshed · '+new Date(snapshot?.generatedAt||Date.now()).toLocaleString();
 $('#agent-schedule-status').textContent=snapshot?.scheduledExecution?'Daily review enabled · checks every 15 minutes while service is awake':'Automatic daily review not enabled';
 $('#agent-priority-title').textContent=top?top.title:'No urgent internal tasks found';
 $('#agent-priority-detail').textContent=top?top.detail:'The current review found no delivery issues or pending approvals. Review opportunities to choose a growth experiment.';
 $('#agent-work-queue').innerHTML=byUrgency.length?byUrgency.slice(0,12).map((task,i)=>'<article class="agent-task"><span class="agent-task-rank">'+(i+1)+'</span><div><strong>'+esc(task.title)+'</strong><p>'+esc(task.detail)+'</p><small>'+esc(String(task.type||'review').replaceAll('_',' '))+' · '+esc(task.priorityBand||'Unscored')+' priority ('+(Number(task.priorityScore)||0)+'/100) · Impact: '+esc(task.impact||'To assess')+' · Effort: '+esc(task.effort||'To assess')+' · Risk: '+esc(task.risk||'Review required')+'</small></div></article>').join(''):'<div class="empty">No action items found in this review. Check Opportunity Finder for the next growth experiment.</div>';
}
async function refreshAgentStatus(){
 const result=await api('/api/automation/status');
 renderAgentSnapshot(result,result.lastRun);
 await refreshPersistentAgentTasks();
 return result;
}
async function refreshPersistentAgentTasks(){
 const result=await api('/api/agent/tasks');
 const tasks=result.tasks||[];
 const summary=result.counts||{};
 const target=$('#agent-work-queue');
 if(!target)return;
 target.innerHTML='<div class="agent-queue-summary">'+summary.new+' new · '+summary.inProgress+' in progress · '+summary.blocked+' blocked · '+summary.completed+' completed</div>'+
 (tasks.length?tasks.slice(0,30).map((task,i)=>'<article class="agent-task"><span class="agent-task-rank">'+(i+1)+'</span><div><strong>'+esc(task.title)+'</strong><p>'+esc(task.detail)+'</p><small>'+esc(task.type.replaceAll('_',' '))+' · '+esc(task.priorityBand)+' priority ('+(Number(task.priorityScore)||0)+'/100) · '+esc(task.status)+' · Seen '+Number(task.occurrences||1)+' time(s)</small>'+
 '<div class="button-row"><button class="mini" data-agent-plan="'+esc(task.id)+'">Build work plan</button><button class="mini secondary" data-agent-result="'+esc(task.id)+'">Record result</button>'+
 (task.plan&&task.status!=='Approved'?'<button class="mini" data-agent-task-status="Approved" data-agent-task-id="'+esc(task.id)+'">Approve plan</button>':'')+
 (task.status==='Approved'?'<span class="tag">PLAN APPROVED</span>':'')+
 (task.status!=='In progress'&&task.status!=='Approved'?'<button class="mini" data-agent-task-status="In progress" data-agent-task-id="'+esc(task.id)+'">Start</button>':'')+
 (task.status!=='Blocked'?'<button class="mini secondary" data-agent-task-status="Blocked" data-agent-task-id="'+esc(task.id)+'">Block</button>':'')+
 (task.status!=='Dismissed'?'<button class="mini secondary" data-agent-task-status="Dismissed" data-agent-task-id="'+esc(task.id)+'">Dismiss</button>':'')+'</div>'+
 (task.plan?'<div class="agent-task-plan"><strong>Work plan · '+esc(task.plan.timeboxDays)+' days · Budget cap '+money(task.plan.budgetCapUsd)+'</strong><p>'+esc(task.plan.objective)+'</p><p class="muted">Approving records your decision on this internal plan only. Any step marked approval required still needs separate authorization; no publishing, spending, outreach, or website edits happen automatically.</p><p><b>Success measure:</b> '+esc(task.plan.successMetric)+' · <b>Target:</b> '+esc(task.plan.target)+'</p><ol>'+task.plan.steps.map(step=>'<li>'+esc(step.step)+' — '+esc(step.ownerAction)+' <small>Check: '+esc(step.successCheck)+(step.approvalRequired?' · Approval required':'')+'</small></li>').join('')+'</ol><p><b>Next action:</b> '+esc(task.plan.nextAction)+'</p></div>':'')+
 (task.result?'<small>Recorded result: '+esc(task.result.outcome)+' · '+(task.result.ownerConfirmed?'Owner confirmed complete':'Not marked complete')+'</small>':'')+
 (task.executionLog||[]).slice(0,2).map(log=>'<small>'+esc(log.status||log.event)+' · '+esc(new Date(log.at).toLocaleString())+(log.note?' · '+esc(log.note):'')+'</small>').join('')+'</div></article>').join(''):'<div class="empty">No persistent agent tasks yet. Run an agent review to build the queue.</div>');
}
$('#agent-work-queue').addEventListener('click',async e=>{
 const planButton=e.target.closest('[data-agent-plan]');
 if(planButton){
  planButton.disabled=true;planButton.textContent='Planning…';
  try{await api('/api/agent/tasks/'+encodeURIComponent(planButton.dataset.agentPlan)+'/plan',{method:'POST',body:JSON.stringify({})});await refreshPersistentAgentTasks();}
  catch(error){alert(error.message);planButton.disabled=false;planButton.textContent='Build work plan';}
  return;
 }
 const resultButton=e.target.closest('[data-agent-result]');
 if(resultButton){
  const outcome=prompt('What actually happened? Include the result and evidence.');
  if(!outcome||!outcome.trim())return;
  const actual=prompt('Actual measurement (optional, e.g. 3 registrations, $0 spent):')||'';
  const ownerConfirmed=confirm('Confirm that the planned work is actually complete and the result has been checked? Choose Cancel if it is only partial progress.');
  resultButton.disabled=true;
  try{await api('/api/agent/tasks/'+encodeURIComponent(resultButton.dataset.agentResult)+'/result',{method:'POST',body:JSON.stringify({outcome,actual,ownerConfirmed})});await refreshPersistentAgentTasks();}
  catch(error){alert(error.message);resultButton.disabled=false;}
  return;
 }
 const button=e.target.closest('[data-agent-task-status]');
 if(!button)return;
 button.disabled=true;
 try{await api('/api/agent/tasks/'+encodeURIComponent(button.dataset.agentTaskId),{method:'PATCH',body:JSON.stringify({status:button.dataset.agentTaskStatus})});await refreshPersistentAgentTasks();}
 catch(error){alert(error.message);button.disabled=false;}
});
$('#agent-run-now').addEventListener('click',async()=>{
 const button=$('#agent-run-now'),out=$('#agent-run-result'),stateLabel=$('#agent-state');
 button.disabled=true;button.textContent='Agent reviewing…';stateLabel.textContent='RUNNING REVIEW';stateLabel.className='agent-state running';
 out.classList.remove('hidden');out.textContent='Inspecting workspace records and prioritizing internal tasks…';
 try{
  const result=await api('/api/automation/run-cycle',{method:'POST',body:JSON.stringify({})});
  renderAgentSnapshot(result.snapshot,result.run);
  out.textContent='Review complete. '+Number(result.snapshot?.counts?.tasks||0)+' internal action items identified. No external actions were taken.';
  await loadState();
 }catch(error){stateLabel.textContent='REVIEW FAILED';stateLabel.className='agent-state attention';out.textContent=error.message;}
 finally{button.disabled=false;button.textContent='▶ Run agent now';}
});
$('#agent-refresh').addEventListener('click',async()=>{
 const button=$('#agent-refresh');button.disabled=true;
 try{await refreshAgentStatus();}catch(error){const out=$('#agent-run-result');out.classList.remove('hidden');out.textContent=error.message;}
 finally{button.disabled=false;}
});
$('#run-automation').addEventListener('click',runAutomation);
$('#run-full-cycle').addEventListener('click',async()=>{
 const button=$('#run-full-cycle'),out=$('#automation-result');
 button.disabled=true;out.classList.remove('hidden');out.textContent='Reviewing saved records across all modules…';
 try{
  const result=await api('/api/automation/run-cycle',{method:'POST',body:JSON.stringify({})});
  const counts=result.snapshot&&result.snapshot.counts||{};
  out.textContent='Full-app review completed. '+Number(counts.tasks||0)+' internal action items created. No external messages, paid actions, customer-data sharing or publishing occurred.';
  const modules=result.snapshot&&result.snapshot.modules||{};
  $('#automation-modules').innerHTML=Object.keys(modules).map(key=>'<div class="record"><div><strong>'+esc(key)+'</strong><p>'+esc(modules[key].detail||'')+'</p><small>'+esc(modules[key].status||'ready')+'</small></div></div>').join('');
  const tasks=result.snapshot&&result.snapshot.tasks||[];
  $('#automation-tasks').innerHTML='<div class="panel-head subhead"><h3>Action queue · '+tasks.length+'</h3></div>'+tasks.map(task=>'<div class="record"><div><strong>'+esc(task.title)+'</strong><p>'+esc(task.detail)+'</p></div></div>').join('');
  await loadState();
 }catch(error){out.textContent=error.message;}
 finally{button.disabled=false;}
});
$('#refresh-automation').addEventListener('click',async()=>{
 const button=$('#refresh-automation'),out=$('#automation-result');button.disabled=true;
 try{const result=await api('/api/automation/status');const modules=result.modules||{};$('#automation-modules').innerHTML=Object.keys(modules).map(key=>'<div class="record"><div><strong>'+esc(key)+'</strong><p>'+esc(modules[key].detail||'')+'</p><small>'+esc(modules[key].status||'ready')+'</small></div></div>').join('');out.classList.remove('hidden');out.textContent=result.lastRun?'Last full-app review: '+new Date(result.lastRun.created).toLocaleString():'No full-app review recorded yet.';}
 catch(error){out.classList.remove('hidden');out.textContent=error.message;}
 finally{button.disabled=false;}
});

$('#logout').addEventListener('click',async()=>{try{if(token)await api('/api/logout',{method:'POST'})}catch{}finally{logoutLocal()}});

async function runAutomation(){
 const button=$('#run-automation'), output=$('#automation-result');
 button.disabled=true;button.textContent='Generating plan…';output.classList.remove('hidden');output.textContent='AI is preparing an opportunity, campaign and content draft…';
 try{
  const r=await api('/api/automation/run',{method:'POST',body:JSON.stringify({niche:state.settings.niche,strategies:state.settings.strategies})});
  output.textContent='Created: '+r.created.opportunity+' · '+r.created.campaign+' · '+r.created.content+'\\nNo external actions were taken. Drafts are saved for the next step: '+r.nextStep;
  await loadState();
 }catch(e){output.textContent=e.message}
 finally{button.disabled=false;button.textContent='Generate growth plan'}
}

async function generate(type,prompt,niche,target){target.classList.remove('hidden');target.textContent='Working…';try{const r=await api('/api/generate',{method:'POST',body:JSON.stringify({type,prompt,niche})});target.textContent=r.result;return r.result}catch(e){target.textContent=e.message;return ''}}
$('#generate-ideas').onclick=async()=>{
 const niche=$('#idea-niche').value||state.settings.niche,strategy=$('#idea-strategy').value,focus=$('#idea-prompt').value,target=$('#idea-result');
 target.classList.remove('hidden');target.textContent='Analyzing opportunities and scoring validation potential…';
 const button=$('#generate-ideas');button.disabled=true;
 try{
  const r=await api('/api/opportunities/analyze',{method:'POST',body:JSON.stringify({niche,strategy,focus})});
  target.innerHTML='<p class="muted">'+esc(r.scoring)+'</p>'+r.opportunities.map((o,i)=>'<article class="record"><div><div class="panel-head"><strong>#'+(i+1)+' · '+esc(o.title)+'</strong><span class="tag">Score '+o.score+'/100</span></div><p><b>Customer:</b> '+esc(o.customer)+'</p><p><b>Problem:</b> '+esc(o.problem)+'</p><p><b>Offer:</b> '+esc(o.offer)+'</p><p><b>Monetization:</b> '+esc(o.monetization)+'</p><p><b>Estimated startup cost:</b> '+money(o.startupCostLow)+'–'+money(o.startupCostHigh)+' · <b>Validation:</b> '+o.validationDays+' days</p><p><b>Time to first sale (planning range):</b> '+(o.timeToFirstSaleDaysLow||14)+'–'+(o.timeToFirstSaleDaysHigh||45)+' days</p><p><b>Confidence:</b> '+esc(o.confidence||'low')+' · '+esc(o.confidenceReason||'Validate before investing.')+'</p><p><b>Score breakdown (1–5):</b> Pain '+(o.scores?.pain||'—')+' · Customer clarity '+(o.scores?.customerClarity||'—')+' · Margin potential '+(o.scores?.marginPotential||'—')+' · Execution ease '+(o.scores?.executionEase||'—')+' · Validation ease '+(o.scores?.validationEase||'—')+' · Competition risk '+(o.scores?.competitionRisk||'—')+'</p><p><b>Unit economics to verify:</b></p><ul>'+(o.unitEconomicsToVerify||[]).map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul><p><b>Assumptions:</b></p><ul>'+(o.assumptions||[]).map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul><p><b>Main risk:</b> '+esc(o.mainRisk)+'</p><p><b>Validation steps:</b></p><ol>'+o.validationSteps.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ol><small>'+esc(o.scoreBasis)+' · No sales or profit forecast until actual unit economics are entered.</small><div class="button-row"><button class="btn secondary" data-action="campaign-from-idea:'+esc(o.id)+'">Build validation campaign</button></div></div></article>').join('');
  await loadState();
 }catch(e){target.textContent=e.message}
 finally{button.disabled=false;button.textContent='Generate shortlist'}
};
let reviewChanges = 0;
async function refreshContentReviews() {
 const revision = reviewChanges;
 try {
  const data = await api('/api/admin/content/reviews');
  if (revision !== reviewChanges) return;
  state.approvals = data.approvals;
  rememberWorkspaceSection('approvals');
  render();
 } catch (error) {
  $('#approval-action-status').textContent = error.message;
 }
}

const contentRequestIds = new WeakMap();

async function saveContentChange(action, button, { source, draft } = {}) {
 const decision = action === 'approve' || action === 'reject';
 const status = $(decision ? '#approval-action-status' : '#content-action-status');
 const payload = { action };
 if (source) payload.target = source.id == null ? { legacy: source } : { id: source.id };
 if (draft) payload.draft = draft;
 if (action === 'save-draft' || action === 'request-approval') {
  if (!contentRequestIds.has(button)) contentRequestIds.set(button, crypto.randomUUID());
  payload.requestId = contentRequestIds.get(button);
 }

 button.disabled = true;
 status.textContent = 'Saving…';
 try {
  const result = await api('/api/admin/content/actions', { method: 'POST', body: JSON.stringify(payload) });
  if (action === 'delete-draft') {
   state.content = state.content.filter(item => source.id == null ? item !== source : String(item.id) !== String(source.id));
  } else if (decision) {
   state.approvals = state.approvals.map(item => (source.id == null ? item === source : String(item.id) === String(source.id)) ? result.record : item);
  } else {
   const list = action === 'save-draft' ? state.content : state.approvals;
   if (!list.some(record => record.id === result.record.id)) list.unshift(result.record);
  }
  const collection = action === 'delete-draft' || action === 'save-draft' ? 'content' : 'approvals';
  if (collection === 'approvals') reviewChanges++;
  rememberWorkspaceSection(collection);
  if (result.activity) state.activity = [result.activity, ...state.activity].slice(0, 100);
  render();
  contentRequestIds.delete(button);
  status.textContent = result.activity?.message || 'Change already saved.';
  return true;
 } catch (error) {
  status.textContent = error.message || 'Could not save this change. Try again.';
  status.scrollIntoView({ block: 'nearest' });
  return false;
 } finally {
  button.disabled = false;
 }
}

function currentContentDraft() {
 const type = $('#asset-type').value;
 return { title: $('#asset-prompt').value || type, type, body: generatedAsset };
}

$('#generate-asset').onclick = async () => {
 const generateButton = $('#generate-asset');
 const saveButton = $('#save-asset');
 const approvalButton = $('#send-approval');
 const prompt = 'Create a ready-to-edit ' + $('#asset-type').value + '. Topic: ' + $('#asset-prompt').value +
  '. Audience/niche: ' + ($('#asset-niche').value || state.settings.niche) +
  '. Include a clear value proposition and ethical call to action. Avoid unsupported claims.';
 generateButton.disabled = true;
 saveButton.classList.add('hidden');
 approvalButton.classList.add('hidden');
 $('#content-action-status').textContent = '';
 try {
  generatedAsset = await generate('content asset', prompt, $('#asset-niche').value, $('#asset-result'));
  if (generatedAsset) {
   contentRequestIds.delete(saveButton);
   contentRequestIds.delete(approvalButton);
   saveButton.classList.remove('hidden');
   approvalButton.classList.remove('hidden');
  }
 } finally {
  generateButton.disabled = false;
 }
};
$('#save-asset').onclick = async event => {
 if (await saveContentChange('save-draft', event.currentTarget, { draft: currentContentDraft() })) {
  $('#save-asset').classList.add('hidden');
  $('#send-approval').classList.add('hidden');
 }
};
$('#send-approval').onclick = async event => {
 if (await saveContentChange('request-approval', event.currentTarget, { draft: currentContentDraft() })) {
  $('#send-approval').classList.add('hidden');
 }
};
$('#golf-list').addEventListener('change',async e=>{const select=e.target.closest('[data-golf-status]');if(!select)return;const item=(state.golfOpportunities||[]).find(x=>String(x.id)===String(select.dataset.golfStatus));if(!item)return;item.status=select.value;item.updatedAt=new Date().toISOString();addActivity('Updated golf opportunity status: '+item.brand+' · '+item.status);try{await save('golfOpportunities')}catch(err){alert(err.message)}});
$('#golf-add').onclick=async()=>{
 const brand=$('#golf-brand').value.trim(),equipment=$('#golf-equipment').value.trim();if(!brand)return alert('Enter a brand or opportunity name.');
 state.golfOpportunities=Array.isArray(state.golfOpportunities)?state.golfOpportunities:[];
 state.golfOpportunities.unshift({id:Date.now(),brand,type:$('#golf-type').value,equipment,url:$('#golf-url').value.trim(),sourceUrl:$('#golf-source').value.trim(),benefit:$('#golf-benefit').value.trim(),deadline:$('#golf-deadline').value||'',nextFollowUp:$('#golf-followup').value||'',notes:$('#golf-notes').value.trim(),verificationStatus:'Unverified — confirm on official program page',status:'To research',created:new Date().toISOString()});
 addActivity('Saved golf gear opportunity: '+brand);
 try{await save('golfOpportunities')}catch(error){alert(error.message);return}
 ['golf-brand','golf-equipment','golf-url','golf-source','golf-benefit','golf-deadline','golf-followup','golf-notes'].forEach(id=>$('#'+id).value='');
};
$('#golf-generate').onclick=async()=>{
 const brand=$('#golf-brand').value.trim()||'the selected golf equipment program',equipment=$('#golf-equipment').value.trim()||'golf equipment';
 const prompt='Draft a truthful, personalized application or product-testing pitch to '+brand+'. Equipment of interest: '+equipment+'. Playing level: '+$('#golf-level').value+'. Review/content experience: '+$('#golf-experience').value+'. Why I am a good fit: '+$('#golf-pitch-notes').value+'. Ask about eligibility and terms. Do not invent followers, handicap, prior endorsements, results, or credentials. Keep it concise and disclose that any review would be honest and independent.';
 generatedGolfPitch=await generate('golf product testing / ambassador application',prompt,'Golf equipment product testing',$('#golf-pitch-result'));if(generatedGolfPitch)$('#golf-save-pitch').classList.remove('hidden');
};
$('#golf-save-pitch').onclick=async()=>{
 state.content.unshift({id:Date.now(),title:'Golf equipment application pitch',type:'Application draft',body:generatedGolfPitch,status:'Draft · not submitted',created:new Date().toISOString()});
 addActivity('Saved golf equipment application draft');
 try{await save('content')}catch(error){alert(error.message);return}
 $('#golf-save-pitch').classList.add('hidden');
};
$('#save-campaign-metrics').onclick=async()=>{
 const id=$('#metric-campaign').value,c=state.campaigns.find(x=>String(x.id)===String(id));
 if(!c)return alert('Select a campaign first.');
 const fields=['impressions','clicks','leads','conversions','spend','revenue'];
 const metric={id:Date.now(),date:$('#metric-date').value||new Date().toISOString().slice(0,10),notes:$('#metric-notes').value.trim()};
 for(const key of fields){const value=Number($('#metric-'+key).value||0);if(!Number.isFinite(value)||value<0)return alert('Enter non-negative numbers for campaign metrics.');metric[key]=value;}
 if(metric.clicks>metric.impressions&&metric.impressions>0)return alert('Clicks cannot exceed impressions in one reporting snapshot.');
 if(metric.leads>metric.clicks&&metric.clicks>0)return alert('Leads cannot exceed clicks in one reporting snapshot.');
 if(metric.conversions>metric.clicks&&metric.clicks>0)return alert('Conversions cannot exceed clicks in one reporting snapshot.');
 c.metrics=Array.isArray(c.metrics)?c.metrics:[];c.metrics.push(metric);addActivity('Recorded campaign performance for '+c.name);
 try{await save('campaigns');['impressions','clicks','leads','conversions','spend','revenue','notes'].forEach(k=>$('#metric-'+k).value='');}catch(e){alert(e.message)}
};
$('#metric-campaign').addEventListener('change',()=>render());

$('#refresh-stripe-transactions').addEventListener('click',async()=>{
 const button=$('#refresh-stripe-transactions'),status=$('#stripe-transaction-status'),summary=$('#stripe-balance-summary'),list=$('#stripe-transaction-list');
 button.disabled=true;status.textContent='Loading read-only Stripe test data…';list.innerHTML='<div class="empty">Fetching payments, refunds, fees and payouts…</div>';
 try{
  const data=await api('/api/stripe/transactions');
  const totals=data.transactions.reduce((a,t)=>{if(['charge','payment'].includes(t.type)&&t.amount>0)a.gross+=t.amount;if(t.type==='refund')a.refunds+=Math.abs(t.amount);a.fees+=t.fee;a.net+=t.net;return a;},{gross:0,refunds:0,fees:0,net:0});
  const cards=[
   ['Available balance',(data.balance.available||[]).map(x=>money(x.amount)+' '+x.currency).join(' · ')||'—'],
   ['Pending balance',(data.balance.pending||[]).map(x=>money(x.amount)+' '+x.currency).join(' · ')||'—'],
   ['Gross charges',money(totals.gross)],['Refunds',money(totals.refunds)],
   ['Processing fees',money(totals.fees)],['Net balance activity',money(totals.net)]
  ];
  summary.innerHTML=cards.map(x=>'<div class="metric"><span>'+esc(x[0])+'</span><strong>'+esc(x[1])+'</strong></div>').join('');
  const rows=(data.transactions||[]).map(t=>{
   const date=new Date(t.created*1000).toLocaleString(),sign=t.amount<0?'−':'+';
   const detail=[t.description,t.customerEmail,t.sourceId].filter(Boolean).join(' · ');
   return '<div class="record"><div><strong>'+esc(t.type.replaceAll('_',' '))+' · '+esc(t.currency)+' '+esc(money(Math.abs(t.amount)))+'</strong><p>'+esc(detail||'Stripe balance transaction')+'</p><small>'+esc(date)+' · '+esc(t.status)+' · Fee '+esc(money(t.fee))+' · Net '+esc(money(t.net))+(t.refunded!==null?' · Refunded '+esc(money(t.refunded)):'')+'</small></div></div>';
  });
  const payoutRows=(data.payouts||[]).map(p=>'<div class="record"><div><strong>Payout · '+esc(p.currency)+' '+esc(money(p.amount))+'</strong><p>'+esc(p.id)+' · '+esc(p.method||'')+'</p><small>'+esc(p.status)+' · Created '+esc(new Date(p.created*1000).toLocaleString())+(p.arrivalDate?' · Expected '+esc(new Date(p.arrivalDate*1000).toLocaleDateString()):'')+'</small></div></div>');
  list.innerHTML='<p class="muted">Latest '+data.transactions.length+' balance transactions'+(data.hasMoreTransactions?' · More older transactions are available in Stripe':'')+'</p>'+(rows.join('')||'<div class="empty">No balance transactions found in this Stripe test account.</div>')+'<div class="panel-head subhead"><h3>Recent payouts</h3></div>'+(payoutRows.join('')||'<div class="empty">No payouts found.</div>');
  const rec=data.reconciliation||{},fmtTotals=totals=>Object.entries(totals||{}).map(([currency,amount])=>money(amount)+' '+currency).join(' · ')||'—';
  const recRows=[
   ['Paid app orders',String(rec.paidOrderCount||0)],
   ['Matched to Stripe',String(rec.matchedOrderCount||0)],
   ['Unmatched paid orders',String(rec.unmatchedPaidOrderCount||0)],
   ['Unmatched Stripe payments',String(rec.unmatchedStripePaymentCount||0)],
   ['Paid order totals',fmtTotals(rec.paidOrderTotals)],
   ['Completed payouts',String(rec.paidPayoutCount||0)+' · '+fmtTotals(rec.paidPayoutTotals)],
   ['Pending / in-transit payouts',String(rec.pendingPayoutCount||0)+' · '+fmtTotals(rec.pendingPayoutTotals)],
   ['Failed / canceled payouts',String(rec.failedPayoutCount||0)]
  ];
  const recBox=$('#stripe-reconciliation');
  if(recBox)recBox.innerHTML='<div class="form-grid">'+recRows.map(x=>'<div class="metric"><span>'+esc(x[0])+'</span><strong>'+esc(x[1])+'</strong></div>').join('')+'</div><p class="muted">'+esc(rec.note||'Payouts are transfers, not new revenue.')+'</p>'+(rec.unmatchedPaidOrders?.length?'<p><strong>Paid orders needing a match:</strong></p>'+rec.unmatchedPaidOrders.map(o=>'<p>'+esc(o.productName)+' · '+esc(money(o.amount)+' '+o.currency)+' · '+esc(o.id)+'</p>').join(''):'');
  list.dataset.loaded='true';status.textContent='Updated '+new Date(data.fetchedAt).toLocaleString()+' · Stripe test mode';
 }catch(error){status.textContent=error.message;list.innerHTML='<div class="empty">'+esc(error.message)+'</div>'}
 finally{button.disabled=false}
});
$('#run-optimization').addEventListener('click',async()=>{
 const button=$('#run-optimization'),out=$('#optimization-result');
 button.disabled=true;out.classList.remove('hidden');out.textContent='Analyzing actual ledger entries, campaign performance and saved opportunities…';
 try{
  const result=await api('/api/optimization/analyze',{method:'POST',body:JSON.stringify({})}),report=result.report;
  const clean = value => String(value ?? '').replace(/&#91;/g,'[').replace(/&#93;/g,']').replace(/&amp;/g,'&');
  const lines=[clean(report.summary),'','RECOMMENDATIONS',...report.recommendations.map((r,i)=>(i+1)+'. ['+clean(r.priority)+'] '+clean(r.action)+'\n   Why: '+clean(r.reason)+'\n   Measure: '+clean(r.metric)+'\n   Effort: '+clean(r.effort)+' · Confidence: '+clean(r.confidence)+(r.requiresApproval?' · Owner approval required':''))];
  if(report.dataGaps?.length)lines.push('','DATA GAPS',...report.dataGaps.map(x=>'• '+clean(x)));
  out.textContent=lines.join('\n');
  await loadState();
 }catch(error){out.textContent=error.message}
 finally{button.disabled=false;button.textContent='Analyze revenue and recommend next steps'}
});

$('#add-campaign').onclick=async()=>{const name=$('#campaign-name').value.trim();if(!name)return alert('Enter a campaign name.');state.campaigns.unshift({id:Date.now(),name,channel:$('#campaign-channel').value,goal:$('#campaign-goal').value,duration:$('#campaign-duration').value,plan:$('#campaign-plan').value,status:'Planned',created:new Date().toISOString()});addActivity('Created campaign plan: '+name);try{await save('campaigns')}catch(error){alert(error.message);return}$('#campaign-name').value='';$('#campaign-goal').value='';$('#campaign-plan').value=''};
$('#add-entry').onclick=async()=>{const amount=Number($('#entry-amount').value);if(!Number.isFinite(amount)||amount<=0)return alert('Enter an amount greater than zero.');state.revenue.push({id:Date.now(),type:$('#entry-type').value,amount,source:$('#entry-source').value||'Unspecified',date:$('#entry-date').value||new Date().toISOString().slice(0,10)});addActivity('Recorded '+$('#entry-type').value.toLowerCase()+' of '+money(amount));try{await save('revenue')}catch(error){alert(error.message);return}$('#entry-amount').value='';$('#entry-source').value=''};
$('#save-settings').onclick=async()=>{const button=$('#save-settings'),status=$('#automation-status');button.disabled=true;button.textContent='Saving…';status.textContent='Saving your settings to the server…';status.className='muted';try{state.settings={...state.settings,automation:{masterEnabled:$('#automation-master').checked,departments:Object.fromEntries([...$$('.automation-level')].map(select=>[select.dataset.department,Number(select.value)])),seoFunctions:Object.fromEntries([...$$('.seo-function-level')].map(select=>[select.dataset.seoFunction,Number(select.value)]))},niche:$('#setting-niche').value,monthlyGoal:Number($('#setting-goal').value)||0,autonomy:$('#setting-autonomy').value,strategies:[...$$('.strategy:checked')].map(x=>x.value)};await api('/api/settings',{method:'PUT',body:JSON.stringify(state.settings)});status.textContent='Saved successfully. Your settings are stored.';status.className='ok'}catch(error){status.textContent='Save failed: '+(error.message||'Unknown error')+'. Your changes may not have been saved.';status.className='warn'}finally{button.disabled=false;button.textContent='Save settings'}};
async function start(){if(!token){showLogin();return}try{showApp();await loadState();try{await refreshAgentStatus()}catch(agentError){console.warn('Agent status refresh failed:',agentError.message)}}catch{showLogin()}}start();

$('#commerce-create').onclick=async()=>{
 const name=$('#commerce-name').value.trim(),amount=Number($('#commerce-price').value),type=$('#commerce-type').value,billing=$('#commerce-billing').value,deliveryContent=$('#commerce-delivery-content').value.trim();
 if(!name||!Number.isFinite(amount)||amount<=0)return alert('Enter a product name and a valid price.');
 if(type==='physical'&&billing==='subscription')return alert('Recurring physical-product orders are not enabled. Choose one-time purchase.');if(type==='digital'&&!deliveryContent)return alert('Add the digital content customers will receive after payment.');
 const button=$('#commerce-create'),out=$('#commerce-result');button.disabled=true;out.classList.remove('hidden');out.textContent='Saving product…';
 try{const r=await api('/api/commerce/products',{method:'POST',body:JSON.stringify({name,description:$('#commerce-description').value,deliveryContent,type,billing,amount,interval:$('#commerce-interval').value})});state.products=state.products||[];state.products.unshift(r.product);addActivity('Created product: '+name);await save();out.textContent='Product saved. Create a test checkout when Stripe test credentials are configured.';$('#commerce-name').value='';$('#commerce-description').value='';$('#commerce-delivery-content').value='';$('#commerce-price').value='';}
 catch(e){out.textContent=e.message}finally{button.disabled=false}
};
$('#commerce-orders').addEventListener('click',async e=>{
 const retry=e.target.closest('[data-action^="commerce-email-retry:"]');
 if(retry){const orderId=retry.dataset.action.slice('commerce-email-retry:'.length);retry.disabled=true;retry.textContent='Sending…';try{const r=await api('/api/commerce/orders/'+encodeURIComponent(orderId)+'/resend-email',{method:'POST'});const i=state.orders.findIndex(x=>x.id===orderId||x.checkoutSessionId===orderId);if(i>=0)state.orders[i]=r.order;addActivity('Digital delivery email sent for '+(r.order.productName||'order'));render();}catch(err){alert(err.message);retry.disabled=false;retry.textContent='Retry delivery email';}return;}
 const button=e.target.closest('[data-action^="commerce-fulfill:"]');if(!button)return;
 const orderId=button.dataset.action.slice('commerce-fulfill:'.length);button.disabled=true;
 try{const r=await api('/api/commerce/orders/'+encodeURIComponent(orderId)+'/fulfill',{method:'POST'});state.orders=state.orders||[];const i=state.orders.findIndex(x=>x.id===orderId||x.checkoutSessionId===orderId);if(i>=0)state.orders[i]=r.order;addActivity('Marked Stripe order fulfilled');await save();}
 catch(err){alert(err.message);button.disabled=false}
});
$('#commerce-list').addEventListener('click',async e=>{
 const button=e.target.closest('[data-action^="commerce-checkout:"]');if(!button)return;
 const productId=button.dataset.action.split(':')[1],email=$('#commerce-email').value.trim();
 button.disabled=true;const out=$('#commerce-result');out.classList.remove('hidden');out.textContent='Creating Stripe test checkout…';
 try{const r=await api('/api/commerce/checkout',{method:'POST',body:JSON.stringify({productId,email})});out.textContent='Stripe test checkout is ready. Opening secure checkout…';window.location.href=r.url;}
 catch(err){out.textContent=err.message;button.disabled=false}
});


$('#export-backup').addEventListener('click', async () => {
 const button = $('#export-backup'), status = $('#backup-result');
 button.disabled = true; status.textContent = 'Preparing secure workspace backup…';
 try {
  const response = await fetch('/api/state/export', { headers: { Authorization: 'Bearer ' + token } });
  if (response.status === 401) { logoutLocal(); throw new Error('Session expired. Sign in again.'); }
  if (!response.ok) {
   const problem = await response.json().catch(() => ({}));
   throw new Error(problem.error || 'Backup download failed.');
  }
  const blob = await response.blob(), url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = 'autorevenue-ai-backup-' + new Date().toISOString().slice(0,10) + '.json';
  document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
  status.textContent = 'Backup downloaded. Store it somewhere private; it contains your workspace records.';
 } catch (error) { status.textContent = error.message; }
 finally { button.disabled = false; }
});

document.addEventListener('click',async e=>{
 const button=e.target.closest('[data-copy-download]');
 if(!button)return;
 const url=button.getAttribute('data-copy-download');
 try{await navigator.clipboard.writeText(url);button.textContent='Copied';}
 catch{window.prompt('Copy this download link:',url);}
});


const washburnSendButton = $('#send-washburn-proposal');
if (washburnSendButton) washburnSendButton.addEventListener('click', async () => {
 const recipient = 'info@hayspear.com';
 if (!window.confirm('Send the Washburn SEO proposal from AutoRevenue AI to ' + recipient + '? This sends one external email.')) return;
 const status = $('#washburn-proposal-status');
 washburnSendButton.disabled = true;
 status.textContent = 'Sending through Resend…';
 try {
  const result = await api('/api/email/washburn-seo-proposal', { method: 'POST', body: JSON.stringify({ confirm: true }) });
  status.textContent = 'Sent to ' + result.recipient + ' · ' + new Date(result.sentAt).toLocaleString() + ' · ID ' + (result.emailId || 'accepted');
  status.className = 'ok';
  addActivity('Washburn SEO proposal sent to ' + result.recipient);
  await save();
  washburnSendButton.textContent = 'Proposal sent';
 } catch (error) {
  status.textContent = error.message;
  status.className = 'warn';
  washburnSendButton.disabled = false;
 }
});


const agentChatMessages = $('#agent-chat-messages');
function renderAgentChat(messages) {
 if (!agentChatMessages) return;
 agentChatMessages.innerHTML = (messages || []).map(m => '<div class="agent-chat-message '+(m.role === 'assistant' ? 'assistant' : 'user')+'"><strong>'+ (m.role === 'assistant' ? 'AutoRevenue AI' : 'You') +'</strong><p>'+esc(m.content).replace(/\\n/g,'<br>')+'</p></div>').join('');
 agentChatMessages.scrollTop = agentChatMessages.scrollHeight;
}
async function loadAgentChat() {
 try { const data = await api('/api/agent/chat/history'); if (data.conversation?.messages?.length) renderAgentChat(data.conversation.messages); }
 catch (error) { $('#agent-chat-status').textContent = error.message; }
}
if ($('#agent-chat-form')) {
 loadAgentChat();
 $('#agent-chat-form').addEventListener('submit', async event => {
  event.preventDefault();
  const input = $('#agent-chat-input'), button = $('#agent-chat-send'), status = $('#agent-chat-status');
  const message = input.value.trim(); if (!message) return;
  button.disabled = true; status.textContent = 'Thinking…';
  const prior = Array.from(agentChatMessages.querySelectorAll('.agent-chat-message')).map(el => ({ role: el.classList.contains('assistant') ? 'assistant' : 'user', content: el.querySelector('p')?.innerText || '' }));
  renderAgentChat([...prior, { role: 'user', content: message }]);
  input.value = '';
  try {
   const result = await api('/api/agent/chat', { method: 'POST', body: JSON.stringify({ message }) });
   renderAgentChat(result.messages); status.textContent = 'Reply ready · workspace context included.';
  } catch (error) { status.textContent = error.message; renderAgentChat([...prior, { role: 'user', content: message }]); input.value = message; }
  finally { button.disabled = false; input.focus(); }
 });
}
async function sendAgentChatFeedback(rating) {
 const note = window.prompt(rating === 'helpful' ? 'Optional: what was useful?' : 'What should the agent improve?');
 if (note === null) return;
 try { await api('/api/agent/chat/feedback', { method: 'POST', body: JSON.stringify({ rating, note }) }); $('#agent-chat-status').textContent = 'Feedback saved for future recommendations.'; }
 catch (error) { $('#agent-chat-status').textContent = error.message; }
}
if ($('#agent-chat-helpful')) $('#agent-chat-helpful').addEventListener('click', () => sendAgentChatFeedback('helpful'));
if ($('#agent-chat-not-helpful')) $('#agent-chat-not-helpful').addEventListener('click', () => sendAgentChatFeedback('not_helpful'));


async function loadAgentWorkerStatus(){
 const summary=$('#agent-worker-summary'),departments=$('#agent-worker-departments'),jobsBox=$('#agent-worker-jobs');
 if(!summary)return;
 try{
  const data=await api('/api/automation/worker-status');
  const counts=data.counts||{};
  summary.innerHTML=[
   ['Worker',data.workerReady?'READY':'NOT READY'],
   ['Queued',Number(counts.queued||0)],
   ['Running',Number(counts.running||0)],
   ['Completed',Number(counts.completed||0)],
   ['Failed',Number(counts.failed||0)]
  ].map(([label,value])=>'<div class="agent-worker-stat"><small>'+esc(label)+'</small><strong>'+esc(value)+'</strong></div>').join('');
  const dayNames=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  departments.innerHTML=Object.entries(data.departments||{}).map(([key,item])=>{
   const days=(item.daysUtc||[]).map(day=>dayNames[day]).join(', ')||'Not scheduled';
   return '<article class="agent-worker-department"><strong>'+esc(key==='seo'?'SEO Super Agent':key.charAt(0).toUpperCase()+key.slice(1))+'</strong><span class="tag '+(item.scheduled?'':'muted-tag')+'">'+(item.scheduled?'SCHEDULED':'OFF / BELOW LEVEL')+'</span><small>Level '+esc(item.level)+' · '+esc(item.cadence)+' · '+esc(days)+' UTC</small>';
  }).join('');
  jobsBox.innerHTML=(data.recentJobs||[]).length?(data.recentJobs||[]).map(job=>{
   const result=job.result&&typeof job.result==='object'?JSON.stringify(job.result):String(job.result||'');
   return '<article class="record"><div><strong>'+esc(job.job_type)+'</strong><p>'+esc(job.status)+' · Attempt '+Number(job.attempts||0)+' / '+Number(job.max_attempts||0)+' · Priority '+Number(job.priority||0)+'</p><small>Created '+esc(job.created_at?new Date(job.created_at).toLocaleString():'—')+(job.completed_at?' · Completed '+esc(new Date(job.completed_at).toLocaleString()):'')+'</small>'+(job.last_error?'<p class="error">'+esc(job.last_error)+'</p>':'')+(result?'<small>Result: '+esc(result.slice(0,500))+'</small>':'')+'</div></article>';
  }).join(''):'<div class="empty">No background jobs have been queued yet. The scheduler will add the next eligible jobs on its next cycle.</div>';
  const note=document.createElement('p');note.className='muted';note.textContent=data.schedulerNote||'';
  summary.appendChild(note);
 }catch(error){
  summary.innerHTML='<div class="empty">Worker status unavailable: '+esc(error.message)+'</div>';
  if(departments)departments.innerHTML='';
  if(jobsBox)jobsBox.innerHTML='';
 }
}
function renderSpecialistRun(run){
 const target=$('#agent-result-'+run.department);
 if(!target)return;
 const output=run.output||{};
 target.innerHTML='<div class="agent-run-card"><div class="agent-run-meta">'+esc(run.status||'Draft ready')+' · '+esc(new Date(run.createdAt).toLocaleString())+'</div><h4>'+esc(output.title||run.label||'Agent result')+'</h4><p>'+esc(output.summary||'')+'</p>'+(output.deliverables||[]).map(item=>'<div class="agent-run-deliverable"><strong>'+esc(item.title)+'</strong><small>'+esc(item.format)+'</small><pre>'+esc(item.body)+'</pre></div>').join('')+'<h5>Next actions</h5><ul>'+(output.nextActions||[]).map(item=>'<li><strong>'+esc(item.action)+'</strong> — '+esc(item.reason)+'<br><small>Success check: '+esc(item.successMetric)+'</small></li>').join('')+'</ul>'+(output.assumptions?.length?'<p><strong>Assumptions:</strong> '+output.assumptions.map(esc).join(' · ')+'</p>':'')+(output.limitations?.length?'<p class="muted"><strong>Limitations:</strong> '+output.limitations.map(esc).join(' · ')+'</p>':'')+'</div>';
}
async function loadAgentRuns(){
 const history=$('#agent-run-history');
 try{
  const data=await api('/api/agents/runs');
  const runs=data.runs||[];
  if(history)history.innerHTML=runs.length?runs.slice(0,20).map(run=>'<div class="record"><div><strong>'+esc(run.label||run.department)+'</strong><p>'+esc(run.goal||'')+'</p><small>'+esc(run.status||'')+' · '+esc(new Date(run.createdAt).toLocaleString())+'</small></div></div>').join(''):'<div class="empty">No specialist runs yet.</div>';
  for(const run of runs.slice(0,20).reverse())renderSpecialistRun(run);
 }catch(error){if(history)history.innerHTML='<div class="empty">'+esc(error.message)+'</div>';}
}
async function runSpecialistAgent(department,button){
 const goal=$('#agent-studio-goal')?.value.trim()||'';
 const target=$('#agent-result-'+department);
 if(!goal){if(target)target.textContent='Enter a goal above before running an agent.';return;}
 const prior=button?.textContent||'Run agent';
 if(button){button.disabled=true;button.textContent='Working…';}
 if(target)target.textContent='Reviewing saved workspace evidence and preparing drafts…';
 try{
  const data=await api('/api/agents/'+encodeURIComponent(department)+'/run',{method:'POST',body:JSON.stringify({goal})});
  renderSpecialistRun(data.run);
  await loadAgentRuns();
 }catch(error){if(target)target.textContent=error.message;}
 finally{if(button){button.disabled=false;button.textContent=prior;}}
}
$$('[data-agent-run]').forEach(button=>button.addEventListener('click',()=>runSpecialistAgent(button.dataset.agentRun,button)));
if($('#agent-runs-refresh'))$('#agent-runs-refresh').addEventListener('click',loadAgentRuns);
if($('#agent-worker-refresh'))$('#agent-worker-refresh').addEventListener('click',loadAgentWorkerStatus);

if($('#agent-open-seo'))$('#agent-open-seo').addEventListener('click',()=>view('seo'));
