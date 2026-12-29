(()=>{const $=id=>document.getElementById(id);const tokenKey='ar_customer_session';const hayspearRollbackTokens=new Map();const params=new URLSearchParams(location.search);let token=sessionStorage.getItem(tokenKey)||'';
let portalPlan = null;
let portalProjects = [];
const portalReports = new Map();
const reportNumber = new Intl.NumberFormat();
const reportDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });

function displayReportDate(date) {
  return reportDate.format(new Date(date + 'T00:00:00Z'));
}

function renderSearchChart(search) {
  const target = $('portal-search-chart');
  const days = search?.dailyRows || [];
  if (!days.length) {
    target.innerHTML = '<p class="muted">' + (search
      ? 'Daily click data will appear after a new audit with Search Console connected.'
      : 'Connect Search Console and run a technical audit to see your organic search performance.') + '</p>';
    return;
  }
  target.innerHTML = '<canvas width="680" height="245" aria-hidden="true"></canvas>' +
    '<details><summary>View daily click counts</summary><table><thead><tr><th scope="col">Date</th><th scope="col">Clicks</th></tr></thead>' +
    '<tbody>' + days.map(day => '<tr><td>' + escapeHtml(day.date) + '</td><td>' + reportNumber.format(day.clicks) + '</td></tr>').join('') +
    '</tbody></table></details>';
  const context = target.querySelector('canvas').getContext('2d');
  if (!context) return;
  const left = 53, right = 657, top = 15, bottom = 210;
  const maxClicks = Math.max(4, Math.ceil(Math.max(...days.map(day => day.clicks)) / 4) * 4);
  const first = Date.parse(days[0].date), last = Date.parse(days.at(-1).date);
  const dateRange = last - first;
  const points = days.map(day => [
    dateRange ? left + (Date.parse(day.date) - first) / dateRange * (right - left) : (left + right) / 2,
    bottom - day.clicks / maxClicks * (bottom - top)
  ]);
  context.font = '14px system-ui';
  context.strokeStyle = '#dce5f3';
  context.fillStyle = '#465875';
  context.textAlign = 'right';
  for (let line = 0; line <= 4; line++) {
    const y = bottom - line * (bottom - top) / 4;
    context.beginPath();
    context.moveTo(left, y);
    context.lineTo(right, y);
    context.stroke();
    context.fillText(reportNumber.format(line * maxClicks / 4), left - 7, y + 5);
  }
  context.textAlign = 'left';
  context.fillText(displayReportDate(days[0].date), left, bottom + 23);
  if (dateRange) {
    context.textAlign = 'right';
    context.fillText(displayReportDate(days.at(-1).date), right, bottom + 23);
  }
  context.beginPath();
  context.moveTo(...points[0]);
  for (const point of points.slice(1)) context.lineTo(...point);
  context.fillStyle = '#cfe1ff';
  context.lineTo(points.at(-1)[0], bottom);
  context.lineTo(points[0][0], bottom);
  context.closePath();
  context.fill();
  context.beginPath();
  context.moveTo(...points[0]);
  for (const point of points.slice(1)) context.lineTo(...point);
  context.strokeStyle = '#1460e6';
  context.lineWidth = 3;
  context.stroke();
  context.fillStyle = '#1460e6';
  for (const point of [points[0], points.at(-1)]) {
    context.beginPath();
    context.arc(...point, 3.5, 0, Math.PI * 2);
    context.fill();
  }
}

function updatePortalOverview() {
  const selected = $('portal-project').value;
  const reports = portalReports.get(selected);
  const latestAudit = reports?.find(report => report.report_type === 'technical_audit');
  const audit = latestAudit?.payload?.audit || latestAudit?.payload;
  const search = reports?.filter(report => report.report_type === 'technical_audit')
    .map(report => (report.payload?.audit || report.payload)?.integrations?.searchConsole)
    .find(item => item?.available);
  const latestPlan = reports?.find(report => report.report_type === 'growth_plan');
  const actions = (latestPlan?.payload?.actions || []).filter(action =>
    !action.status || ['recommended','implementation_plan_ready'].includes(action.status));
  const action = actions[0];
  $('portal-clicks').textContent = Number.isFinite(search?.clicks) ? reportNumber.format(search.clicks) : '—';
  $('portal-impressions').textContent = Number.isFinite(search?.impressions) ? reportNumber.format(search.impressions) : '—';
  $('portal-crawled').textContent = Number.isFinite(audit?.pagesCrawled) ? reportNumber.format(audit.pagesCrawled) : '—';
  $('portal-findings-count').textContent = Array.isArray(audit?.issues) ? reportNumber.format(audit.issues.length) : '—';
  $('portal-search-period').textContent = search?.startDate && search.endDate
    ? 'Search Console · ' + displayReportDate(search.startDate) + ' – ' + displayReportDate(search.endDate)
    : 'No saved Search Console report';
  $('portal-actions-count').textContent = reports ? actions.length + ' pending' : '—';
  const summary = $('portal-review-summary');
  summary.innerHTML = action
    ? '<div class="portal-attention-row"><strong>' + escapeHtml(action.title) + '</strong><small>' +
      escapeHtml(action.rationale || 'Review the supporting evidence in your saved growth plan.') + '</small></div>'
    : '<p class="muted">' + (latestPlan ? 'No approvals are waiting in your latest growth plan.' : 'Build a growth plan to see recommendations for review.') + '</p>';
  $('portal-review-action').textContent = action ? 'Review proposed change' : 'Open technical workspace';
  renderSearchChart(search);

  const history = (reports || []).slice(0, 6);
  $('portal-activity').innerHTML = history.length
    ? '<table><thead><tr><th scope="col">Activity</th><th scope="col">Result</th><th scope="col">Time</th></tr></thead><tbody>' +
      history.map(report => '<tr><td>' + escapeHtml((report.report_type || 'SEO report').replace(/_/g, ' ')) +
        '</td><td><span class="workspace-chip ready">Report saved</span></td><td>' +
        escapeHtml(new Date(report.created_at).toLocaleString()) + '</td></tr>').join('') + '</tbody></table>'
    : '<p class="muted">' + (selected && !reports ? 'Saved reports could not be loaded.' : 'Your project activity will appear after your first report.') + '</p>';

  const plan = portalPlan || {};
  const limits = plan.limits || {};
  const maxProjects = Number(limits.maxProjects) || 0;
  const maxAudits = Number(limits.auditsPerMonth) || 0;
  $('portal-plan-name').textContent = (plan.name || 'Your SEO service') + (plan.pilot ? ' · Internal pilot' : '');
  $('portal-plan-limits').textContent = [
    maxProjects ? maxProjects + ' website projects' : 'Project access',
    maxAudits ? maxAudits + ' audits per month' : 'Audit allowance',
    limits.monitoring ? 'Monitoring included' : 'Monitoring not included'
  ].join(' · ');
  $('portal-plan-progress').style.width = (maxProjects ? Math.min(100, 100 * portalProjects.length / maxProjects) : 0) + '%';
  $('portal-plan-progress-label').textContent = maxProjects
    ? portalProjects.length + ' of ' + maxProjects + ' website projects used' : 'Your plan usage is shown here.';
  const benefits=$('portal-plan-benefits');
  const hasAudit=[...portalReports.values()].some(items=>items.some(report=>report.report_type==='technical_audit'));
  const hasGrowthPlan=[...portalReports.values()].some(items=>items.some(report=>report.report_type==='growth_plan'));
  $('portal-sites-count').textContent=reportNumber.format(portalProjects.length);
  $('portal-reports-count').textContent=reportNumber.format(portalProjects.reduce((total,project)=>total+(Number(project.report_count)||0),0));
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
 ['Add your website',portalProjects.length?'Website project added':'Create a project so your reports have a home.',portalProjects.length>0],
 ['Run your first review',hasAudit?'Technical review saved':'Run a technical audit to identify issues.',hasAudit],
 ['Build your growth plan',hasGrowthPlan?'Growth plan saved':'Turn findings into prioritized recommendations.',hasGrowthPlan]
 ];
 steps.innerHTML=rows.map((r,i)=>'<div class="step"><span class="step-no">'+(r[2]?'✓':i+1)+'</span><div><strong>'+escapeHtml(r[0])+'</strong><small>'+escapeHtml(r[1])+'</small></div></div>').join('');
 }
}

$('portal-project').addEventListener('change', updatePortalOverview);
$('portal-view-history').addEventListener('click', () => activatePortalTab('portal-work'));
$('portal-review-action').addEventListener('click', () => {
  const selected = $('portal-project').value;
  activatePortalTab('seo-workspace');
  if (!selected) {
    $('seo-project-name').focus();
    return;
  }
  const project = [...$('seo-projects').querySelectorAll('[data-project]')].find(item => item.dataset.project === selected);
  const latestPlan = portalReports.get(selected)?.find(report => report.report_type === 'growth_plan');
  const approval = [...(project?.querySelectorAll('[data-approve-seo-action], [data-approve-implementation]') || [])]
    .find(button => button.dataset.reportId === latestPlan?.id);
  const disclosure = approval?.closest('details');
  if (disclosure) disclosure.open = true;
  (approval?.closest('.item') || project)?.scrollIntoView({ block: 'start' });
  approval?.focus({ preventScroll: true });
});

async function api(url,opts={}){const r=await fetch(url,{...opts,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(opts.headers||{})}});const raw=await r.text();let d={};try{d=raw?JSON.parse(raw):{}}catch{}if(!r.ok){const detail=d.error||d.message||('Server returned HTTP '+r.status+(raw?' · '+raw.replace(/<[^>]*>/g,' ').replace(/\\s+/g,' ').trim().slice(0,180):''));const error=new Error(detail);error.status=r.status;throw error}return d}function showMessage(id,msg,error=false){const el=$(id);el.textContent=msg;el.classList.remove('hidden');el.classList.toggle('error',error)}function escapeHtml(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}$('upgrade').addEventListener('click',async()=>{
 if(!confirm('Continue to Stripe for SEO Super Agent? You will pay $456 today and every month until canceled if you complete checkout.'))return;
 $('upgrade').disabled=true;
 try{
  const session=await api('/api/customer/upgrade',{method:'POST',body:JSON.stringify({confirmMonthlyUsd:456})});
  location.assign(session.url);
 }catch(error){showMessage('upgrade-message',error.message,true);$('upgrade').disabled=false;}
});
$('begin-project').addEventListener('click',()=>{activatePortalTab('seo-workspace');$('seo-project-name').focus()});
async function load(){try{const d=await api('/api/customer/account');$('signin').classList.add('hidden');$('account').classList.remove('hidden');$('account-email').textContent=d.email;
 const accessStatus=$('portal-access-status');
 accessStatus.textContent=({trial:'Trial active',active:'Service active',inactive:'Access inactive'})[d.access]||'Account status unavailable';
 accessStatus.classList.toggle('ready',d.access==='trial'||d.access==='active');
 $('access-info').textContent=d.access==='trial'?'Your free trial ends '+new Date(d.trialEnd).toLocaleString()+'. No automatic charge. Add a website and run an audit to see your first report.':
 d.access==='active'?(d.ending?'Access ends '+new Date(d.paidUntil).toLocaleString():'Your service is active.'):
 d.canUpgrade?'Your trial or subscription has ended. Saved projects remain in your account.':'Check billing to resolve a payment issue or refresh after checkout.';
 $('upgrade').hidden=!d.canUpgrade;
 $('billing').hidden=!d.orders.length&&!d.subscriptions.length;
 $('begin-project').hidden=d.access!=='trial';
 if(params.get('upgrade')==='success' && d.access!=='active')showMessage('upgrade-message','Waiting for Stripe confirmation. Refresh this page shortly.');
 $('orders').innerHTML=d.orders.length?d.orders.map(o=>'<div class="item"><strong>'+escapeHtml(o.productName||'Order')+'</strong><span class="muted">'+escapeHtml(o.createdAt||'')+' · '+escapeHtml(o.paymentStatus||'')+' · '+escapeHtml(o.currency||'')+' '+escapeHtml(o.amountTotal??'')+'</span>'+(o.downloadUrl?'<p><a href="'+escapeHtml(o.downloadUrl)+'">Download purchase</a></p>':'')+'</div>').join(''):'<p>No purchases are currently associated with this account.</p>';$('subscriptions').innerHTML=d.subscriptions.length?d.subscriptions.map(s=>'<div class="item"><strong>'+escapeHtml(s.productName||'Subscription')+'</strong><span class="muted">'+escapeHtml(s.status||'')+'</span></div>').join(''):'<p>No subscriptions found.</p>';if(d.access==='inactive'){activatePortalTab('portal-billing');return;}
 await loadSeoProjects();await loadMonitoringSettings();await loadAutomationSettings();await loadWorkHistory()}catch(e){if(e.status===401||e.message==='Please sign in again.'){token='';sessionStorage.removeItem(tokenKey);$('signin').classList.remove('hidden');$('account').classList.add('hidden');showMessage('request-message','Your secure sign-in session has expired. Request a new link to continue.',true)}else{showMessage('request-message','We could not load your workspace right now. Your sign-in session has been kept. Please retry in a moment. '+e.message,true)}}}$('request-form').addEventListener('submit',async e=>{e.preventDefault();try{await api('/api/customer/request-link',{method:'POST',body:JSON.stringify({email:$('email').value})});showMessage('request-message','Check your inbox for a single-use sign-in link. It expires in 15 minutes.')}catch(err){showMessage('request-message',err.message,true)}});$('billing').addEventListener('click',async()=>{try{const d=await api('/api/customer/billing-portal',{method:'POST',body:'{}'});location.href=d.url}catch(e){showMessage('account-message',e.message,true)}});$('logout').addEventListener('click',async()=>{try{await api('/api/customer/logout',{method:'POST',body:'{}'})}catch{}token='';sessionStorage.removeItem(tokenKey);location.href='/customer-portal.html'});// Both audit entry points use the preexisting tenant-scoped background job.
async function runTechnicalAuditJob(projectId,progress){
 const started=await api('/api/customer/seo/projects/'+encodeURIComponent(projectId)+'/audit-jobs',{method:'POST',body:'{}'});
 if(!started.jobId)throw new Error('The audit did not return a job ID. Check Agent activity before starting another crawl.');
 progress('Audit queued. Preparing the website crawl…');
 const deadline=Date.now()+180000;
 while(Date.now()<deadline){
  await new Promise(resolve=>setTimeout(resolve,2000));
  let status;
  try{status=await api('/api/customer/seo/audit-jobs/'+encodeURIComponent(started.jobId));}
  catch(error){
   if(error.status>=500||error instanceof TypeError){progress('The audit is saved. Reconnecting to check its progress…');continue;}
   throw error;
  }
  if(status.job?.status==='completed'){
   const result=status.job.result;
   if(!result?.report?.audit)throw new Error('Audit finished without a returned report. Check View reports.');
   return result;
  }
  if(status.job?.status==='failed')throw new Error(status.job.error||'The background website audit failed.');
  progress(status.job?.status==='running'?'Website crawl is running. Collecting pages and technical SEO signals…':'Audit queued. Preparing the website crawl…');
 }
 throw new Error('The website audit is still running after three minutes. Your job remains saved; check Agent activity or View reports shortly rather than starting another crawl.');
}
function renderEcommerceAiReadiness(audit) {
  const readiness=audit?.ecommerceAiReadiness;
  if(!readiness)return '<section class="item"><h3>Ecommerce AI Readiness</h3><p class="muted">Run a new technical audit to collect product and crawler evidence.</p></section>';
  const esc=escapeHtml;
  if(!readiness.productPages)return '<section class="item"><h3>Ecommerce AI Readiness</h3><p>No product-page signals were observed in '+esc(readiness.pagesAssessed)+' successfully crawled pages. This is not evidence that the site has no products.</p><p class="footnote">'+esc(readiness.methodology)+'</p></section>';
  const categories=Array.isArray(readiness.categories)?readiness.categories:[];
  const findings=Array.isArray(readiness.findings)?readiness.findings:[];
  return '<section class="item"><h3>Ecommerce AI Readiness</h3><div class="metrics"><div class="metric"><span>Pages with product signals</span><strong>'+esc(readiness.productPages)+'</strong><small>of '+esc(readiness.pagesAssessed)+' successfully crawled pages</small></div><div class="metric"><span>Product JSON-LD pages</span><strong>'+esc(readiness.confirmedProductSchemaPages)+'</strong><small>'+esc(readiness.possibleProductPages)+' possible product pages without Product JSON-LD</small></div><div class="metric"><span>Checks needing review</span><strong>'+esc(readiness.findingsCount)+'</strong><small>Partial, not observed or unknown</small></div></div>'+
    '<h4>Evidence by category</h4><div class="metrics">'+categories.map(c=>'<div class="metric"><span>'+esc(c.label)+'</span><strong>'+esc(c.present)+' / '+esc(readiness.productPages)+'</strong><small>Evidence present · '+esc(c.partial)+' partial · '+esc(c.not_observed)+' not observed · '+esc(c.unknown)+' unknown</small></div>').join('')+'</div>'+
    '<h4>Published crawler policies</h4><p class="muted">Robots.txt: '+esc(String(readiness.robotsState||'unknown').replace(/_/g,' '))+'. Allowed means no disallow was observed, not confirmed access.</p>'+
    '<div class="metrics">'+(readiness.crawlerPolicies||[]).map(c=>'<div class="metric"><span>'+esc(c.agent)+'</span><strong>'+esc(c.blocked)+' blocked</strong><small>'+esc(c.allowed)+' no disallow · '+esc(c.unknown)+' unknown</small></div>').join('')+'</div>'+
    (findings.length?'<details><summary>Review '+esc(findings.length)+' of '+esc(readiness.findingsCount)+' findings and recommended actions</summary>'+findings.map(f=>'<article class="item"><strong>'+esc(f.priority)+' · '+esc(categories.find(c=>c.key===f.category)?.label||f.category)+' · '+esc(String(f.status).replace(/_/g,' '))+'</strong><p class="muted">'+esc(f.url)+'</p><p>'+esc(f.evidence)+'</p><p>'+esc(f.recommendation)+'</p></article>').join('')+'</details>':'<p>All six evidence checks were present in the sampled product pages. Accuracy still requires review.</p>')+
    '<p class="footnote">'+esc(readiness.methodology)+'</p></section>';
}
function renderCustomerSeoReports(reports,projectId){
return reports.length ? reports.map(x => {
const p=x.payload||{};
if(x.report_type==='growth_plan'){
return '<div class="item"><h3>SEO Growth Plan</h3><span class="muted">'+escapeHtml(new Date(x.created_at).toLocaleString())+'</span><p>'+escapeHtml(p.executiveSummary||'')+'</p>'+
(p.dataGaps&&p.dataGaps.length?'<h4>Data gaps</h4><ul>'+p.dataGaps.map(v=>'<li>'+escapeHtml(v)+'</li>').join('')+'</ul>':'')+
'<h4>Prioritized actions</h4>'+(p.actions||[]).map((a,ai)=>'<div class="item"><strong>'+escapeHtml(a.priority)+' · '+escapeHtml(a.title)+'</strong><p>'+escapeHtml(a.rationale)+'</p><p class="muted">Evidence: '+escapeHtml(a.evidence)+'</p><ol>'+(a.steps||[]).map(v=>'<li>'+escapeHtml(v)+'</li>').join('')+'</ol><p class="muted">Validation: '+escapeHtml(a.validation)+' · KPI: '+escapeHtml(a.kpi)+'</p><p class="muted">Status: '+escapeHtml(a.status||'recommended')+'</p>'+(a.status==='approved'?'<p class="muted">Approved '+escapeHtml(a.ownerApprovedAt||'')+'. Website changes have not been applied.</p><button class="btn" data-prepare-seo-draft="'+escapeHtml(a.actionId)+'" data-project-id="'+escapeHtml(projectId)+'" data-report-id="'+escapeHtml(x.id)+'">Prepare SEO draft</button>':a.status==='draft_prepared'?'<p class="muted">Draft prepared for review. No website changes applied.</p><button class="btn secondary" data-view-seo-draft="'+escapeHtml(a.actionId)+'" data-saved-draft="'+escapeHtml(encodeURIComponent(JSON.stringify(a.draft||{})))+'">View saved draft</button><button class="btn" data-create-implementation-plan="'+escapeHtml(a.actionId)+'" data-project-id="'+escapeHtml(projectId)+'" data-report-id="'+escapeHtml(x.id)+'">Create implementation plan</button>':(a.status==='implementation_plan_ready'||a.status==='implementation_approved')?'<p class="muted">Implementation plan: '+escapeHtml(a.implementationPlan?.status||'')+'. No website changes applied.</p><button class="btn secondary" data-view-implementation-plan="'+escapeHtml(a.actionId)+'" data-saved-plan="'+escapeHtml(encodeURIComponent(JSON.stringify(a.implementationPlan||{})))+'">View implementation plan</button>'+(a.status==='implementation_plan_ready'?'<button class="btn" data-approve-implementation="'+escapeHtml(a.actionId)+'" data-project-id="'+escapeHtml(projectId)+'" data-report-id="'+escapeHtml(x.id)+'">Final approval</button>':'<p class="muted">Final approval recorded. Execution is still disabled.</p>'+(/search console|\bgsc\b/i.test(a.title)&&/baseline|reconcil|discrepanc|reporting/i.test(a.title)?'':'<button class="btn secondary" data-refresh-seo-targets="'+escapeHtml(a.actionId)+'" data-project-id="'+escapeHtml(projectId)+'" data-report-id="'+escapeHtml(x.id)+'">Refresh audited page targets</button>')+'<button class="btn" data-validate-seo-action="'+escapeHtml(a.actionId)+'" data-project-id="'+escapeHtml(projectId)+'" data-report-id="'+escapeHtml(x.id)+'">Run read-only validation</button>'):'<button class="btn" data-approve-seo-action="'+escapeHtml(a.actionId||('legacy-'+ai))+'" data-project-id="'+escapeHtml(projectId)+'" data-report-id="'+escapeHtml(x.id)+'">Approve this action</button>')+'</div>').join('')+'</div>';
}
if(x.report_type==='seo_validation'){
if(p.kind==='search_console_baseline')return '<div class="item"><h3>Search Console baseline</h3><strong>'+escapeHtml(p.status)+'</strong><p>'+escapeHtml(p.summary)+'</p><p>No changes were published.</p></div>';
const checks=p.checks||{},pages=Array.isArray(p.pages)?p.pages:[];
return '<div class="item"><h3>Read-only SEO validation</h3><span class="muted">'+escapeHtml(new Date(x.created_at).toLocaleString())+'</span><p><strong>'+escapeHtml(String(p.status||'needs_review').replace('_',' ').toUpperCase())+'</strong> · '+escapeHtml(p.summary||'')+'</p><div class="metrics"><div class="metric"><span>Target pages</span><strong>'+escapeHtml(checks.targetCount||0)+'</strong></div><div class="metric"><span>Pages found</span><strong>'+escapeHtml(checks.pagesFound||0)+'</strong></div><div class="metric"><span>Distinct titles</span><strong>'+(checks.targetCount===1?'N/A':checks.distinctTitles?'Yes':'No')+'</strong></div><div class="metric"><span>Distinct descriptions</span><strong>'+(checks.targetCount===1?'N/A':checks.distinctDescriptions?'Yes':'No')+'</strong></div></div>'+(pages.map(pg=>'<div class="item"><strong>'+escapeHtml(pg.url)+'</strong><p>Title: '+escapeHtml(pg.title||'Missing')+' · '+(checks.targetCount===1?'Not compared':pg.titleUnique?'Unique':'Duplicate')+'</p><p>Description: '+escapeHtml(pg.description||'Missing')+' · '+(checks.targetCount===1?'Not compared':pg.descriptionUnique?'Unique':'Duplicate')+'</p><p class="muted">Content accuracy requires owner review.</p></div>').join(''))+(checks.missingPages?.length?'<p class="error">Not found: '+checks.missingPages.map(escapeHtml).join(', ')+'</p>':'')+'<p class="muted">Search Console: '+escapeHtml(checks.searchConsole||'not checked')+'. No website changes or publishing occurred.</p>'+(p.dataGaps?.length?'<ul>'+p.dataGaps.map(v=>'<li>'+escapeHtml(v)+'</li>').join('')+'</ul>':'')+'</div>';
}
const audit=p.audit||p,score=audit.score||null,graph=audit.linkGraph||{},diag=audit.crawlDiagnostics||{},gsc=audit.integrations?.searchConsole,psi=audit.integrations?.pageSpeed;
return '<div class="item"><strong>'+escapeHtml(String(x.report_type||'report').split('_').join(' '))+'</strong><span class="muted">'+escapeHtml(new Date(x.created_at).toLocaleString())+'</span>'+(score?'<div class="metrics"><div class="metric"><span>Technical health</span><strong>'+escapeHtml(score.value)+'/100</strong><span>'+escapeHtml(score.band)+' · '+escapeHtml(score.confidence)+' confidence</span></div><div class="metric"><span>Pages assessed</span><strong>'+escapeHtml(audit.pagesCrawled||0)+'</strong><span>of up to '+escapeHtml(audit.pageLimit||'configured')+'</span></div><div class="metric"><span>Unique findings</span><strong>'+escapeHtml(score.uniqueFindings||0)+'</strong><span>'+escapeHtml(score.severity?.High||0)+' high · '+escapeHtml(score.severity?.Critical||0)+' critical</span></div><div class="metric"><span>Sitemap coverage</span><strong>'+escapeHtml(graph.sitemapPagesCrawled||0)+'</strong><span>of '+escapeHtml(graph.sitemapUrlsDiscovered||0)+' discovered URLs</span></div></div><p class="muted">'+escapeHtml(score.coverageWarning||'')+'</p><p class="footnote">'+escapeHtml(score.methodology||'')+'</p>':'')+'<p>'+escapeHtml(audit.pagesCrawled||0)+' pages · '+escapeHtml((audit.issues||[]).length)+' findings</p>'+(audit.coverageNote?'<p class="muted">'+escapeHtml(audit.coverageNote)+'</p>':'')+(diag.fetchAttempts!==undefined?'<p class="muted">Fetches: '+escapeHtml(diag.fetchAttempts)+' · Robots blocked: '+escapeHtml(diag.robotsBlocked||0)+' · Fetch errors: '+escapeHtml(graph.fetchErrors||0)+' · Queue remaining: '+escapeHtml(diag.queueRemaining||0)+'</p>':'')+(gsc?.available?'<p class="muted">Search Console · '+escapeHtml(gsc.clicks)+' clicks · '+escapeHtml(gsc.impressions)+' impressions · '+escapeHtml(gsc.startDate)+' to '+escapeHtml(gsc.endDate)+'</p>':'<p class="muted">Search Console: '+escapeHtml(gsc?.reason||'not connected')+'</p>')+(psi?.available?'<p class="muted">Mobile PageSpeed · Performance '+escapeHtml(psi.scores?.performance??'—')+' · SEO '+escapeHtml(psi.scores?.seo??'—')+' · Accessibility '+escapeHtml(psi.scores?.accessibility??'—')+'</p>':'<p class="muted">PageSpeed: '+escapeHtml(psi?.reason||'not tested')+'</p>')+(x.report_type==='technical_audit'?renderEcommerceAiReadiness(audit):'')+'</div>';
}).join('') : '<p>No reports yet.</p>';
}
function bindCustomerSeoActionButtons(container){
container.querySelectorAll('[data-approve-seo-action]').forEach(b=>b.addEventListener('click',async()=>{b.disabled=true;b.textContent='Saving approval…';try{const url='/api/customer/seo/projects/'+encodeURIComponent(b.dataset.projectId)+'/growth-plan/'+encodeURIComponent(b.dataset.reportId)+'/actions/'+encodeURIComponent(b.dataset.approveSeoAction)+'/approve';await api(url,{method:'POST',body:JSON.stringify({})});showMessage('seo-project-message','Approval saved. No website changes have been applied.');await loadSeoProjects()}catch(e){showMessage('seo-project-message',e.message,true);b.disabled=false;b.textContent='Approve this action'}}));
container.querySelectorAll('[data-prepare-seo-draft]').forEach(b=>b.addEventListener('click',async()=>{b.disabled=true;b.textContent='Preparing draft…';try{const url='/api/customer/seo/projects/'+encodeURIComponent(b.dataset.projectId)+'/growth-plan/'+encodeURIComponent(b.dataset.reportId)+'/actions/'+encodeURIComponent(b.dataset.prepareSeoDraft)+'/draft';const r=await api(url,{method:'POST',body:'{}'});showMessage('seo-project-message',r.existing?'Loaded saved SEO draft.':'SEO draft prepared and saved. Nothing has been published.');await loadSeoProjects()}catch(e){showMessage('seo-project-message',e.message,true);b.disabled=false;b.textContent='Prepare SEO draft'}}));
container.querySelectorAll('[data-create-implementation-plan]').forEach(b=>b.addEventListener('click',async()=>{b.disabled=true;b.textContent='Creating plan…';try{await api('/api/customer/seo/projects/'+encodeURIComponent(b.dataset.projectId)+'/growth-plan/'+encodeURIComponent(b.dataset.reportId)+'/actions/'+encodeURIComponent(b.dataset.createImplementationPlan)+'/implementation-plan',{method:'POST',body:'{}'});showMessage('seo-project-message','Implementation plan saved. It has not changed your website.');await loadSeoProjects()}catch(e){showMessage('seo-project-message',e.message,true);b.disabled=false;b.textContent='Create implementation plan'}}));
container.querySelectorAll('[data-approve-implementation]').forEach(b=>b.addEventListener('click',async()=>{if(!confirm('Record final approval for this implementation plan? No website changes will be applied by this approval.'))return;b.disabled=true;b.textContent='Saving approval…';try{await api('/api/customer/seo/projects/'+encodeURIComponent(b.dataset.projectId)+'/growth-plan/'+encodeURIComponent(b.dataset.reportId)+'/actions/'+encodeURIComponent(b.dataset.approveImplementation)+'/implementation-approve',{method:'POST',body:JSON.stringify({})});showMessage('seo-project-message','Final approval recorded. Execution remains disabled; no website changes applied.');await loadSeoProjects()}catch(e){showMessage('seo-project-message',e.message,true);b.disabled=false;b.textContent='Final approval'}}));
container.querySelectorAll('[data-refresh-seo-targets]').forEach(b=>b.addEventListener('click',async()=>{if(!confirm('Replace this action’s saved draft and implementation plan with fresh targets from the existing technical audit? You will need to prepare and approve a new plan. No website changes will be made.'))return;b.disabled=true;b.textContent='Refreshing targets…';try{const url='/api/customer/seo/projects/'+encodeURIComponent(b.dataset.projectId)+'/growth-plan/'+encodeURIComponent(b.dataset.reportId)+'/actions/'+encodeURIComponent(b.dataset.refreshSeoTargets)+'/refresh-targets';const r=await api(url,{method:'POST',body:'{}'});showMessage('seo-project-message','Added '+(r.action?.affectedUrls?.length||0)+' audited page URL(s). Prepare a new draft and implementation plan, then approve it.');await loadSeoProjects()}catch(e){showMessage('seo-project-message',e.message,true);b.disabled=false;b.textContent='Retry target refresh'}}));
container.querySelectorAll('[data-validate-seo-action]').forEach(b=>b.addEventListener('click',async()=>{if(!confirm('Check the approved action and save a read-only report? This will not change or publish website content.'))return;b.disabled=true;b.textContent='Checking evidence…';try{const url='/api/customer/seo/projects/'+encodeURIComponent(b.dataset.projectId)+'/growth-plan/'+encodeURIComponent(b.dataset.reportId)+'/actions/'+encodeURIComponent(b.dataset.validateSeoAction)+'/validate';const r=await api(url,{method:'POST',body:'{}'});const note=document.createElement('p');note.setAttribute('role','status');note.textContent='Saved · '+r.report.summary;b.after(note);b.textContent='Validation saved';await loadWorkHistory()}catch(e){showMessage('seo-project-message',e.message,true);b.disabled=false;b.textContent='Retry read-only validation'}}));
container.querySelectorAll('[data-view-implementation-plan]').forEach(b=>b.addEventListener('click',async()=>{try{const p=JSON.parse(decodeURIComponent(b.dataset.savedPlan||'%7B%7D'));if(!Array.isArray(p.steps))throw new Error('Implementation plan is incomplete.');const panel=document.createElement('div');panel.className='item seo-implementation-plan';panel.innerHTML='<h4>Implementation plan · '+escapeHtml(p.status)+'</h4><p>'+escapeHtml(p.summary)+'</p>'+(p.steps||[]).map(step=>'<div class="item"><strong>'+escapeHtml(step.targetUrl||'General task')+'</strong><p>'+escapeHtml(step.task)+'</p>'+(step.contentOutline?.length?'<b>Content outline</b><ol>'+step.contentOutline.map(v=>'<li>'+escapeHtml(v)+'</li>').join('')+'</ol>':'')+(step.ownerInputsRequired?.length?'<b>Owner inputs required</b><ul>'+step.ownerInputsRequired.map(v=>'<li>'+escapeHtml(v)+'</li>').join('')+'</ul>':'')+(step.validation?.length?'<b>Validation</b><ul>'+step.validation.map(v=>'<li>'+escapeHtml(v)+'</li>').join('')+'</ul>':'')+'</div>').join('')+'<p class="muted">'+escapeHtml(p.approvalRequired||'')+' Not published; execution disabled.</p>';const existing=b.closest('.item').querySelector('.seo-implementation-plan');if(existing)existing.remove();b.closest('.item').appendChild(panel)}catch(e){showMessage('seo-project-message',e.message,true)}}));
container.querySelectorAll('[data-view-seo-draft]').forEach(b=>b.addEventListener('click',async()=>{try{const d=JSON.parse(decodeURIComponent(b.dataset.savedDraft||'%7B%7D'));if(!d||!Array.isArray(d.items))throw new Error('This saved draft is incomplete. Prepare the draft again.');const panel=document.createElement('div');panel.className='item seo-action-draft';panel.innerHTML='<h4>SEO draft · Owner review required</h4><p>'+escapeHtml(d.summary)+'</p>'+(d.items||[]).map(item=>'<div class="item"><strong>'+escapeHtml(item.targetUrl||'General recommendation')+'</strong>'+(item.titleTag?'<p><b>Title tag:</b> '+escapeHtml(item.titleTag)+'</p>':'')+(item.metaDescription?'<p><b>Meta description:</b> '+escapeHtml(item.metaDescription)+'</p>':'')+(item.h1?'<p><b>H1:</b> '+escapeHtml(item.h1)+'</p>':'')+(item.contentOutline?.length?'<b>Content outline</b><ol>'+item.contentOutline.map(v=>'<li>'+escapeHtml(v)+'</li>').join('')+'</ol>':'')+(item.proposedChange?'<p>'+escapeHtml(item.proposedChange)+'</p>':'')+(item.ownerInputsRequired?.length?'<b>Owner inputs required</b><ul>'+item.ownerInputsRequired.map(v=>'<li>'+escapeHtml(v)+'</li>').join('')+'</ul>':'')+'</div>').join('')+'<p class="muted">Generated '+escapeHtml(d.generatedAt||'')+'. Draft only; no site changes have been applied.</p>';const existing=b.closest('.item').querySelector('.seo-action-draft');if(existing)existing.remove();b.closest('.item').appendChild(panel)}catch(e){showMessage('seo-project-message',e.message,true)}}));
}
async function loadSeoProjects(){const box=$('seo-projects');try{let d;try{d=await api('/api/customer/seo/projects')}catch(firstError){if(firstError.status!==403)throw firstError;await api('/api/customer/seo/sync',{method:'POST',body:'{}'});d=await api('/api/customer/seo/projects')}if(d.projects.length)$('begin-project').hidden=true;portalPlan=d.plan||null;
  portalProjects=d.projects;
  const selector=$('portal-project');
  const previous=selector.value;
  selector.replaceChildren();
  if(!portalProjects.length)selector.add(new Option('No sites added',''));
  for(const project of portalProjects)selector.add(new Option(new URL(project.website).hostname,project.id));
  if(portalProjects.some(project=>project.id===previous))selector.value=previous;
  selector.disabled=!portalProjects.length;
  box.innerHTML=d.projects.length?d.projects.map(p=>'<div class="item" data-project="'+escapeHtml(p.id)+'"><strong>'+escapeHtml(p.name)+'</strong><span class="muted">'+escapeHtml(p.website)+' · '+escapeHtml(p.report_count)+' reports</span><div class="actions"><button class="btn" data-full-analysis="'+escapeHtml(p.id)+'">Run full SEO analysis</button><button class="btn secondary" data-audit="'+escapeHtml(p.id)+'">Run technical audit</button><button class="btn" data-growth-plan="'+escapeHtml(p.id)+'">Build Growth Plan</button><button class="btn secondary" data-reports="'+escapeHtml(p.id)+'">View reports</button><button class="btn secondary" data-google-connect>Connect Google Search Console</button>'+( /^https?:\/\/(www\.)?hayspear\.com(?:\/|$)/i.test(p.website) ? '<button class="btn secondary" data-hayspear-connection>Check BigCommerce connection</button><button class="btn secondary" data-hayspear-products>Load product catalog</button>' : '')+'<button class="btn secondary" data-delete-project="'+escapeHtml(p.id)+'">Delete project</button></div><div class="hayspear-catalog" data-hayspear-catalog></div><details class="project-report-dropdown"><summary>Reports &amp; history · '+escapeHtml(p.report_count)+' reports</summary><div class="project-reports"></div></details></div>').join(''):'<p>No website projects yet.</p>';async function loadHayspearCatalog(card,page=1){const panel=card.querySelector('[data-hayspear-catalog]');if(!panel)return;panel.innerHTML='<p class="muted">Loading BigCommerce products…</p>';try{const r=await api('/api/customer/seo/hayspear/products?page='+page);const products=Array.isArray(r.data)?r.data:[];const pg=r.pagination||{};const history=await api('/api/customer/seo/hayspear/history').catch(()=>({proposals:[]}));const rollbackByProduct=new Map((history.proposals||[]).filter(x=>x.status==='published'&&x.rollbackAvailable).map(x=>[String(x.productId),x.proposalId]));panel.innerHTML='<div class="item"><h4>Hayspear product catalog · Read only</h4><p class="muted">Page '+escapeHtml(pg.currentPage||page)+' · '+escapeHtml(pg.count||products.length)+' products loaded'+(pg.total!=null?' · '+escapeHtml(pg.total)+' total':'')+'</p>'+(products.length?'<div class="table-wrap"><table><thead><tr><th>Product</th><th>SKU</th><th>Page title</th><th>Meta description</th><th>Visibility</th><th>Approval workflow</th></tr></thead><tbody>'+products.map(p=>'<tr><td>'+escapeHtml(p.name||'')+'</td><td>'+escapeHtml(p.sku||'—')+'</td><td>'+escapeHtml(p.pageTitle||'—')+'</td><td>'+escapeHtml(p.metaDescription||'—')+'</td><td>'+((p.isVisible)?'Visible':'Hidden')+'</td><td><button class="btn secondary" data-hayspear-propose="'+escapeHtml(p.id)+'">Generate AI SEO recommendation</button>'+(rollbackByProduct.has(String(p.id))?'<button class="btn secondary" data-hayspear-rollback="'+escapeHtml(p.id)+'" data-proposal-id="'+escapeHtml(rollbackByProduct.get(String(p.id)))+'">Rollback last update</button>':'')+'</td></tr>').join('')+'</tbody></table></div>':'<p>No products were returned on this page.</p>')+'<div class="actions">'+(Number(pg.currentPage||page)>1?'<button class="btn secondary" data-hayspear-page="'+(Number(pg.currentPage||page)-1)+'">Previous</button>':'')+(pg.totalPages&&Number(pg.currentPage||page)<Number(pg.totalPages)?'<button class="btn secondary" data-hayspear-page="'+(Number(pg.currentPage||page)+1)+'">Next page</button>':'')+'</div><p class="muted">Catalog data is read-only. No product fields have been changed.</p></div>';panel.querySelectorAll('[data-hayspear-propose]').forEach(b=>b.addEventListener('click',async()=>{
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
box.querySelectorAll('[data-audit]').forEach(b=>b.addEventListener('click',async()=>{
 if(b.disabled)return;
 b.disabled=true;
 const original=b.textContent;
 try{
  b.textContent='Starting audit…';
  const r=await runTechnicalAuditJob(b.dataset.audit,message=>{
   b.textContent='Audit running…';
   showMessage('seo-project-message',message);
  });
  showMessage('seo-project-message','Audit completed: '+r.report.audit.pagesCrawled+' pages crawled and '+r.report.audit.issues.length+' findings.');
  await loadSeoProjects();
  await loadWorkHistory();
 }catch(e){showMessage('seo-project-message',e.message,true)}
 finally{b.disabled=false;b.textContent=original}
}));box.querySelectorAll('[data-full-analysis]').forEach(b=>b.addEventListener('click',async()=>{
 const project=b.closest('[data-project]'),results=project.querySelector('.project-reports'),projectId=b.dataset.fullAnalysis;
 const original=b.textContent;b.disabled=true;
 const progress=message=>{results.innerHTML='<div class="notice" role="status">'+escapeHtml(message)+'</div>';};
 try{
  progress('Step 1 of 2 · Crawling the website and checking technical SEO…');
  const audit=await runTechnicalAuditJob(projectId,message=>progress('Step 1 of 2 · '+message));
  const pages=Number(audit.report?.audit?.pagesCrawled)||0,findings=Array.isArray(audit.report?.audit?.issues)?audit.report.audit.issues.length:0;const health=audit.report?.audit?.score||null;const integrations=audit.report?.audit?.integrations||{},gsc=integrations.searchConsole?.available?integrations.searchConsole:null,psi=integrations.pageSpeed?.available?integrations.pageSpeed:null;
  if(!pages)throw new Error('The crawl returned no analyzed pages. Check the website URL, robots.txt, sitemap and crawl errors.');
  progress('Step 2 of 2 · '+pages+' pages reviewed and '+findings+' findings recorded. Building your Growth Plan…');
  const growth=await api('/api/customer/seo/projects/'+encodeURIComponent(projectId)+'/growth-plan',{method:'POST',body:'{}'});
  const plan=growth.report||{},actions=Array.isArray(plan.actions)?plan.actions:[];
  results.innerHTML='<div class="item"><span class="tag">ANALYSIS COMPLETE</span><h3>SEO Super Agent report</h3><p>'+escapeHtml(plan.executiveSummary||'Your analysis is complete. Review the evidence and recommendations below.')+'</p><div class="metrics"><div class="metric"><span>Pages crawled</span><strong>'+pages+'</strong></div><div class="metric"><span>Technical findings</span><strong>'+findings+'</strong></div><div class="metric"><span>Growth actions</span><strong>'+actions.length+'</strong></div><div class="metric"><span>Technical health</span><strong>'+(health?escapeHtml(health.value)+'/100':'—')+'</strong><span>'+(health?escapeHtml(health.band):'Not scored')+'</span></div><div class="metric"><span>Search Console clicks</span><strong>'+(gsc?escapeHtml(gsc.clicks):'—')+'</strong><span>'+(gsc?escapeHtml(gsc.impressions)+' impressions':'Not connected')+'</span></div><div class="metric"><span>Mobile PageSpeed</span><strong>'+(psi&&psi.scores?.performance!=null?escapeHtml(psi.scores.performance)+'/100':'—')+'</strong><span>'+(psi?'Lighthouse lab score':'Not tested')+'</span></div></div>'+(plan.dataGaps?.length?'<h4>Evidence gaps</h4><ul>'+plan.dataGaps.map(x=>'<li>'+escapeHtml(x)+'</li>').join('')+'</ul>':'')+renderEcommerceAiReadiness(audit.report?.audit)+'<h4>Prioritized action plan</h4>'+(actions.map(a=>'<article class="item"><strong>'+escapeHtml(a.priority)+' · '+escapeHtml(a.title)+'</strong><p>'+escapeHtml(a.rationale)+'</p><p class="muted">Evidence: '+escapeHtml(a.evidence)+'</p><ol>'+(a.steps||[]).map(x=>'<li>'+escapeHtml(x)+'</li>').join('')+'</ol><p class="muted">Validation: '+escapeHtml(a.validation)+' · KPI: '+escapeHtml(a.kpi)+'</p><p class="muted">Owner review required. No website changes have been applied.</p></article>').join('')||'<p>No prioritized actions were returned for this report.</p>')+'<p class="footnote">Search Console: '+(gsc?'connected · '+escapeHtml(gsc.startDate)+' to '+escapeHtml(gsc.endDate):'not available')+'. PageSpeed: '+(psi?'mobile lab test completed':'not available')+'. Field data is shown separately when available. This report does not guarantee rankings or traffic.</p></div>';
  showMessage('seo-project-message','Full SEO analysis completed: '+pages+' pages crawled, '+findings+' findings and '+actions.length+' growth actions saved.');
  await loadSeoProjects();
 }catch(e){progress('Analysis stopped: '+e.message+' No website changes were made.');showMessage('seo-project-message',e.message,true);}
 finally{b.disabled=false;b.textContent=original;}
}));box.querySelectorAll('[data-growth-plan]').forEach(b=>b.addEventListener('click',async()=>{b.disabled=true;b.textContent='Building plan…';try{const r=await api('/api/customer/seo/projects/'+encodeURIComponent(b.dataset.growthPlan)+'/growth-plan',{method:'POST',body:'{}'});const p=r.report,target=b.closest('.item').querySelector('.project-reports');target.innerHTML='<div class="item"><h3>SEO Growth Plan</h3><p>'+escapeHtml(p.executiveSummary)+'</p>'+(p.dataGaps?.length?'<h4>Data gaps</h4><ul>'+p.dataGaps.map(x=>'<li>'+escapeHtml(x)+'</li>').join('')+'</ul>':'')+'<h4>Prioritized actions</h4>'+p.actions.map(a=>'<div class="item"><strong>'+escapeHtml(a.priority)+' · '+escapeHtml(a.title)+'</strong><p>'+escapeHtml(a.rationale)+'</p><p class="muted">Evidence: '+escapeHtml(a.evidence)+'</p><ol>'+a.steps.map(x=>'<li>'+escapeHtml(x)+'</li>').join('')+'</ol><p class="muted">Validation: '+escapeHtml(a.validation)+' · KPI: '+escapeHtml(a.kpi)+'</p><p class="muted">Owner approval required before implementation.</p></div>').join('')+'</div>';showMessage('seo-project-message',r.existing?'Loaded saved Growth Plan.':'Growth Plan generated and saved.');await loadSeoProjects()}catch(e){showMessage('seo-project-message',e.message,true)}finally{b.disabled=false;b.textContent='Build Growth Plan'}}));box.querySelectorAll('[data-approve-seo-action]').forEach(b=>b.addEventListener('click',async()=>{b.disabled=true;b.textContent='Saving approval…';try{const url='/api/customer/seo/projects/'+encodeURIComponent(b.dataset.projectId)+'/growth-plan/'+encodeURIComponent(b.dataset.reportId)+'/actions/'+encodeURIComponent(b.dataset.approveSeoAction)+'/approve';await api(url,{method:'POST',body:JSON.stringify({})});showMessage('seo-project-message','Approval saved. No website changes have been applied.');await loadSeoProjects()}catch(e){showMessage('seo-project-message',e.message,true);b.disabled=false;b.textContent='Approve this action'}}));box.querySelectorAll('[data-prepare-seo-draft]').forEach(b=>b.addEventListener('click',async()=>{b.disabled=true;b.textContent='Preparing draft…';try{const url='/api/customer/seo/projects/'+encodeURIComponent(b.dataset.projectId)+'/growth-plan/'+encodeURIComponent(b.dataset.reportId)+'/actions/'+encodeURIComponent(b.dataset.prepareSeoDraft)+'/draft';const r=await api(url,{method:'POST',body:'{}'});showMessage('seo-project-message',r.existing?'Loaded saved SEO draft.':'SEO draft prepared and saved. Nothing has been published.');await loadSeoProjects()}catch(e){showMessage('seo-project-message',e.message,true);b.disabled=false;b.textContent='Prepare SEO draft'}}));box.querySelectorAll('[data-view-seo-draft]').forEach(b=>b.addEventListener('click',async()=>{try{const r=await api('/api/customer/seo/projects/'+encodeURIComponent(b.dataset.projectId)+'/reports');const report=r.reports.find(x=>x.id===b.dataset.reportId);const action=(report?.payload?.actions||[]).find(a=>a.actionId===b.dataset.viewSeoDraft);if(!action?.draft)throw new Error('Saved draft not found.');const d=action.draft;const panel=document.createElement('div');panel.className='item seo-action-draft';panel.innerHTML='<h4>SEO draft · Owner review required</h4><p>'+escapeHtml(d.summary)+'</p>'+(d.items||[]).map(item=>'<div class="item"><strong>'+escapeHtml(item.targetUrl||'General recommendation')+'</strong>'+(item.titleTag?'<p><b>Title tag:</b> '+escapeHtml(item.titleTag)+'</p>':'')+(item.metaDescription?'<p><b>Meta description:</b> '+escapeHtml(item.metaDescription)+'</p>':'')+(item.h1?'<p><b>H1:</b> '+escapeHtml(item.h1)+'</p>':'')+(item.contentOutline?.length?'<b>Content outline</b><ol>'+item.contentOutline.map(v=>'<li>'+escapeHtml(v)+'</li>').join('')+'</ol>':'')+(item.proposedChange?'<p>'+escapeHtml(item.proposedChange)+'</p>':'')+(item.ownerInputsRequired?.length?'<b>Owner inputs required</b><ul>'+item.ownerInputsRequired.map(v=>'<li>'+escapeHtml(v)+'</li>').join('')+'</ul>':'')+'</div>').join('')+'<p class="muted">Generated '+escapeHtml(d.generatedAt||'')+'. Draft only; no site changes have been applied.</p>';b.closest('.item').appendChild(panel)}catch(e){showMessage('seo-project-message',e.message,true)}}));box.querySelectorAll('[data-reports]').forEach(b=>b.addEventListener('click',async()=>{try{const r=await api('/api/customer/seo/projects/'+encodeURIComponent(b.dataset.reports)+'/reports');const target=b.closest('.item').querySelector('.project-reports');target.innerHTML=renderCustomerSeoReports(r.reports,b.dataset.reports);const dropdown=b.closest('[data-project]')?.querySelector('.project-report-dropdown');if(dropdown)dropdown.open=true;bindCustomerSeoActionButtons(target)}catch(e){showMessage('seo-project-message',e.message,true)}}));portalReports.clear();
 await Promise.all(Array.from(box.querySelectorAll('[data-reports]'),async button=>{
  try{
   const projectId=button.dataset.reports;
   const {reports}=await api('/api/customer/seo/projects/'+encodeURIComponent(projectId)+'/reports');
   portalReports.set(projectId,reports);
   const target=button.closest('[data-project]').querySelector('.project-reports');
   target.innerHTML=renderCustomerSeoReports(reports,projectId);
   bindCustomerSeoActionButtons(target);
  }catch{}
 }));
 updatePortalOverview();
 }catch(e){box.innerHTML='<p class="muted">'+escapeHtml(e.message)+'</p>'}}async function loadMonitoringSettings(){const select=$('seo-monitor-project');if(!select)return;const items=[...$('seo-projects').querySelectorAll('[data-project]')];select.innerHTML=items.map(el=>'<option value="'+escapeHtml(el.dataset.project)+'">'+escapeHtml(el.querySelector('strong')?.textContent||'Website')+'</option>').join('');if(!items.length){$('seo-monitor-status').textContent='Add a website project before enabling monitoring.';$('seo-monitor-status').classList.remove('hidden');return}try{const d=await api('/api/customer/seo/projects/'+encodeURIComponent(select.value)+'/monitoring');$('seo-monitor-enabled').checked=!!d.schedule.enabled;$('seo-monitor-frequency').value=String(d.schedule.frequency_days||7);const when=d.schedule.next_run_at?' Next run: '+new Date(d.schedule.next_run_at).toLocaleString():'';$('seo-monitor-status').textContent=d.schedule.enabled?'Automatic monitoring is enabled.'+when:'Automatic monitoring is off.';$('seo-monitor-status').classList.remove('hidden')}catch(e){showMessage('seo-monitor-status',e.message,true)}}$('seo-monitor-project').addEventListener('change',loadMonitoringSettings);$('seo-monitor-save').addEventListener('click',async()=>{try{const id=$('seo-monitor-project').value;if(!id)throw new Error('Choose a website project first.');const d=await api('/api/customer/seo/projects/'+encodeURIComponent(id)+'/monitoring',{method:'PUT',body:JSON.stringify({enabled:$('seo-monitor-enabled').checked,frequencyDays:Number($('seo-monitor-frequency').value)})});showMessage('seo-monitor-status',d.schedule.enabled?'Automatic monitoring enabled.':'Automatic monitoring paused.')}catch(e){showMessage('seo-monitor-status',e.message,true)}});$('seo-project-form').addEventListener('submit',async e=>{e.preventDefault();try{await api('/api/customer/seo/projects',{method:'POST',body:JSON.stringify({name:$('seo-project-name').value,website:$('seo-project-website').value})});$('seo-project-form').reset();showMessage('seo-project-message','Website project saved.');await loadSeoProjects()}catch(err){showMessage('seo-project-message',err.message,true)}});async function exportCustomerWorkspace(button){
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
async function loadWorkHistory(){
 const list=$('customer-work-list');
 try{
  const d=await api('/api/customer/work');
  $('customer-work-active').textContent=String(d.summary?.active??0);
  $('customer-work-completed').textContent=String(d.summary?.completed??0);
  $('customer-work-attention').textContent=String(d.summary?.needsAttention??0);
  const items=Array.isArray(d.items)?d.items:[];
  list.innerHTML=items.length?items.map(item=>{
   const status=String(item.status||'unknown').replace(/_/g,' ');
   const detail=item.detail?'<p class="muted">'+escapeHtml(item.detail)+'</p>':'';
   return '<div class="item"><div class="panel-head"><strong>'+escapeHtml(item.title||'Workspace task')+'</strong><span class="tag">'+escapeHtml(status)+'</span></div><p class="muted">'+escapeHtml(item.project||'Your workspace')+' · '+escapeHtml(new Date(item.createdAt).toLocaleString())+'</p>'+detail+'</div>';
  }).join(''):'<p class="muted">No work history yet. Your completed audits and reports will appear here.</p>';
  $('customer-work-status').classList.add('hidden');
 }catch(error){showMessage('customer-work-status',error.message||'Could not load work history.',true);list.innerHTML='<p class="muted">Work history could not be loaded. Try Refresh.</p>'}
}
$('customer-work-refresh').addEventListener('click',()=>loadWorkHistory());
function activatePortalTab(id){const allowed=['portal-overview','seo-workspace','portal-automation','portal-work','portal-service','portal-billing'];if(!allowed.includes(id))id='portal-overview';document.querySelectorAll('[data-portal-tab]').forEach(button=>{const active=button.dataset.portalTab===id;button.classList.toggle('active',active);button.setAttribute('aria-selected',active?'true':'false')});allowed.forEach(viewId=>{const view=$(viewId);if(view)view.hidden=viewId!==id});const target=$(id);if(target)window.scrollTo({top:0});}
$('export-workspace').addEventListener('click',event=>exportCustomerWorkspace(event.currentTarget));
document.querySelectorAll('[data-portal-tab]').forEach(button=>button.addEventListener('click',()=>activatePortalTab(button.dataset.portalTab)));
// Link previews and prefetches must not consume single-use login tokens.
const magic=params.get('token');
if(magic){
  history.replaceState({},'',location.pathname);
  params.delete('token');
  const confirm=$('confirm-signin'),button=$('confirm-signin-button'),form=$('request-form');
  form.classList.add('hidden');
  confirm.classList.remove('hidden');
  button.addEventListener('click',async()=>{
    if(button.disabled)return;
    button.disabled=true;
    button.textContent='Signing in…';
    try{
      const d=await api('/api/customer/verify-link',{method:'POST',body:JSON.stringify({token:magic})});
      token=d.token;
      sessionStorage.setItem(tokenKey,token);
      confirm.classList.add('hidden');
      form.classList.remove('hidden');
      await load();
    }catch(e){
      confirm.classList.add('hidden');
      form.classList.remove('hidden');
      showMessage('request-message',e.message+' Request a new secure link to continue.',true);
    }
  });
}else if(token)load()})();