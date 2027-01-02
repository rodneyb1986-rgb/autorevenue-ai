(()=>{const $=id=>document.getElementById(id);const tokenKey='ar_customer_session';const hayspearRollbackTokens=new Map();const params=new URLSearchParams(location.search);let token=sessionStorage.getItem(tokenKey)||'';
let portalPlan=null;
let portalMetrics={projects:0,reports:0,findings:0,actions:0,approved:0,hasAudit:false,hasGrowthPlan:false,activity:[]};
function updatePortalOverview(){
 const set=(id,value)=>{const el=$(id);if(el)el.textContent=String(value)};
 set('portal-sites-count',portalMetrics.projects);
 set('portal-reports-count',portalMetrics.reports);
 set('portal-findings-count',portalMetrics.findings);
 set('portal-actions-count',portalMetrics.actions);
 const plan=portalPlan||{};
 set('portal-plan-name',(plan.name||'Your SEO service')+(plan.pilot?' · Internal pilot — no charge':''));
 const limits=plan.limits||{};
 const projectLimit=Number(limits.maxProjects)||0;
 const auditLimit=Number(limits.auditsPerMonth)||0;
 set('portal-plan-limits',[projectLimit?projectLimit+' website project'+(projectLimit===1?'':'s'):'Project access',auditLimit?auditLimit+' audits per month':'Audit allowance',limits.monitoring?'Monitoring included':'Monitoring not included'].join(' · '));
 const used=projectLimit?Math.min(100,Math.round(portalMetrics.projects/projectLimit*100)):0;
 const bar=$('portal-plan-progress');if(bar)bar.style.width=used+'%';
 set('portal-plan-progress-label',projectLimit?portalMetrics.projects+' of '+projectLimit+' website projects used':'Your plan usage is shown here.');
 const benefits=$('portal-plan-benefits');
 const capabilities=plan.capabilities||{};
 const included=[
 capabilities.technicalAudits?'Technical SEO audits and saved reports':'SEO audit access',
 capabilities.growthPlans?'AI-generated Growth Plans and prioritized recommendations':'Growth Plans available on an eligible upgrade',
 capabilities.contentDrafts?'AI-assisted SEO drafts for owner review':'SEO draft preparation available on an eligible upgrade',
 capabilities.approvalBasedImplementation?'Owner-approved implementation planning':'Approval-based planning available on an eligible upgrade',
 capabilities.automatedExecution?'Automated publishing enabled':'Publishing and website changes are not automated; deployment requires a separate approval',
 limits.monitoring?'Recurring technical monitoring ('+(limits.monitoringFrequencyDays||'plan')+' day schedule)':'Monitoring available on an eligible upgrade'
 ];
 if(benefits)benefits.innerHTML='<div class="step-list">'+included.map(v=>'<div class="step"><span class="step-no">✓</span><div><strong>'+escapeHtml(v)+'</strong></div></div>').join('')+'</div>';
 const steps=$('portal-next-steps');
 if(steps){
 const rows=[
 ['Add your website',portalMetrics.projects?'Website project added':'Create a project so your reports have a home.',portalMetrics.projects>0],
 ['Run your first review',portalMetrics.hasAudit?'Technical review saved':'Run a technical audit to identify issues.',portalMetrics.hasAudit],
 ['Build your growth plan',portalMetrics.hasGrowthPlan?'Growth plan saved':'Turn findings into prioritized recommendations.',portalMetrics.hasGrowthPlan]
 ];
 steps.innerHTML=rows.map((r,i)=>'<div class="step"><span class="step-no">'+(r[2]?'✓':i+1)+'</span><div><strong>'+escapeHtml(r[0])+'</strong><small>'+escapeHtml(r[1])+'</small></div></div>').join('');
 }
 const activity=$('portal-activity');
 if(activity){
 const rows=portalMetrics.activity.slice(0,4);
 activity.innerHTML=rows.length?rows.map(x=>'<div class="item"><strong>'+escapeHtml(x.label)+'</strong><span class="muted">'+escapeHtml(x.date)+'</span><p>'+escapeHtml(x.detail)+'</p></div>').join(''):'<div class="empty">Your project activity will appear here after your first report.</div>';
 }
}
async function api(url,opts={}){const r=await fetch(url,{...opts,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(opts.headers||{})}});const raw=await r.text();let d={};try{d=raw?JSON.parse(raw):{}}catch{}if(!r.ok){const detail=d.error||d.message||('Server returned HTTP '+r.status+(raw?' · '+raw.replace(/<[^>]*>/g,' ').replace(/\\s+/g,' ').trim().slice(0,180):''));const error=new Error(detail);error.status=r.status;throw error}return d}function showMessage(id,msg,error=false){const el=$(id);el.textContent=msg;el.classList.remove('hidden');el.classList.toggle('error',error)}function escapeHtml(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}async function beginUpgrade(offer){
 const founding=offer==='founding';
 const terms=founding?'$249 today and monthly for the first three paid months, then $456/month until canceled. Limited to the first five eligible subscribers.':'$456 today and every month until canceled.';
 if(!confirm('Continue to Stripe for SEO Super Agent? If you complete checkout, you will pay '+terms))return;
 $('upgrade').disabled=true;$('founding-upgrade').disabled=true;
 try{
  const confirmation=founding?{offer,confirmMonthlyUsd:249,confirmRenewalUsd:456,confirmDiscountMonths:3}:{offer,confirmMonthlyUsd:456};
  const session=await api('/api/customer/upgrade',{method:'POST',body:JSON.stringify(confirmation)});
  location.assign(session.url);
 }catch(error){showMessage('upgrade-message',error.message,true);$('upgrade').disabled=false;$('founding-upgrade').disabled=false;}
}
$('upgrade').addEventListener('click',()=>beginUpgrade('standard'));
$('founding-upgrade').addEventListener('click',()=>beginUpgrade('founding'));
$('begin-project').addEventListener('click',()=>{activatePortalTab('seo-workspace');$('seo-project-name').focus()});
async function load(){try{const d=await api('/api/customer/account');$('signin').classList.add('hidden');$('account').classList.remove('hidden');$('account-email').textContent=d.email;$('legacy-history').hidden=!d.seoAccess;
 $('access-info').textContent=d.access==='trial'?'Your free trial ends '+new Date(d.trialEnd).toLocaleString()+'. No automatic charge. Add a website and run an audit to see your first report.':
 d.access==='active'?(d.ending?'Access ends '+new Date(d.paidUntil).toLocaleString():'Your service is active.'):
 d.canUpgrade?'Your trial or subscription has ended. Saved projects remain in your account.':'Check billing to resolve a payment issue or refresh after checkout.';
 $('upgrade').hidden=!d.canUpgrade;
 $('founding-upgrade').hidden=!d.canFoundingOffer;$('founding-terms').hidden=!d.canFoundingOffer;
 $('billing').hidden=!d.orders.length&&!d.subscriptions.length;
 $('begin-project').hidden=d.access!=='trial';
 if(params.get('upgrade')==='success' && d.access!=='active')showMessage('upgrade-message','Waiting for Stripe confirmation. Refresh this page shortly.');
 $('orders').innerHTML=d.orders.length?d.orders.map(o=>'<div class="item"><strong>'+escapeHtml(o.productName||'Order')+'</strong><span class="muted">'+escapeHtml(o.createdAt||'')+' · '+escapeHtml(o.paymentStatus||'')+' · '+escapeHtml(o.currency||'')+' '+escapeHtml(o.amountTotal??'')+'</span>'+(o.downloadUrl?'<p><a href="'+escapeHtml(o.downloadUrl)+'">Download purchase</a></p>':'')+'</div>').join(''):'<p>No purchases are currently associated with this account.</p>';$('subscriptions').innerHTML=d.subscriptions.length?d.subscriptions.map(s=>'<div class="item"><strong>'+escapeHtml(s.productName||'Subscription')+'</strong><span class="muted">'+escapeHtml(s.status||'')+'</span></div>').join(''):'<p>No subscriptions found.</p>';if(d.access==='inactive'){activatePortalTab('portal-billing');return;}
 await Promise.all([loadSeoProjects().then(loadMonitoringSettings),loadAutomationSettings(),loadWorkHistory()])}catch(e){if(e.status===401||e.message==='Please sign in again.'){token='';sessionStorage.removeItem(tokenKey);$('signin').classList.remove('hidden');$('account').classList.add('hidden');showMessage('request-message','Your secure sign-in session has expired. Request a new link to continue.',true)}else{showMessage($('account').classList.contains?.('hidden')===false?'account-message':'request-message','We could not load your workspace right now. Your sign-in session has been kept. Please retry in a moment. '+e.message,true)}}}$('request-form').addEventListener('submit',async e=>{e.preventDefault();try{await api('/api/customer/request-link',{method:'POST',body:JSON.stringify({email:$('email').value})});showMessage('request-message','Check your inbox for a single-use sign-in link. It expires in 15 minutes.')}catch(err){showMessage('request-message',err.message,true)}});$('billing').addEventListener('click',async()=>{try{const d=await api('/api/customer/billing-portal',{method:'POST',body:'{}'});location.href=d.url}catch(e){showMessage('account-message',e.message,true)}});$('logout').addEventListener('click',async()=>{try{await api('/api/customer/logout',{method:'POST',body:'{}'})}catch{}token='';sessionStorage.removeItem(tokenKey);location.href='/customer-portal.html'});function renderSeoOutcomes(report) {
 const {sources={},windows={},pages=[]}=report;
 const search=sources.searchConsole||{},analytics=sources.analytics||{};
 const esc=escapeHtml;
 function count(value) { return value==null?'Unavailable':Number(value).toLocaleString(); }
 function money(value) {
  return value==null||!analytics.currency?'Unavailable':
   new Intl.NumberFormat(undefined,{style:'currency',currency:analytics.currency}).format(value);
 }
 function metric(label,before,after,format=count) {
  return '<tr><th scope="row">'+label+'</th><td>'+esc(format(before))+'</td><td>'+esc(format(after))+'</td><td>'+
   (before==null||after==null?'—':esc((after>before?'+':'')+format(after-before)))+'</td></tr>';
 }
 return '<div class="item"><h3>Page outcomes</h3><p>'+esc(report.actionTitle)+'</p>'+
  '<p><strong>Customer-reported deployment · '+esc(windows.deployedOn)+'</strong><br>'+esc(report.deploymentNote)+'</p>'+
  '<p class="muted">Baseline audit '+esc(report.sourceAuditDate?new Date(report.sourceAuditDate).toLocaleDateString():'date unavailable')+
  ' · Approved '+esc(new Date(report.approvedAt).toLocaleDateString())+' · Live check '+esc(new Date(report.checkedAt).toLocaleDateString())+'</p>'+
  '<p>Before '+esc(windows.before?.startDate)+' to '+esc(windows.before?.endDate)+' · After '+esc(windows.after?.startDate)+' to '+esc(windows.after?.endDate)+'</p>'+
  '<p class="muted">'+esc(search.unavailable||'Search Console · '+search.property)+'</p>'+
  '<p class="muted">'+esc(analytics.unavailable||'GA4 property '+analytics.propertyId+' · Organic Search landing sessions'+(analytics.timeZone?' · '+analytics.timeZone:''))+'</p>'+
  (analytics.limited?'<p class="muted">GA4 flagged reporting limits. Rows or metrics may be incomplete.</p>':'')+
  pages.map(page=>{
   const before=page.periods?.before||{},after=page.periods?.after||{};
   return '<div class="item"><strong>'+esc(page.liveUrl)+'</strong>'+
    (page.approvedUrl!==page.liveUrl?'<p>Approved URL '+esc(page.approvedUrl)+'</p>':'')+
    (page.searchUrl&&page.searchUrl!==page.liveUrl?'<p>Search Console canonical '+esc(page.searchUrl)+'</p>':'')+
    '<p>Live title '+esc(page.current?.title||'Missing')+'<br>Live description '+esc(page.current?.description||'Missing')+'</p>'+
    (page.before?'<p class="muted">Audit title '+esc(page.before.title??'Unavailable')+'<br>Audit description '+esc(page.before.description??'Unavailable')+'</p>':'')+
    '<div class="table-wrap"><table><thead><tr><th scope="col">Metric</th><th scope="col">Before</th><th scope="col">After</th><th scope="col">Change</th></tr></thead><tbody>'+
    metric('Search clicks',before.search?.clicks,after.search?.clicks)+
    metric('Search impressions',before.search?.impressions,after.search?.impressions)+
    metric('Organic sessions',before.analytics?.sessions,after.analytics?.sessions)+
    metric('Tracked e-commerce purchases',before.analytics?.purchases,after.analytics?.purchases)+
    metric('Tracked purchase revenue',before.analytics?.purchaseRevenue,after.analytics?.purchaseRevenue,money)+
    '</tbody></table></div></div>';
  }).join('')+
  '<p class="muted">The deployment day is excluded. Missing rows or restricted metrics are shown as unavailable. Purchase data depends on GA4 tagging and uses the property’s currency and time zone. Before-and-after differences can reflect seasonality and other changes.</p></div>';
}
function reportAudit(report){
 const data=report?.payload?.audit||report?.payload;
 return Array.isArray(data?.issues)?data:null;
}
function latestReports(reports){
 const ordered=[...reports].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
 return {audits:ordered.filter(reportAudit),plan:ordered.find(r=>r.report_type==='growth_plan')};
}
function compareAudits(reports){
 const [now,then]=latestReports(reports).audits;
 if(!then)return '';
 const a=reportAudit(now),b=reportAudit(then);
 const delta=a.issues.length-b.issues.length;
 return '<p class="audit-change">Compared with '+escapeHtml(new Date(then.created_at).toLocaleDateString())+
  ' · '+(delta===0?'Same number of findings':Math.abs(delta)+(delta>0?' more':' fewer')+' findings')+
  ' · Pages crawled '+escapeHtml(b.pagesCrawled??'unknown')+' → '+escapeHtml(a.pagesCrawled??'unknown')+
  '. Changes in coverage can affect totals. Verify fixes on the same pages.</p>';
}
const repairTips=new Map(Object.entries({
 missing_title:'Write a unique page title that names the product or service and one distinguishing detail.',
 missing_h1:'Add a visible main heading that clearly describes this page.',
 duplicate_title:'Differentiate the titles using product models, service types or locations that apply to each page.',
 broken_internal_link:'Check the destination and update links on the referring pages. Retest the destination.',
 noindex:'Confirm the page should appear in search before changing any indexing rules.',
 missing_meta_description:'Summarize the offer and the next step in a page-specific description.',
 http_status:'Check the response and correct the destination or server error before recrawling.',
 orphan_page:'Link from a relevant category or service page if visitors should find this page.',
 missing_canonical:'Check the preferred URL and declare it if appropriate.',
 thin_content:'Check whether visitors can answer their main buying question. Avoid adding filler.'
}));
function issueList(audit){
 if(!Array.isArray(audit.issues)||!audit.issues.length)return '';
 return '<details class="issue-browser"><summary>Review '+audit.issues.length+(audit.issues.length===1?' finding':' findings')+' by priority</summary>'+
 '<div class="issue-tools"><label>Priority<select><option value="">All priorities</option><option>High</option><option>Medium</option><option>Low</option></select></label>'+
 '<label>Search findings<input type="search" placeholder="Page, issue or keyword"></label></div>'+
 '<p role="status" class="muted"></p><div class="issue-rows"></div>'+
 '<button type="button" class="btn secondary" hidden>Show more findings</button></details>';
}
function connectIssues(target,reports){
 const audits=reports.map(reportAudit).filter(a=>a?.issues.length);
 target.querySelectorAll('.issue-browser').forEach((panel,index)=>{
  const priority=panel.querySelector('select'),search=panel.querySelector('input'),more=panel.querySelector('button');
  const rows=panel.querySelector('.issue-rows'),rank=new Map([['High',1],['Medium',2],['Low',3]]);
  let matches,shown;
  function append(){
   const next=matches.slice(shown,shown+20);
   rows.insertAdjacentHTML('beforeend',next.map(i=>{
    const code=String(i.code||'finding');
    const sources=Array.isArray(i.sourceUrls)?i.sourceUrls:[];
    return '<article class="item"><strong>'+escapeHtml(i.severity||'Unrated')+' · '+escapeHtml(code.replaceAll('_',' '))+'</strong>'+
     '<p>'+escapeHtml(i.message)+'</p><p class="muted">'+escapeHtml(i.url||'Page unavailable')+'</p>'+
     (sources.length?'<details><summary>Referring pages ('+sources.length+')</summary>'+sources.map(u=>'<p>'+escapeHtml(u)+'</p>').join('')+'</details>':'')+
     (repairTips.has(code)?'<p>'+escapeHtml(repairTips.get(code))+'</p>':'')+'</article>';
   }).join(''));
   shown+=next.length;
   panel.querySelector('[role=status]').textContent=matches.length?'Showing '+shown+' of '+matches.length+' matching findings':'No matching findings. Try another page or priority.';
   more.hidden=shown>=matches.length;
  }
  function filter(){
   const query=search.value.toLowerCase().trim();
   matches=audits[index].issues.filter(i=>i&&(!priority.value||priority.value===i.severity)&&
    [i.code,String(i.code).replaceAll('_',' '),i.url,i.message,i.sourceUrls].join(' ').toLowerCase().includes(query))
    .sort((a,b)=>(rank.get(a.severity)||4)-(rank.get(b.severity)||4));
   rows.replaceChildren();shown=0;append();
  }
  panel.addEventListener('toggle',()=>{if(panel.open&&!matches)filter()});
  priority.onchange=search.oninput=filter;more.onclick=append;
 });
}
function renderCustomerSeoReports(reports,projectId){
const newest=latestReports(reports).audits[0];
return reports.length ? reports.map(x => {
const p=x.payload||{};
if(x.report_type==='seo_page_outcomes')return renderSeoOutcomes(p);
if(x.report_type==='growth_plan'){
return '<div class="item"><h3>SEO Growth Plan</h3><span class="muted">'+escapeHtml(new Date(x.created_at).toLocaleString())+'</span><p>'+escapeHtml(p.executiveSummary||'')+'</p>'+
(p.dataGaps&&p.dataGaps.length?'<h4>Data gaps</h4><ul>'+p.dataGaps.map(v=>'<li>'+escapeHtml(v)+'</li>').join('')+'</ul>':'')+
'<h4>Prioritized actions</h4>'+(p.actions||[]).map((a,ai)=>'<div class="item"><strong>'+escapeHtml(a.priority)+' · '+escapeHtml(a.title)+'</strong><p>'+escapeHtml(a.rationale)+'</p><p class="muted">Evidence: '+escapeHtml(a.evidence)+'</p><ol>'+(a.steps||[]).map(v=>'<li>'+escapeHtml(v)+'</li>').join('')+'</ol><p class="muted">Validation: '+escapeHtml(a.validation)+' · KPI: '+escapeHtml(a.kpi)+'</p><p class="muted">Status: '+escapeHtml(a.status||'recommended')+'</p>'+(a.status==='approved'?'<p class="muted">Approved '+escapeHtml(a.ownerApprovedAt||'')+'. Website changes have not been applied.</p><button class="btn" data-prepare-seo-draft="'+escapeHtml(a.actionId)+'" data-project-id="'+escapeHtml(projectId)+'" data-report-id="'+escapeHtml(x.id)+'">Prepare SEO draft</button>':a.status==='draft_prepared'?'<p class="muted">Draft prepared for review. No website changes applied.</p><button class="btn secondary" data-view-seo-draft="'+escapeHtml(a.actionId)+'" data-saved-draft="'+escapeHtml(encodeURIComponent(JSON.stringify(a.draft||{})))+'">View saved draft</button><button class="btn" data-create-implementation-plan="'+escapeHtml(a.actionId)+'" data-project-id="'+escapeHtml(projectId)+'" data-report-id="'+escapeHtml(x.id)+'">Create implementation plan</button>':(a.status==='implementation_plan_ready'||a.status==='implementation_approved')?'<p class="muted">Implementation plan: '+escapeHtml(a.implementationPlan?.status||'')+'.</p><button class="btn secondary" data-view-implementation-plan="'+escapeHtml(a.actionId)+'" data-saved-plan="'+escapeHtml(encodeURIComponent(JSON.stringify(a.implementationPlan||{})))+'">View implementation plan</button>'+(a.status==='implementation_plan_ready'?'<button class="btn" data-approve-implementation="'+escapeHtml(a.actionId)+'" data-project-id="'+escapeHtml(projectId)+'" data-report-id="'+escapeHtml(x.id)+'">Final approval</button>':'<p class="muted">Plan approved. This approval alone does not publish changes. Use read-only validation to inspect the pages.</p>'+(/search console|\bgsc\b/i.test(a.title)&&/baseline|reconcil|discrepanc|reporting/i.test(a.title)?'':'<button class="btn secondary" data-refresh-seo-targets="'+escapeHtml(a.actionId)+'" data-project-id="'+escapeHtml(projectId)+'" data-report-id="'+escapeHtml(x.id)+'">Reset draft and refresh targets</button>')+'<button class="btn" data-validate-seo-action="'+escapeHtml(a.actionId)+'" data-project-id="'+escapeHtml(projectId)+'" data-report-id="'+escapeHtml(x.id)+'">Run read-only validation</button>'):'<button class="btn" data-approve-seo-action="'+escapeHtml(a.actionId||('legacy-'+ai))+'" data-project-id="'+escapeHtml(projectId)+'" data-report-id="'+escapeHtml(x.id)+'">Approve this action</button>')+'</div>').join('')+'</div>';
}
if(x.report_type==='seo_validation'){
if(p.kind==='search_console_baseline')return '<div class="item"><h3>Search Console baseline</h3><strong>'+escapeHtml(p.status)+'</strong><p>'+escapeHtml(p.summary)+'</p><p>No changes were published.</p></div>';
const checks=p.checks||{},pages=Array.isArray(p.pages)?p.pages:[];
const prior=p.sourceAuditDate?'<p class="muted">Baseline audit · '+escapeHtml(new Date(p.sourceAuditDate).toLocaleString())+'</p>':'';
const pageMetadata=(page,field,label)=>'<p>'+label+' on the live page: '+escapeHtml(page[field]||'Missing')+
 (page.before?'<br>At the baseline audit: '+escapeHtml(page.before[field]??'Unavailable'):'')+'</p>';

return '<div class="item"><h3>Read-only SEO validation</h3><span class="muted">'+escapeHtml(new Date(x.created_at).toLocaleString())+'</span><p><strong>'+escapeHtml(String(p.status||'needs_review').replace('_',' ').toUpperCase())+'</strong> · '+escapeHtml(p.summary||'')+'</p><div class="metrics"><div class="metric"><span>Target pages</span><strong>'+escapeHtml(checks.targetCount||0)+'</strong></div><div class="metric"><span>Pages found</span><strong>'+escapeHtml(checks.pagesFound||0)+'</strong></div><div class="metric"><span>Distinct titles</span><strong>'+(checks.targetCount===1?'N/A':checks.distinctTitles?'Yes':'No')+'</strong></div><div class="metric"><span>Distinct descriptions</span><strong>'+(checks.targetCount===1?'N/A':checks.distinctDescriptions?'Yes':'No')+'</strong></div></div>'+prior+pages.map(pg=>'<div class="item"><strong>'+escapeHtml(pg.url)+'</strong>'+
 (pg.resolvedUrl&&pg.resolvedUrl!==pg.url?'<p>Resolved URL: '+escapeHtml(pg.resolvedUrl)+'</p>':'')+
 '<p>HTTP status: '+escapeHtml(pg.status||'Unavailable')+'</p>'+pageMetadata(pg,'title','Title')+
 pageMetadata(pg,'description','Meta description')+
 (checks.targetCount>1&&(!pg.titleUnique||!pg.descriptionUnique)?'<p class="error">Metadata duplicated across checked pages.</p>':'')+
 '<p class="muted">Content accuracy requires owner review.</p></div>').join('')+
 (p.fetchErrors?.length?'<ul>'+p.fetchErrors.map(item=>'<li>'+escapeHtml(item.url)+' · '+escapeHtml(item.message)+'</li>').join('')+'</ul>':
 checks.missingPages?.length?'<p class="error">Pages unavailable: '+checks.missingPages.map(escapeHtml).join(', ')+'</p>':'')+'<p class="muted">Search Console: '+escapeHtml(checks.searchConsole||'not checked')+'. No website changes or publishing occurred.</p>'+(p.dataGaps?.length?'<ul>'+p.dataGaps.map(v=>'<li>'+escapeHtml(v)+'</li>').join('')+'</ul>':'')+
 (pages.some(page=>page.status>=200&&page.status<300)?'<details><summary>Compare page outcomes</summary><form data-seo-outcomes data-source-validation="'+escapeHtml(x.id)+'" data-project-id="'+escapeHtml(projectId)+'"><label>Deployment date<input name="deployedOn" type="date" required></label><label>What went live?<input name="deploymentNote" maxlength="300" required></label><label>Days per period<select name="days"><option value="28">28 days</option><option value="14">14 days</option><option value="7">7 days</option></select></label><label>GA4 property ID (optional)<input name="analyticsPropertyId" inputmode="numeric" maxlength="20" pattern="[0-9]+"></label><p class="muted">Connect Google Analytics for purchase metrics. The matched periods exclude the deployment day.</p><button class="btn" type="submit">Save outcome report</button><p role="status" data-outcome-status></p></form></details>':'')+'</div>';
}
const audit=p.audit||p,score=audit.score||null,graph=audit.linkGraph||{},diag=audit.crawlDiagnostics||{},gsc=audit.integrations?.searchConsole,psi=audit.integrations?.pageSpeed;
return '<div class="item"><strong>'+escapeHtml(String(x.report_type||'report').split('_').join(' '))+'</strong><span class="muted">'+escapeHtml(new Date(x.created_at).toLocaleString())+'</span>'+(score?'<div class="metrics"><div class="metric"><span>Technical health</span><strong>'+escapeHtml(score.value)+'/100</strong><span>'+escapeHtml(score.band)+' · '+escapeHtml(score.confidence)+' confidence</span></div><div class="metric"><span>Pages assessed</span><strong>'+escapeHtml(audit.pagesCrawled||0)+'</strong><span>of up to '+escapeHtml(audit.pageLimit||'configured')+'</span></div><div class="metric"><span>Unique findings</span><strong>'+escapeHtml(score.uniqueFindings||0)+'</strong><span>'+escapeHtml(score.severity?.High||0)+' high · '+escapeHtml(score.severity?.Critical||0)+' critical</span></div><div class="metric"><span>Sitemap coverage</span><strong>'+escapeHtml(graph.sitemapPagesCrawled||0)+'</strong><span>of '+escapeHtml(graph.sitemapUrlsDiscovered||0)+' discovered URLs</span></div></div><p class="muted">'+escapeHtml(score.coverageWarning||'')+'</p><p class="footnote">'+escapeHtml(score.methodology||'')+'</p>':'')+'<p>'+escapeHtml(audit.pagesCrawled||0)+' pages · '+escapeHtml((audit.issues||[]).length)+' findings</p>'+(audit.coverageNote?'<p class="muted">'+escapeHtml(audit.coverageNote)+'</p>':'')+(diag.fetchAttempts!==undefined?'<p class="muted">Fetches: '+escapeHtml(diag.fetchAttempts)+' · Robots blocked: '+escapeHtml(diag.robotsBlocked||0)+' · Fetch errors: '+escapeHtml(graph.fetchErrors||0)+' · Queue remaining: '+escapeHtml(diag.queueRemaining||0)+'</p>':'')+(gsc?.available?'<p class="muted">Search Console · '+escapeHtml(gsc.clicks)+' clicks · '+escapeHtml(gsc.impressions)+' impressions · '+escapeHtml(gsc.startDate)+' to '+escapeHtml(gsc.endDate)+'</p>':'<p class="muted">Search Console: '+escapeHtml(gsc?.reason||'not connected')+'</p>')+(psi?.available?'<p class="muted">Mobile PageSpeed · Performance '+escapeHtml(psi.scores?.performance??'—')+' · SEO '+escapeHtml(psi.scores?.seo??'—')+' · Accessibility '+escapeHtml(psi.scores?.accessibility??'—')+'</p>':'<p class="muted">PageSpeed: '+escapeHtml(psi?.reason||'not tested')+'</p>')+(x===newest?compareAudits(reports):'')+issueList(audit)+'</div>';
}).join('') : '<p>No reports yet.</p>';
}
function bindCustomerSeoActionButtons(container){
container.querySelectorAll('[data-seo-outcomes]').forEach(form=>form.addEventListener('submit',async event=>{
 event.preventDefault();
 const button=form.querySelector('button'),status=form.querySelector('[data-outcome-status]');
 const data=new FormData(form),projectId=form.dataset.projectId;
 const url='/api/customer/seo/projects/'+encodeURIComponent(projectId)+'/validations/'+encodeURIComponent(form.dataset.sourceValidation)+'/outcomes';
 button.disabled=true;
 status.classList.remove('error');
 status.textContent='Comparing page data…';
 try {
  await api(url,{method:'POST',body:JSON.stringify({
   deployedOn:data.get('deployedOn'),deploymentNote:data.get('deploymentNote'),
   days:Number(data.get('days')),analyticsPropertyId:data.get('analyticsPropertyId')
  })});
  await Promise.all([loadSeoProjects({openReportProjectId:projectId}),loadWorkHistory()]);
  showMessage('seo-project-message','Page outcome report saved.');
 }catch(error){status.textContent=error.message;status.classList.add('error');}
 finally{button.disabled=false;}
}));

container.querySelectorAll('[data-approve-seo-action]').forEach(b=>b.addEventListener('click',async()=>{b.disabled=true;b.textContent='Saving approval…';try{const url='/api/customer/seo/projects/'+encodeURIComponent(b.dataset.projectId)+'/growth-plan/'+encodeURIComponent(b.dataset.reportId)+'/actions/'+encodeURIComponent(b.dataset.approveSeoAction)+'/approve';await api(url,{method:'POST',body:JSON.stringify({})});await loadSeoProjects({openReportProjectId:b.dataset.projectId});showMessage('seo-project-message','Approval saved. No website changes have been applied.')}catch(e){showMessage('seo-project-message',e.message,true);b.disabled=false;b.textContent='Approve this action'}}));
container.querySelectorAll('[data-prepare-seo-draft]').forEach(b=>b.addEventListener('click',async()=>{b.disabled=true;b.textContent='Preparing draft…';try{const url='/api/customer/seo/projects/'+encodeURIComponent(b.dataset.projectId)+'/growth-plan/'+encodeURIComponent(b.dataset.reportId)+'/actions/'+encodeURIComponent(b.dataset.prepareSeoDraft)+'/draft';const r=await api(url,{method:'POST',body:'{}'});showMessage('seo-project-message',r.existing?'Loaded saved SEO draft.':'SEO draft prepared and saved. Nothing has been published.');await loadSeoProjects()}catch(e){showMessage('seo-project-message',e.message,true);b.disabled=false;b.textContent='Prepare SEO draft'}}));
container.querySelectorAll('[data-create-implementation-plan]').forEach(b=>b.addEventListener('click',async()=>{b.disabled=true;b.textContent='Creating plan…';try{await api('/api/customer/seo/projects/'+encodeURIComponent(b.dataset.projectId)+'/growth-plan/'+encodeURIComponent(b.dataset.reportId)+'/actions/'+encodeURIComponent(b.dataset.createImplementationPlan)+'/implementation-plan',{method:'POST',body:'{}'});showMessage('seo-project-message','Implementation plan saved. It has not changed your website.');await loadSeoProjects()}catch(e){showMessage('seo-project-message',e.message,true);b.disabled=false;b.textContent='Create implementation plan'}}));
container.querySelectorAll('[data-approve-implementation]').forEach(b=>b.addEventListener('click',async()=>{if(!confirm('Record final approval for this implementation plan? No website changes will be applied by this approval.'))return;b.disabled=true;b.textContent='Saving approval…';try{await api('/api/customer/seo/projects/'+encodeURIComponent(b.dataset.projectId)+'/growth-plan/'+encodeURIComponent(b.dataset.reportId)+'/actions/'+encodeURIComponent(b.dataset.approveImplementation)+'/implementation-approve',{method:'POST',body:JSON.stringify({})});showMessage('seo-project-message','Plan approved. No changes were published by this approval.');await loadSeoProjects()}catch(e){showMessage('seo-project-message',e.message,true);b.disabled=false;b.textContent='Final approval'}}));
container.querySelectorAll('[data-refresh-seo-targets]').forEach(b=>b.addEventListener('click',async()=>{if(!confirm('Replace this action’s saved draft and implementation plan with fresh targets from the existing technical audit? You will need to prepare and approve a new plan. No website changes will be made.'))return;b.disabled=true;b.textContent='Refreshing targets…';try{const url='/api/customer/seo/projects/'+encodeURIComponent(b.dataset.projectId)+'/growth-plan/'+encodeURIComponent(b.dataset.reportId)+'/actions/'+encodeURIComponent(b.dataset.refreshSeoTargets)+'/refresh-targets';const r=await api(url,{method:'POST',body:'{}'});showMessage('seo-project-message','Added '+(r.action?.affectedUrls?.length||0)+' audited page URL(s). Prepare a new draft and implementation plan, then approve it.');await loadSeoProjects()}catch(e){showMessage('seo-project-message',e.message,true);b.disabled=false;b.textContent='Retry target refresh'}}));
container.querySelectorAll('[data-validate-seo-action]').forEach(b=>b.addEventListener('click',async()=>{if(!confirm('Check the approved action and save a read-only report? This will not change or publish website content.'))return;b.disabled=true;b.textContent='Checking evidence…';try{const url='/api/customer/seo/projects/'+encodeURIComponent(b.dataset.projectId)+'/growth-plan/'+encodeURIComponent(b.dataset.reportId)+'/actions/'+encodeURIComponent(b.dataset.validateSeoAction)+'/validate';const r=await api(url,{method:'POST',body:'{}'});const note=document.createElement('p');note.setAttribute('role','status');note.textContent='Saved · '+r.report.summary;b.after(note);b.textContent='Validation saved';await loadWorkHistory()}catch(e){showMessage('seo-project-message',e.message,true);b.disabled=false;b.textContent='Retry read-only validation'}}));
container.querySelectorAll('[data-view-implementation-plan]').forEach(b=>b.addEventListener('click',async()=>{try{const p=JSON.parse(decodeURIComponent(b.dataset.savedPlan||'%7B%7D'));if(!Array.isArray(p.steps))throw new Error('Implementation plan is incomplete.');const panel=document.createElement('div');panel.className='item seo-implementation-plan';panel.innerHTML='<h4>Implementation plan · '+escapeHtml(p.status)+'</h4><p>'+escapeHtml(p.summary)+'</p>'+(p.steps||[]).map(step=>'<div class="item"><strong>'+escapeHtml(step.targetUrl||'General task')+'</strong><p>'+escapeHtml(step.task)+'</p>'+(step.contentOutline?.length?'<b>Content outline</b><ol>'+step.contentOutline.map(v=>'<li>'+escapeHtml(v)+'</li>').join('')+'</ol>':'')+(step.ownerInputsRequired?.length?'<b>Owner inputs required</b><ul>'+step.ownerInputsRequired.map(v=>'<li>'+escapeHtml(v)+'</li>').join('')+'</ul>':'')+(step.validation?.length?'<b>Validation</b><ul>'+step.validation.map(v=>'<li>'+escapeHtml(v)+'</li>').join('')+'</ul>':'')+'</div>').join('')+'<p class="muted">'+escapeHtml(p.approvalRequired||'')+' Plan approval and publishing are separate.</p>';const existing=b.closest('.item').querySelector('.seo-implementation-plan');if(existing)existing.remove();b.closest('.item').appendChild(panel)}catch(e){showMessage('seo-project-message',e.message,true)}}));
container.querySelectorAll('[data-view-seo-draft]').forEach(b=>b.addEventListener('click',async()=>{try{const d=JSON.parse(decodeURIComponent(b.dataset.savedDraft||'%7B%7D'));if(!d||!Array.isArray(d.items))throw new Error('This saved draft is incomplete. Prepare the draft again.');const panel=document.createElement('div');panel.className='item seo-action-draft';panel.innerHTML='<h4>SEO draft · Owner review required</h4><p>'+escapeHtml(d.summary)+'</p>'+(d.items||[]).map(item=>'<div class="item"><strong>'+escapeHtml(item.targetUrl||'General recommendation')+'</strong>'+(item.titleTag?'<p><b>Title tag:</b> '+escapeHtml(item.titleTag)+'</p>':'')+(item.metaDescription?'<p><b>Meta description:</b> '+escapeHtml(item.metaDescription)+'</p>':'')+(item.h1?'<p><b>H1:</b> '+escapeHtml(item.h1)+'</p>':'')+(item.contentOutline?.length?'<b>Content outline</b><ol>'+item.contentOutline.map(v=>'<li>'+escapeHtml(v)+'</li>').join('')+'</ol>':'')+(item.proposedChange?'<p>'+escapeHtml(item.proposedChange)+'</p>':'')+(item.ownerInputsRequired?.length?'<b>Owner inputs required</b><ul>'+item.ownerInputsRequired.map(v=>'<li>'+escapeHtml(v)+'</li>').join('')+'</ul>':'')+'</div>').join('')+'<p class="muted">Generated '+escapeHtml(d.generatedAt||'')+'. Draft only; no site changes have been applied.</p>';const existing=b.closest('.item').querySelector('.seo-action-draft');if(existing)existing.remove();b.closest('.item').appendChild(panel)}catch(e){showMessage('seo-project-message',e.message,true)}}));
}
async function loadSeoProjects({openReportProjectId}={}){const box=$('seo-projects');try{let d;try{d=await api('/api/customer/seo/projects')}catch(firstError){if(firstError.status!==403)throw firstError;await api('/api/customer/seo/sync',{method:'POST',body:'{}'});d=await api('/api/customer/seo/projects')}if(d.projects.length)$('begin-project').hidden=true;portalPlan=d.plan||null;portalMetrics={projects:d.projects.length,reports:0,findings:0,actions:0,approved:0,hasAudit:false,hasGrowthPlan:false,activity:[]};box.innerHTML=d.projects.length?d.projects.map(p=>'<div class="item" data-project="'+escapeHtml(p.id)+'"><strong>'+escapeHtml(p.name)+'</strong><span class="muted">'+escapeHtml(p.website)+' · '+escapeHtml(p.report_count)+' reports</span><div class="actions"><button class="btn" data-full-analysis="'+escapeHtml(p.id)+'">Run full SEO analysis</button><button class="btn secondary" data-audit="'+escapeHtml(p.id)+'">Run technical audit</button><button class="btn" data-growth-plan="'+escapeHtml(p.id)+'">Build Growth Plan</button><button class="btn secondary" data-reports="'+escapeHtml(p.id)+'">View reports</button><button class="btn secondary" data-google-connect>Connect Google Search Console</button><button class="btn secondary" data-analytics-connect>Connect Google Analytics</button><button class="btn secondary" data-analytics-disconnect hidden>Disconnect Analytics</button>'+( /^https?:\/\/(www\.)?hayspear\.com(?:\/|$)/i.test(p.website) ? '<button class="btn secondary" data-hayspear-connection>Check BigCommerce connection</button><button class="btn secondary" data-hayspear-products>Load product catalog</button>' : '')+'<button class="btn secondary" data-delete-project="'+escapeHtml(p.id)+'">Delete project</button></div><div class="hayspear-catalog" data-hayspear-catalog></div><details class="project-report-dropdown"><summary>Reports &amp; history · '+escapeHtml(p.report_count)+' reports</summary><div class="project-reports"></div></details></div>').join(''):'<p>No website projects yet.</p>';async function loadHayspearCatalog(card,page=1){const panel=card.querySelector('[data-hayspear-catalog]');if(!panel)return;panel.innerHTML='<p class="muted">Loading BigCommerce products…</p>';try{const r=await api('/api/customer/seo/hayspear/products?page='+page);const products=Array.isArray(r.data)?r.data:[];const pg=r.pagination||{};const history=await api('/api/customer/seo/hayspear/history').catch(()=>({proposals:[]}));const rollbackByProduct=new Map((history.proposals||[]).filter(x=>x.status==='published'&&x.rollbackAvailable).map(x=>[String(x.productId),x.proposalId]));panel.innerHTML='<div class="item"><h4>Hayspear product catalog · Read only</h4><p class="muted">Page '+escapeHtml(pg.currentPage||page)+' · '+escapeHtml(pg.count||products.length)+' products loaded'+(pg.total!=null?' · '+escapeHtml(pg.total)+' total':'')+'</p>'+(products.length?'<div class="table-wrap"><table><thead><tr><th>Product</th><th>SKU</th><th>Page title</th><th>Meta description</th><th>Visibility</th><th>Approval workflow</th></tr></thead><tbody>'+products.map(p=>'<tr><td>'+escapeHtml(p.name||'')+'</td><td>'+escapeHtml(p.sku||'—')+'</td><td>'+escapeHtml(p.pageTitle||'—')+'</td><td>'+escapeHtml(p.metaDescription||'—')+'</td><td>'+((p.isVisible)?'Visible':'Hidden')+'</td><td><button class="btn secondary" data-hayspear-propose="'+escapeHtml(p.id)+'">Generate AI SEO recommendation</button>'+(rollbackByProduct.has(String(p.id))?'<button class="btn secondary" data-hayspear-rollback="'+escapeHtml(p.id)+'" data-proposal-id="'+escapeHtml(rollbackByProduct.get(String(p.id)))+'">Rollback last update</button>':'')+'</td></tr>').join('')+'</tbody></table></div>':'<p>No products were returned on this page.</p>')+'<div class="actions">'+(Number(pg.currentPage||page)>1?'<button class="btn secondary" data-hayspear-page="'+(Number(pg.currentPage||page)-1)+'">Previous</button>':'')+(pg.totalPages&&Number(pg.currentPage||page)<Number(pg.totalPages)?'<button class="btn secondary" data-hayspear-page="'+(Number(pg.currentPage||page)+1)+'">Next page</button>':'')+'</div><p class="muted">Catalog data is read-only. No product fields have been changed.</p></div>';panel.querySelectorAll('[data-hayspear-propose]').forEach(b=>b.addEventListener('click',async()=>{
  const productId=b.dataset.hayspearPropose;b.disabled=true;b.textContent='AI analyzing product…';
  try{
    const proposal=await api('/api/customer/seo/hayspear/products/'+encodeURIComponent(productId)+'/proposal',{method:'POST',body:JSON.stringify({generate:true})});
    const p=proposal.proposal||{},before=p.before||{},after=p.proposed||{},rec=proposal.recommendation||{};
    const review=document.createElement('section');
    review.className='seo-ai-review';
    review.setAttribute('role','region');
    review.setAttribute('aria-label','AI SEO recommendation review');
    const esc=escapeHtml;
    const list=(items,fallback)=>Array.isArray(items)&&items.length?'<ul>'+items.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':'<p class="muted">'+esc(fallback)+'</p>';
    review.innerHTML='<div class="seo-ai-review-head"><div><span class="tag">OWNER REVIEW</span><h3>AI SEO recommendation</h3><p class="muted">'+esc(p.productName||('Product '+productId))+'</p></div><button type="button" class="btn secondary" data-close-seo-review>Close</button></div>'+
      '<div class="seo-ai-review-grid"><article><h4>Current page title</h4><p>'+esc(before.page_title||'(empty)')+'</p></article><article><h4>Proposed page title</h4><p>'+esc(after.page_title||before.page_title||'(unchanged)')+'</p></article><article><h4>Current meta description</h4><p>'+esc(before.meta_description||'(empty)')+'</p></article><article><h4>Proposed meta description</h4><p>'+esc(after.meta_description||before.meta_description||'(unchanged)')+'</p></article></div>'+
      (rec.searchConsole&&rec.searchConsole.available?'<div class="seo-ai-review-section"><h4>Google Search Console · exact product page</h4><div class="seo-gsc-metrics"><span><strong>'+esc(rec.searchConsole.clicks||0)+'</strong> clicks</span><span><strong>'+esc(rec.searchConsole.impressions||0)+'</strong> impressions</span><span><strong>'+esc((Number(rec.searchConsole.ctr||0)*100).toFixed(2))+'%</strong> CTR</span><span><strong>'+esc(rec.searchConsole.averagePosition==null?'—':Number(rec.searchConsole.averagePosition).toFixed(1))+'</strong> avg. position</span></div><p class="muted">'+esc(rec.searchConsole.startDate||'')+' to '+esc(rec.searchConsole.endDate||'')+' · '+esc(rec.searchConsole.pageUrl||'')+'</p>'+(Array.isArray(rec.searchConsole.queries)&&rec.searchConsole.queries.length?'<div class="seo-gsc-queries">'+rec.searchConsole.queries.map(q=>'<div><strong>'+esc(q.query)+'</strong><span>'+esc(q.clicks)+' clicks · '+esc(q.impressions)+' impressions · '+esc((Number(q.ctr||0)*100).toFixed(2))+'% CTR · position '+esc(Number(q.position||0).toFixed(1))+'</span></div>').join('')+'</div>':'<p class="muted">No query rows were returned for this exact product page.</p>')+(Array.isArray(rec.searchConsoleInsights)&&rec.searchConsoleInsights.length?'<h4>Search insights</h4>'+list(rec.searchConsoleInsights,'No search insights supplied.'):'')+'</div>':'<div class="seo-ai-review-section"><h4>Google Search Console evidence</h4><p class="muted">'+esc(rec.searchConsole?.reason||'No exact-page Search Console data was available. Keyword suggestions are based on product data, not measured query performance.')+'</p></div>')+      '<div class="seo-ai-review-section"><h4>Why this recommendation</h4><p>'+esc(rec.rationale||'No rationale returned.')+'</p></div>'+
      '<div class="seo-ai-review-grid"><article><h4>Keyword focus</h4>'+list(rec.keywordFocus,'No keyword focus supplied.')+'</article><article><h4>Evidence used</h4>'+list(rec.evidenceUsed,'Product record only; verify claims against the source listing.')+'</article></div>'+
      '<div class="seo-ai-review-section"><h4>Owner checks before approval</h4>'+list(rec.ownerChecks,'Verify every product specification and fitment claim.')+'</div>'+
      '<p class="seo-ai-review-note">'+esc(proposal.publishingNote||'Preview only. Nothing has been changed.')+'</p>'+
      (proposal.publishingEnabled?'<div class="seo-ai-review-actions"><button type="button" class="btn primary" data-approve-seo-publish>Approve and publish these exact fields</button><span class="muted">Publishing is limited to the verified sandbox.</span></div>':'<div class="seo-ai-review-locked">STAGING PREVIEW ONLY · Publishing is disabled. No Hayspear product fields have been changed.</div>');
    const oldReview=panel.querySelector('.seo-ai-review');if(oldReview)oldReview.remove();
    panel.appendChild(review);
    review.querySelector('[data-close-seo-review]').addEventListener('click',()=>review.remove());
    if(!proposal.publishingEnabled){
      showMessage('seo-project-message','AI recommendation saved for review. Publishing remains locked; no product fields were changed.');
      b.disabled=false;b.textContent='Generate AI SEO recommendation';
      review.scrollIntoView({behavior:'smooth',block:'nearest'});
      return;
    }
    review.querySelector('[data-approve-seo-publish]').addEventListener('click',async()=>{
      if(!confirm('Publish these exact SEO fields to the verified sandbox product?'))return;
      const approve=review.querySelector('[data-approve-seo-publish]');approve.disabled=true;approve.textContent='Publishing and verifying…';
      try{
        const result=await api('/api/customer/seo/hayspear/products/'+encodeURIComponent(productId)+'/publish',{method:'POST',body:JSON.stringify({approved:true,approvalToken:proposal.approvalToken,proposalId:proposal.proposalId})});
        if(!result.published||!result.verified)throw new Error('Publishing did not pass verification. Check the product before retrying.');
        showMessage('seo-project-message','Sandbox SEO update published and verified. Rollback is saved in approval history.');
        await loadHayspearCatalog(card,Number(pg.currentPage||page));
      }catch(e){showMessage('seo-project-message',e.message,true);approve.disabled=false;approve.textContent='Retry publish';}
    });
    review.scrollIntoView({behavior:'smooth',block:'nearest'});
    b.disabled=false;b.textContent='Generate AI SEO recommendation';
    }catch(e){showMessage('seo-project-message',e.message,true);b.disabled=false;b.textContent='Generate AI SEO recommendation'}
}));panel.querySelectorAll('[data-hayspear-rollback]').forEach(b=>b.addEventListener('click',async()=>{
  const productId=b.dataset.hayspearRollback,proposalId=b.dataset.proposalId;
  if(!proposalId){showMessage('seo-project-message','No saved published proposal is available for rollback.',true);return}
  if(!confirm('Restore the previous page title and meta description for product '+productId+'? This requires separate owner approval.'))return;
  b.disabled=true;b.textContent='Rolling back…';
  try{
    const result=await api('/api/customer/seo/hayspear/products/'+encodeURIComponent(productId)+'/rollback',{method:'POST',body:JSON.stringify({approved:true,proposalId})});
    if(!result.rolledBack||!result.verified)throw new Error('Rollback did not pass verification. Check the product before retrying.');
    showMessage('seo-project-message','Previous SEO values restored and verified. The rollback is recorded in history.');
    await loadHayspearCatalog(card,Number(pg.currentPage||page));
  }catch(e){showMessage('seo-project-message',e.message,true);b.disabled=false;b.textContent='Retry rollback'}
}));panel.querySelectorAll('[data-hayspear-page]').forEach(b=>b.addEventListener('click',()=>loadHayspearCatalog(card,Number(b.dataset.hayspearPage))))}catch(e){panel.innerHTML='<p class="notice">'+escapeHtml(e.message)+'</p>'}}box.querySelectorAll('[data-google-connect]').forEach(b=>b.addEventListener('click',async()=>{
 b.disabled=true;b.textContent='Connecting…';
 try{const r=await api('/api/customer/seo/google/connect');if(!r.url)throw new Error('Google authorization link was not returned.');location.href=r.url;}
 catch(e){showMessage('seo-project-message',e.message,true);b.disabled=false;b.textContent='Connect Google Search Console';}
}));
box.querySelectorAll('[data-analytics-connect]').forEach(button=>button.addEventListener('click',async()=>{
 button.disabled=true;
 try {
  const response=await api('/api/customer/seo/analytics/connect',{method:'POST',body:'{}'});
  location.assign(response.url);
 }catch(error){showMessage('seo-project-message',error.message,true);button.disabled=false;}
}));
box.querySelectorAll('[data-analytics-disconnect]').forEach(button=>button.addEventListener('click',async()=>{
 if(!confirm('Disconnect Google Analytics for this workspace? Saved outcome reports will remain available.'))return;
 button.disabled=true;
 try {
  await api('/api/customer/seo/analytics',{method:'DELETE'});
  await loadSeoProjects();
  showMessage('seo-project-message','Google Analytics disconnected.');
 }catch(error){showMessage('seo-project-message',error.message,true);}
 finally{button.disabled=false;}
}));
api('/api/customer/seo/analytics/status').then(result=>{
 box.querySelectorAll('[data-analytics-connect]').forEach(button=>{button.textContent=result.connected?'Reconnect Google Analytics':'Connect Google Analytics';});
 box.querySelectorAll('[data-analytics-disconnect]').forEach(button=>{button.hidden=!result.connected;});
}).catch(()=>{});
try{
 const googleStatus=await api('/api/customer/seo/google/status');
 box.querySelectorAll('[data-google-connect]').forEach(b=>{b.textContent=googleStatus.connected?'Reconnect Google Search Console':'Connect Google Search Console';});
 if(googleStatus.connected)showMessage('seo-project-message',googleStatus.propertyAccess?googleStatus.message:(googleStatus.verificationError?'Google is connected, but property access could not be verified: '+googleStatus.verificationError:googleStatus.message||'Google is connected, but no matching Search Console property access was verified.'),!googleStatus.propertyAccess);
}catch(e){/* Keep project workspace usable when Google has not been connected. */}
box.querySelectorAll('[data-hayspear-connection]').forEach(b=>b.addEventListener('click',async()=>{b.disabled=true;b.textContent='Checking connection…';try{const r=await api('/api/customer/seo/hayspear/connection');showMessage('seo-project-message',r.connected?'BigCommerce connected. Read-only catalog access verified; '+r.sampleCount+' sample product(s) returned. Publishing remains disabled.':'Connection not verified.');b.textContent='Connection verified'}catch(e){showMessage('seo-project-message',e.message,true);b.disabled=false;b.textContent='Retry connection check'}}));box.querySelectorAll('[data-hayspear-products]').forEach(b=>b.addEventListener('click',async()=>{const card=b.closest('[data-project]');b.disabled=true;b.textContent='Loading catalog…';await loadHayspearCatalog(card,1);b.disabled=false;b.textContent='Refresh product catalog'}));box.querySelectorAll('[data-delete-project]').forEach(b=>b.addEventListener('click',async()=>{
 const project=b.closest('[data-project]');
 const projectName=project?.querySelector('strong')?.textContent||'this project';
 if(!confirm('Delete "'+projectName+'" and all reports and monitoring history saved under it? This cannot be undone.'))return;
 b.disabled=true;b.textContent='Deleting…';
 try{
  const result=await api('/api/customer/seo/projects/'+encodeURIComponent(b.dataset.deleteProject),{method:'DELETE'});
  showMessage('seo-project-message','Deleted '+(result.deletedProject?.name||'website project')+' and its saved reports.');
  await loadSeoProjects();await loadMonitoringSettings();
 }catch(e){showMessage('seo-project-message',e.message,true);b.disabled=false;b.textContent='Delete project'}
}));
box.querySelectorAll('[data-audit]').forEach(b=>b.addEventListener('click',async()=>{b.disabled=true;try{const r=await api('/api/customer/seo/projects/'+encodeURIComponent(b.dataset.audit)+'/audit',{method:'POST',body:'{}'});showMessage('seo-project-message','Audit completed: '+r.report.audit.pagesCrawled+' pages crawled and '+r.report.audit.issues.length+' findings.');await loadSeoProjects()}catch(e){showMessage('seo-project-message',e.message,true)}finally{b.disabled=false}}));box.querySelectorAll('[data-full-analysis]').forEach(b=>b.addEventListener('click',async()=>{
 const project=b.closest('[data-project]'),results=project.querySelector('.project-reports'),projectId=b.dataset.fullAnalysis;
 project.querySelector('.project-report-dropdown').open=true;
 const original=b.textContent;b.disabled=true;
 const progress=message=>{results.innerHTML='<div class="notice" role="status">'+escapeHtml(message)+'</div>';};
 try{
  progress('Step 1 of 2 · Crawling the website and checking technical SEO…');
  const started=await api('/api/customer/seo/projects/'+encodeURIComponent(projectId)+'/audit-jobs',{method:'POST',body:'{}'});
  void loadWorkHistory();const deadline=Date.now()+180000;let audit=null;
  while(Date.now()<deadline){
   await new Promise(resolve=>setTimeout(resolve,2000));
   const status=await api('/api/customer/seo/audit-jobs/'+encodeURIComponent(started.jobId));
   if(status.job?.status==='completed'){audit=status.job.result;break;}
   if(status.job?.status==='failed')throw new Error(status.job.error||'The background website audit failed.');
   progress(status.job?.status==='running'?'Step 1 of 2 · Website crawl is running. Collecting pages and technical SEO signals…':'Step 1 of 2 · Audit queued. Preparing the website crawl…');
  }
  if(!audit)throw new Error('The website audit is still running after three minutes. Your job remains saved; retry View reports shortly rather than starting another crawl.');
  const pages=Number(audit.report?.audit?.pagesCrawled)||0,findings=Array.isArray(audit.report?.audit?.issues)?audit.report.audit.issues.length:0;
  if(!pages)throw new Error('The crawl returned no analyzed pages. Check the website URL, robots.txt, sitemap and crawl errors.');
  progress('Step 2 of 2 · '+pages+' pages reviewed and '+findings+' findings recorded. Building your Growth Plan…');
  const growth=await api('/api/customer/seo/projects/'+encodeURIComponent(projectId)+'/growth-plan',{method:'POST',body:'{}'});
  const actions=Array.isArray(growth.report?.actions)?growth.report.actions:[];
  await Promise.all([loadSeoProjects({openReportProjectId:projectId}),loadWorkHistory()]);
  showMessage('seo-project-message','Full SEO analysis completed: '+pages+' pages crawled, '+findings+' findings and '+actions.length+' growth actions saved.');
 }catch(e){progress('Analysis stopped: '+e.message+' No website changes were made.');showMessage('seo-project-message',e.message,true);}
 finally{b.disabled=false;b.textContent=original;}
}));
box.querySelectorAll('[data-growth-plan]').forEach(button=>button.addEventListener('click',async()=>{
 const projectId=button.dataset.growthPlan;
 button.disabled=true;
 button.textContent='Building plan…';
 try{
  const result=await api('/api/customer/seo/projects/'+encodeURIComponent(projectId)+'/growth-plan',{method:'POST',body:'{}'});
  await Promise.all([loadSeoProjects({openReportProjectId:projectId}),loadWorkHistory()]);
  showMessage('seo-project-message',result.existing?'Loaded saved Growth Plan.':'Growth Plan generated and saved.');
 }catch(error){showMessage('seo-project-message',error.message,true);}
 finally{button.disabled=false;button.textContent='Build Growth Plan';}
}));
box.querySelectorAll('[data-approve-seo-action]').forEach(b=>b.addEventListener('click',async()=>{b.disabled=true;b.textContent='Saving approval…';try{const url='/api/customer/seo/projects/'+encodeURIComponent(b.dataset.projectId)+'/growth-plan/'+encodeURIComponent(b.dataset.reportId)+'/actions/'+encodeURIComponent(b.dataset.approveSeoAction)+'/approve';await api(url,{method:'POST',body:JSON.stringify({})});showMessage('seo-project-message','Approval saved. No website changes have been applied.');await loadSeoProjects()}catch(e){showMessage('seo-project-message',e.message,true);b.disabled=false;b.textContent='Approve this action'}}));box.querySelectorAll('[data-prepare-seo-draft]').forEach(b=>b.addEventListener('click',async()=>{b.disabled=true;b.textContent='Preparing draft…';try{const url='/api/customer/seo/projects/'+encodeURIComponent(b.dataset.projectId)+'/growth-plan/'+encodeURIComponent(b.dataset.reportId)+'/actions/'+encodeURIComponent(b.dataset.prepareSeoDraft)+'/draft';const r=await api(url,{method:'POST',body:'{}'});showMessage('seo-project-message',r.existing?'Loaded saved SEO draft.':'SEO draft prepared and saved. Nothing has been published.');await loadSeoProjects()}catch(e){showMessage('seo-project-message',e.message,true);b.disabled=false;b.textContent='Prepare SEO draft'}}));box.querySelectorAll('[data-view-seo-draft]').forEach(b=>b.addEventListener('click',async()=>{try{const r=await api('/api/customer/seo/projects/'+encodeURIComponent(b.dataset.projectId)+'/reports');const report=r.reports.find(x=>x.id===b.dataset.reportId);const action=(report?.payload?.actions||[]).find(a=>a.actionId===b.dataset.viewSeoDraft);if(!action?.draft)throw new Error('Saved draft not found.');const d=action.draft;const panel=document.createElement('div');panel.className='item seo-action-draft';panel.innerHTML='<h4>SEO draft · Owner review required</h4><p>'+escapeHtml(d.summary)+'</p>'+(d.items||[]).map(item=>'<div class="item"><strong>'+escapeHtml(item.targetUrl||'General recommendation')+'</strong>'+(item.titleTag?'<p><b>Title tag:</b> '+escapeHtml(item.titleTag)+'</p>':'')+(item.metaDescription?'<p><b>Meta description:</b> '+escapeHtml(item.metaDescription)+'</p>':'')+(item.h1?'<p><b>H1:</b> '+escapeHtml(item.h1)+'</p>':'')+(item.contentOutline?.length?'<b>Content outline</b><ol>'+item.contentOutline.map(v=>'<li>'+escapeHtml(v)+'</li>').join('')+'</ol>':'')+(item.proposedChange?'<p>'+escapeHtml(item.proposedChange)+'</p>':'')+(item.ownerInputsRequired?.length?'<b>Owner inputs required</b><ul>'+item.ownerInputsRequired.map(v=>'<li>'+escapeHtml(v)+'</li>').join('')+'</ul>':'')+'</div>').join('')+'<p class="muted">Generated '+escapeHtml(d.generatedAt||'')+'. Draft only; no site changes have been applied.</p>';b.closest('.item').appendChild(panel)}catch(e){showMessage('seo-project-message',e.message,true)}}));box.querySelectorAll('[data-reports]').forEach(b=>b.addEventListener('click',async()=>{try{const r=await api('/api/customer/seo/projects/'+encodeURIComponent(b.dataset.reports)+'/reports');const target=b.closest('.item').querySelector('.project-reports');target.innerHTML=renderCustomerSeoReports(r.reports,b.dataset.reports);connectIssues(target,r.reports);const dropdown=b.closest('[data-project]')?.querySelector('.project-report-dropdown');if(dropdown)dropdown.open=true;bindCustomerSeoActionButtons(target)}catch(e){showMessage('seo-project-message',e.message,true)}}));for(const b of box.querySelectorAll('[data-reports]')){try{const r=await api('/api/customer/seo/projects/'+encodeURIComponent(b.dataset.reports)+'/reports');const projectName=b.closest('.item').querySelector('strong')?.textContent||'Website';const latest=latestReports(r.reports);portalMetrics.reports+=r.reports.length;for(const report of r.reports){const payload=report.payload||{};const issues=Array.isArray(payload.issues)?payload.issues:(Array.isArray(payload.audit?.issues)?payload.audit.issues:[]);if(report===latest.audits[0])portalMetrics.findings+=issues.length;if(payload.pagesCrawled||payload.audit?.pagesCrawled||report.report_type==='audit')portalMetrics.hasAudit=true;if(report===latest.plan){portalMetrics.hasGrowthPlan=true;const actions=Array.isArray(payload.actions)?payload.actions:[];portalMetrics.actions+=actions.length;portalMetrics.approved+=actions.filter(a=>['approved','draft_prepared','implementation_plan_ready','implementation_approved'].includes(a.status)).length;}portalMetrics.activity.push({label:(report.report_type||'SEO report').split('_').join(' '),date:new Date(report.created_at).toLocaleString(),detail:projectName+' · '+(issues.length?issues.length+' findings':(payload.actions?.length||0)+' recommendations')});}const card=b.closest('[data-project]'),target=card.querySelector('.project-reports');
target.innerHTML=renderCustomerSeoReports(r.reports,b.dataset.reports);connectIssues(target,r.reports);
bindCustomerSeoActionButtons(target);
if(b.dataset.reports===openReportProjectId)card.querySelector('.project-report-dropdown').open=true;}catch(e){
 portalMetrics.partial=true;
 b.closest('[data-project]').querySelector('.project-reports').textContent='Reports unavailable. Use View reports to retry.';
}}portalMetrics.activity.sort((a,b)=>new Date(b.date)-new Date(a.date));updatePortalOverview();
$('report-warning').hidden=!portalMetrics.partial;
if(portalMetrics.partial)for(const key of ['reports','findings','actions'])$('portal-'+key+'-count').textContent='—';
}catch(e){
 $('report-warning').hidden=false;
 for(const key of ['sites','reports','findings','actions'])$('portal-'+key+'-count').textContent='—';
 box.innerHTML='<p class="muted">'+escapeHtml(e.message)+'</p>'}}let monitoringRequest=0;
async function loadMonitoringSettings(){
 const request=++monitoringRequest,select=$('seo-monitor-project');if(!select)return;
 const previous=select.value,items=[...$('seo-projects').querySelectorAll('[data-project]')];
 select.innerHTML=items.map(el=>'<option value="'+escapeHtml(el.dataset.project)+'">'+escapeHtml(el.querySelector('strong')?.textContent||'Website')+'</option>').join('');
 if(items.some(el=>el.dataset.project===previous))select.value=previous;
 const id=select.value,save=$('seo-monitor-save');save.disabled=true;
 if(!items.length){showMessage('seo-monitor-status','Add a website project before enabling monitoring.');return;}
 try{
  const d=await api('/api/customer/seo/projects/'+encodeURIComponent(id)+'/monitoring');
  if(request!==monitoringRequest||select.value!==id)return;
  $('seo-monitor-enabled').checked=!!d.schedule.enabled;$('seo-monitor-frequency').value=String(d.schedule.frequency_days||7);
  const when=d.schedule.next_run_at?' Next run: '+new Date(d.schedule.next_run_at).toLocaleString():'';
  showMessage('seo-monitor-status',d.schedule.enabled?'Automatic monitoring is enabled.'+when:'Automatic monitoring is off.');save.disabled=false;
 }catch(e){if(request===monitoringRequest)showMessage('seo-monitor-status',e.message,true);}
}
$('seo-monitor-project').addEventListener('change',loadMonitoringSettings);$('seo-monitor-save').addEventListener('click',async()=>{try{const id=$('seo-monitor-project').value;if(!id)throw new Error('Choose a website project first.');const d=await api('/api/customer/seo/projects/'+encodeURIComponent(id)+'/monitoring',{method:'PUT',body:JSON.stringify({enabled:$('seo-monitor-enabled').checked,frequencyDays:Number($('seo-monitor-frequency').value)})});showMessage('seo-monitor-status',d.schedule.enabled?'Automatic monitoring enabled.':'Automatic monitoring paused.')}catch(e){showMessage('seo-monitor-status',e.message,true)}});$('seo-project-form').addEventListener('submit',async e=>{e.preventDefault();try{await api('/api/customer/seo/projects',{method:'POST',body:JSON.stringify({name:$('seo-project-name').value,website:$('seo-project-website').value})});$('seo-project-form').reset();showMessage('seo-project-message','Website project saved.');await loadSeoProjects();await loadMonitoringSettings()}catch(err){showMessage('seo-project-message',err.message,true)}});async function exportCustomerWorkspace(button){
 const original=button.textContent;
 button.disabled=true;
 button.textContent='Preparing export…';
 try{
  const [account,workspace]=await Promise.all([
   api('/api/customer/account'),
   api('/api/customer/seo/projects')
  ]);
  const projects=await Promise.all((workspace.projects||[]).map(async project=>{
   const result=await api('/api/customer/seo/projects/'+encodeURIComponent(project.id)+'/reports');
   return {...project,reports:result.reports||[]};
  }));
  const payload={
   format:'autorevenue-ai-customer-workspace',
   version:1,
   exportedAt:new Date().toISOString(),
   account:{email:account.email,orders:account.orders||[],subscriptions:account.subscriptions||[]},
   plan:workspace.plan||portalPlan||null,
   projects
  };
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});
  const objectUrl=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=objectUrl;
  link.download='autorevenue-ai-workspace-'+new Date().toISOString().slice(0,10)+'.json';
  link.hidden=true;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(objectUrl),1000);
  showMessage('workspace-export-status','Your workspace export has been prepared and downloaded.');
 }catch(error){
  showMessage('workspace-export-status',error.message||'The workspace export could not be prepared.',true);
 }finally{
  button.disabled=false;
  button.textContent=original;
 }
}
async function loadAutomationSettings(){
 try{
  const d=await api('/api/customer/automation/settings');
  $('customer-automation-enabled').checked=Boolean(d.masterEnabled);
  $('customer-automation-level').value=String(d.configuredLevel??d.level??2);
  $('customer-automation-effective').textContent='Effective Level '+d.level+' / 4';
  $('customer-automation-updated').textContent='Saved '+new Date(d.updatedAt).toLocaleString()+'. Platform ceiling: Level '+d.globalCeiling+'.';
  $('customer-automation-status').classList.add('hidden');
 }catch(error){showMessage('customer-automation-status',error.message||'Could not load AI controls.',true)}
}
$('customer-automation-save').addEventListener('click',async()=>{
 const button=$('customer-automation-save'),original=button.textContent;
 button.disabled=true;button.textContent='Saving…';
 try{
  const d=await api('/api/customer/automation/settings',{method:'PUT',body:JSON.stringify({masterEnabled:$('customer-automation-enabled').checked,level:Number($('customer-automation-level').value)})});
  $('customer-automation-effective').textContent='Effective Level '+d.level+' / 4';
  $('customer-automation-updated').textContent='Saved '+new Date(d.updatedAt).toLocaleString()+'. Platform ceiling: Level '+d.globalCeiling+'.';
  showMessage('customer-automation-status',d.masterEnabled?'Your AI controls have been saved. Approval is still required for external actions.':'SEO automation is paused for your workspace.');
 }catch(error){showMessage('customer-automation-status',error.message||'Could not save AI controls.',true)}
 finally{button.disabled=false;button.textContent=original}
});
let workTimer,workPending=false;
const workSummary=$('work-summary');
function updateWorkSummary(summary){
 if(!workSummary)return;
 if(!summary||!['active','completed','needsAttention'].every(k=>Number.isInteger(summary[k])&&summary[k]>=0)){
  workSummary.textContent='Activity unavailable. Refresh to retry.';return;
 }
 const {active,completed,needsAttention}=summary;
 workSummary.textContent=['Recent work (up to 50 items)',needsAttention+(needsAttention===1?' needs attention':' need attention'),active+' active',completed+' completed',
  'Checked '+new Date().toLocaleTimeString(),active?'Updates every 30 seconds while visible':''].filter(Boolean).join(' · ');
 if(active)workTimer=setTimeout(()=>{if(!document.hidden)loadWorkHistory()},30000);
}
document.addEventListener?.('visibilitychange',()=>{
 if(!document.hidden&&token&&workTimer)loadWorkHistory();
});
$('overview-refresh')?.addEventListener('click',()=>loadWorkHistory());
$('view-work')?.addEventListener('click',()=>activatePortalTab('portal-work'));
async function loadWorkHistory(){
 if(workPending)return;
 workPending=true;if(workTimer)clearTimeout(workTimer);workTimer=null;
 if(workSummary)workSummary.textContent='Checking activity…';
 const list=$('customer-work-list');
 try{
  const d=await api('/api/customer/work');updateWorkSummary(d.summary);
  $('customer-work-active').textContent=String(d.summary?.active??'—');
  $('customer-work-completed').textContent=String(d.summary?.completed??'—');
  $('customer-work-attention').textContent=String(d.summary?.needsAttention??'—');
  const items=Array.isArray(d.items)?d.items:[];
  list.innerHTML=items.length?items.map(item=>{
   const status=String(item.status||'unknown').replace(/_/g,' ');
   const detail=item.detail?'<p class="muted">'+escapeHtml(item.detail)+'</p>':'';
   return '<div class="item"><div class="panel-head"><strong>'+escapeHtml(item.title||'Workspace task')+'</strong><span class="tag">'+escapeHtml(status)+'</span></div><p class="muted">'+escapeHtml(item.project||'Your workspace')+' · '+escapeHtml(new Date(item.createdAt).toLocaleString())+'</p>'+detail+'</div>';
  }).join(''):'<p class="muted">No work history yet. Your completed audits and reports will appear here.</p>';
  $('customer-work-status').classList.add('hidden');
 }catch(error){
 if(workTimer)clearTimeout(workTimer);workTimer=null;
 updateWorkSummary(null);
 for(const key of ['active','completed','attention'])$('customer-work-'+key).textContent='—';
 showMessage('customer-work-status',error.message||'Could not load work history.',true);list.innerHTML='<p class="muted">Work history could not be loaded. Try Refresh.</p>'}finally{workPending=false}
}
$('customer-work-refresh').addEventListener('click',()=>loadWorkHistory());
function activatePortalTab(id){const allowed=['portal-overview','seo-workspace','portal-automation','portal-work','portal-service','portal-billing'];if(!allowed.includes(id))id='portal-overview';document.querySelectorAll('[data-portal-tab]').forEach(button=>{const active=button.dataset.portalTab===id;button.classList.toggle('active',active);button.setAttribute('aria-selected',active?'true':'false')});allowed.forEach(viewId=>{const view=$(viewId);if(view)view.hidden=viewId!==id});const target=$(id);if(target)target.scrollIntoView({behavior:'smooth',block:'start'});}
$('export-workspace').addEventListener('click',event=>exportCustomerWorkspace(event.currentTarget));
document.querySelectorAll('[data-portal-tab]').forEach(button=>button.addEventListener('click',()=>activatePortalTab(button.dataset.portalTab)));
const magic=params.get('token');if(magic){history.replaceState({},'',location.pathname);api('/api/customer/verify-link',{method:'POST',body:JSON.stringify({token:magic})}).then(d=>{token=d.token;sessionStorage.setItem(tokenKey,token);load()}).catch(e=>showMessage('request-message',e.message,true))}else if(token){load().then(()=>{if(location.hash==='#seo-workspace')activatePortalTab('seo-workspace');});}})();
