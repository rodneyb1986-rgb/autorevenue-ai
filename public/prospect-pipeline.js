(() => {
  const $ = (selector, root=document) => root.querySelector(selector);
  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const token = () => sessionStorage.getItem('autorevenue_session') || '';
  let leads = [];
  let emailReadiness = null;
  async function request(url, options={}) {
    const response = await fetch(url, { ...options, headers: { 'Content-Type':'application/json', 'Authorization':'Bearer '+token(), ...(options.headers||{}) } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Request failed (HTTP '+response.status+').');
    return data;
  }
  function renderResearch(plan) {
    const box=$('#lead-research-result');
    const list=items=>'<ul>'+((items||[]).map(item=>'<li>'+esc(item)+'</li>').join('')||'<li>None supplied.</li>')+'</ul>';
    box.innerHTML='<article class="record"><div><strong>Ideal customer profile</strong><p>'+esc(plan.idealCustomerProfile)+'</p><strong>Buying signals</strong>'+list(plan.buyingSignals)+'<strong>Disqualifiers</strong>'+list(plan.disqualifiers)+'<strong>Suggested offer angle</strong><p>'+esc(plan.firstOfferAngle)+'</p><strong>Qualification checklist</strong>'+list(plan.qualificationChecklist)+'<strong>Data cautions</strong>'+list(plan.dataCautions)+'</div></article>'+
      '<article class="record"><div><strong>Free public-search queries</strong><p class="muted">Open each query, verify the business and evidence, then add it below. These are search suggestions, not confirmed prospects.</p>'+((plan.searchQueries||[]).map(item=>'<p><a target="_blank" rel="noopener noreferrer" href="https://www.google.com/search?q='+encodeURIComponent(item.query)+'">'+esc(item.label)+': '+esc(item.query)+'</a></p>').join(''))+'</div></article>';
  }
  async function sendEmailSelfTest(button) {
    if(!emailReadiness?.ready){await loadEmailReadiness();}
    if(!emailReadiness?.ready){alert(emailReadiness?.reason||'Email setup is not ready.');return;}
    if(!window.confirm('Send one setup-test email from '+emailReadiness.from+' to your own inbox '+emailReadiness.replyTo+'? No prospect will be contacted.'))return;
    button.disabled=true;
    const status=$('#lead-email-test-status');if(status)status.textContent='Sending test…';
    try{
      const result=await request('/api/leads/email-test',{method:'POST',body:JSON.stringify({approved:true})});
      if(status)status.textContent='Resend accepted the test email for '+result.to+'. Check your inbox and spam folder.';
    }catch(error){if(status)status.textContent=error.message;}
    finally{button.disabled=false;}
  }
  async function loadEmailReadiness() {
    const box=$('#lead-email-status');if(!box)return;
    try{
      emailReadiness=await request('/api/leads/email-status');
      box.className='notice '+(emailReadiness.ready?'success':'warning');
      box.textContent=emailReadiness.ready?'Ready to send from '+emailReadiness.from+' · replies to '+emailReadiness.replyTo+'. Domain '+emailReadiness.domain+' is verified in Resend.':'Sending locked: '+(emailReadiness.reason||'Email configuration is incomplete.')+(emailReadiness.from?' Sender configured as '+emailReadiness.from+'.':'');
      const testButton=$('#lead-email-test');if(testButton)testButton.disabled=!emailReadiness.ready;
    }catch(error){emailReadiness=null;box.className='notice warning';box.textContent='Could not verify email readiness: '+error.message;}
  }
  const emailTestButton=$('#lead-email-test');
  if(emailTestButton)emailTestButton.addEventListener('click',()=>sendEmailSelfTest(emailTestButton));
  function renderLeads() {
    const dueDate=new Date().toISOString().slice(0,10);
    const qualified=leads.filter(x=>['Qualified','Draft ready','Contacted','Replied','Won'].includes(x.stage)).length;
    const drafts=leads.filter(x=>x.outreachDraft).length;
    const due=leads.filter(x=>x.nextFollowUp && x.nextFollowUp<=dueDate && !['Won','Lost'].includes(x.stage)).length;
    $('#lead-total').textContent=leads.length;
    $('#lead-qualified').textContent=qualified;
    $('#lead-drafts').textContent=drafts;
    $('#lead-due').textContent=due;
    $('#lead-won').textContent=leads.filter(x=>x.stage==='Won').length;
    const box=$('#lead-list');
    if(!leads.length){box.innerHTML='<div class="empty">No prospects saved yet. Start with a public search, verify a business and add it above.</div>';return;}
    const stages=['New','Qualified','Draft ready','Contacted','Replied','Won','Lost'];
    box.innerHTML=leads.map(lead=>'<article class="record lead-record"><div class="lead-record-main"><div class="panel-head"><strong>'+esc(lead.businessName)+'</strong><span class="tag">Fit '+esc(lead.fitScore||0)+'/100</span></div>'+
      (lead.website?'<p><a target="_blank" rel="noopener noreferrer" href="'+esc(lead.website)+'">'+esc(lead.website)+'</a></p>':'')+
      '<p>'+esc([lead.contactName,lead.email,lead.phone].filter(Boolean).join(' · '))+'</p>'+
      '<small>Source: '+esc(lead.source||'Not recorded')+(lead.sourceUrl?' · <a target="_blank" rel="noopener noreferrer" href="'+esc(lead.sourceUrl)+'">evidence source</a>':'')+' · Added '+esc(new Date(lead.createdAt).toLocaleDateString())+'</small>'+
      (lead.evidence?'<p><b>Observed evidence:</b> '+esc(lead.evidence)+'</p>':'')+
      '<div class="form-grid lead-controls"><label>Stage<select data-lead-stage="'+esc(lead.id)+'">'+stages.map(stage=>'<option '+(lead.stage===stage?'selected':'')+'>'+stage+'</option>').join('')+'</select></label><label>Next follow-up<input type="date" data-lead-followup="'+esc(lead.id)+'" value="'+esc(lead.nextFollowUp||'')+'"></label></div>'+
      '<label>Notes<textarea rows="2" data-lead-notes="'+esc(lead.id)+'">'+esc(lead.notes||'')+'</textarea></label>'+
      '<div class="button-row"><button class="btn secondary" type="button" data-lead-draft-button="'+esc(lead.id)+'">Prepare outreach draft</button><span class="muted" data-lead-status="'+esc(lead.id)+'">Draft only · not sent</span></div>'+
      (lead.outreachDraft?'<label>Outreach draft — review and edit<textarea rows="6" data-lead-draft="'+esc(lead.id)+'">'+esc(lead.outreachDraft)+'</textarea></label><button class="mini" type="button" data-lead-save-draft="'+esc(lead.id)+'">Save draft edits</button>'+(lead.outreachSentAt?'<p class="notice success">Sent '+esc(new Date(lead.outreachSentAt).toLocaleString())+' · Resend ID '+esc(lead.outreachMessageId||'recorded')+'</p>':(lead.email?'<button class="btn primary" type="button" data-lead-send="'+esc(lead.id)+'">Review &amp; approve email send</button>':'<p class="muted">Add a verified public business email to enable sending.</p>')):'')+
      '</div></article>').join('');
  }
  async function loadMarketingMetrics() {
    const box=$('#lead-funnel');if(!box)return;
    try{
      const data=await request('/api/marketing/metrics'),t=data.totals||{},w=data.last7Days||{};
      const rows=[['Page views',t.pageViews||0],['CTA clicks',t.ctaClicks||0],['Form views',t.formViews||0],['Lead submissions',t.leadSubmissions||0],['Visitor-to-lead rate',t.conversionRatePercent==null?'—':t.conversionRatePercent+'%']];
      box.innerHTML=rows.map(row=>'<article class="metric"><span>'+esc(row[0])+'</span><strong>'+esc(row[1])+'</strong></article>').join('')+
        '<p class="muted">Last 7 days: '+esc(w.pageViews||0)+' page views · '+esc(w.leadSubmissions||0)+' submissions · '+esc(w.conversionRatePercent==null?'—':w.conversionRatePercent+'%')+' conversion rate. '+esc(data.window||'')+'</p>';
    }catch(error){box.innerHTML='<p class="muted">Marketing metrics unavailable: '+esc(error.message)+'</p>';}
  }
  async function loadLeads() {
    const box=$('#lead-list');if(!box)return;
    if(!token()){box.innerHTML='<div class="empty">Sign in to load the private prospect pipeline.</div>';return;}
    box.innerHTML='<div class="empty">Loading prospects…</div>';
    try{const data=await request('/api/leads');leads=data.leads||[];renderLeads();loadMarketingMetrics();loadEmailReadiness();}
    catch(error){box.innerHTML='<div class="empty">'+esc(error.message)+'</div>';}
  }
  document.addEventListener('click', event => {
    const nav=event.target.closest('[data-view="leads"]');
    if(nav) setTimeout(loadLeads,0);
    const refresh=event.target.closest('#lead-refresh');
    if(refresh)loadLeads();
    const research=event.target.closest('#lead-research-run');
    if(research)runResearch();
    const draft=event.target.closest('[data-lead-draft-button]');
    if(draft)makeDraft(draft.dataset.leadDraftButton,draft);
    const saveDraft=event.target.closest('[data-lead-save-draft]');
    if(saveDraft)persistDraft(saveDraft.dataset.leadSaveDraft,saveDraft);
    const send=event.target.closest('[data-lead-send]');
    if(send)sendLeadEmail(send.dataset.leadSend,send);
  });
  document.addEventListener('change', async event => {
    const el=event.target;
    const id=el.dataset.leadStage||el.dataset.leadFollowup;
    if(!id)return;
    const patch=el.dataset.leadStage?{stage:el.value}:{nextFollowUp:el.value};
    await patchLead(id,patch,el);
  });
  document.addEventListener('click', event => {
    const saveNotes=event.target.closest('[data-lead-save-notes]');
    if(saveNotes)persistNotes(saveNotes.dataset.leadSaveNotes,saveNotes);
  });
  document.addEventListener('focusout', event => {
    const el=event.target;
    if(el.matches('[data-lead-notes]'))persistNotes(el.dataset.leadNotes,el);
  });
  async function patchLead(id,patch,el) {
    try{const data=await request('/api/leads/'+encodeURIComponent(id),{method:'PATCH',body:JSON.stringify(patch)});const index=leads.findIndex(x=>x.id===id);if(index>=0)leads[index]=data.lead;renderLeads();}
    catch(error){alert(error.message);if(el)el.focus();}
  }
  async function persistNotes(id,el) {
    if(el.dataset.savedValue===el.value)return;
    try{const data=await request('/api/leads/'+encodeURIComponent(id),{method:'PATCH',body:JSON.stringify({notes:el.value})});const index=leads.findIndex(x=>x.id===id);if(index>=0)leads[index]=data.lead;el.dataset.savedValue=el.value;}
    catch(error){alert(error.message);}
  }
  async function persistDraft(id,button) {
    const field=$('[data-lead-draft="'+CSS.escape(id)+'"]');
    if(!field)return;
    button.disabled=true;
    try{const data=await request('/api/leads/'+encodeURIComponent(id),{method:'PATCH',body:JSON.stringify({outreachDraft:field.value})});const index=leads.findIndex(x=>x.id===id);if(index>=0)leads[index]=data.lead;const status=$('[data-lead-status="'+CSS.escape(id)+'"]');if(status)status.textContent='Draft saved · not sent';}
    catch(error){alert(error.message);}
    finally{button.disabled=false;}
  }
  async function sendLeadEmail(id,button) {
    const lead=leads.find(x=>x.id===id),field=$('[data-lead-draft="'+CSS.escape(id)+'"]');
    if(!lead||!field)return;
    const draft=field.value.trim();
    if(!emailReadiness?.ready){await loadEmailReadiness();if(!emailReadiness?.ready){alert(emailReadiness?.reason||'Email sending is not ready.');return;}}
    const confirmed=window.confirm('Send this email only after reviewing the full draft above.\n\nFrom: '+emailReadiness.from+'\nTo: '+lead.email+'\n\nApprove and send this one email now?');
    if(!confirmed)return;
    button.disabled=true;const status=$('[data-lead-status="'+CSS.escape(id)+'"]');if(status)status.textContent='Sending approved email…';
    try{
      const data=await request('/api/leads/'+encodeURIComponent(id)+'/send',{method:'POST',body:JSON.stringify({approved:true,draft})});
      const index=leads.findIndex(x=>x.id===id);if(index>=0)leads[index]=data.lead;
      renderLeads();alert('Email sent to '+data.to+' from '+data.from+'.');
    }catch(error){if(status)status.textContent=error.message;else alert(error.message);}
    finally{button.disabled=false;}
  }
  async function makeDraft(id,button) {
    const status=$('[data-lead-status="'+CSS.escape(id)+'"]');button.disabled=true;if(status)status.textContent='Preparing draft…';
    try{const data=await request('/api/leads/'+encodeURIComponent(id)+'/draft',{method:'POST',body:JSON.stringify({offer:$('#lead-research-offer').value})});const index=leads.findIndex(x=>x.id===id);if(index>=0)leads[index]=data.lead;renderLeads();}
    catch(error){if(status)status.textContent=error.message;else alert(error.message);}
    finally{button.disabled=false;}
  }
  async function runResearch() {
    const button=$('#lead-research-run'),status=$('#lead-research-status');
    const niche=$('#lead-research-niche').value.trim(),geography=$('#lead-research-geography').value.trim(),offer=$('#lead-research-offer').value.trim();
    if(!niche){status.textContent='Enter a target niche or industry first.';return;}
    button.disabled=true;status.textContent='Building the ideal-customer profile and free search plan…';
    try{const data=await request('/api/leads/research-plan',{method:'POST',body:JSON.stringify({niche,geography,offer})});renderResearch(data.plan);status.textContent='Research plan ready. No prospects were scraped or contacted.';}
    catch(error){status.textContent=error.message;}
    finally{button.disabled=false;}
  }
  $('#lead-create-form')?.addEventListener('submit',async event=>{
    event.preventDefault();const form=event.currentTarget,button=form.querySelector('button[type="submit"]'),status=$('#lead-create-status');
    const payload={businessName:$('#lead-business').value,website:$('#lead-website').value,email:$('#lead-email').value,contactName:$('#lead-contact').value,phone:$('#lead-phone').value,niche:$('#lead-niche').value,source:$('#lead-source').value,sourceUrl:$('#lead-source-url').value,fitScore:Number($('#lead-fit').value),evidence:$('#lead-evidence').value};
    button.disabled=true;status.textContent='Saving prospect…';
    try{const data=await request('/api/leads',{method:'POST',body:JSON.stringify(payload)});leads.unshift(data.lead);renderLeads();form.reset();$('#lead-fit').value='50';status.textContent='Prospect saved.';}
    catch(error){status.textContent=error.message;}
    finally{button.disabled=false;}
  });
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{if(!$('#view-leads')?.classList.contains('hidden'))loadLeads();});
  else if(!$('#view-leads')?.classList.contains('hidden'))loadLeads();
})();