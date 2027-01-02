'use strict';
(()=>{
 const panel=document.getElementById('owner-metadata');
 const list=panel.querySelector('div'),status=panel.querySelector('[role=status]');
 const route='/api/admin/owner-metadata';
 let busy=false;
 function element(parent,tag,text){
  const el=document.createElement(tag);el.textContent=text;parent.append(el);return el;
 }
 function link(parent,url){
  const a=element(parent,'a',url);a.href=url;a.target='_blank';a.rel='noopener';
 }
 async function verify(row,restore=false){
  const response=await fetch(row.url,{cache:'no-store',redirect:'error',credentials:'omit'});
  if(!response.ok)throw Error('Page unavailable');
  const html=await response.text();
  const expected=restore?row.before:row.preview;
  return expected.every(tag=>tag&&html.includes(tag));
 }
 function control(parent,label,handler){
  const b=element(parent,'button',label);b.type='button';b.className='btn secondary';
  b.onclick=async()=>{
   if(busy)return;
   busy=true;b.disabled=true;
   try{await handler()}catch{status.textContent='Could not confirm the result. Reload history before retrying.'}
   finally{busy=false;b.disabled=false}
  };
 }
 async function change(row,undo){
  const action=undo?'rollback':'publish';
  if(!confirm((undo?'Remove this override and serve the current source page':'Publish the two previewed tags')+' on '+row.url+'?'))return;
  status.textContent='Saving…';
  const payload=undo?{id:row.id}:{key:row.key,sourceHash:row.sourceHash};
  const result=await api(route+'/'+action,{method:'POST',body:JSON.stringify({...payload,confirm:action})});
  if(!result.id&&!result.ok)throw Error('No receipt');
  let note='Saved. Live verification is pending. Check the page before continuing.';
  try{
   if(await verify(row,undo))note=undo?'Rollback verified on the public page.':'Published and verified both tags on the public page.';
  }catch{}
  await refresh();status.textContent=note;
 }
 async function refresh(){
  const session=token;
  list.replaceChildren();status.textContent='Checking approved plans…';
  const data=await api(route);
  if(!session||session!==token)return;
  const reasons={
   paused:'Check the project automation switch and SEO level. Level 2 is required.',
   empty:'No actions were saved. Review the source audit.',
   audit:'The source audit is missing. Run a technical audit and build a new plan.',
   review:'Review this action in the Growth Plan before preparing a draft.',
   draft:'Prepare a draft from the approved action.',
   other:'This is not a title and description draft. Review the task in the Growth Plan and use read-only validation where available.',
   plan:'Review the saved draft and create its implementation plan.',
   approval:'Review the implementation plan and give final approval if correct.',
   site:'The approved site differs from the project. Check the project address.',
   scope:'Choose an audited AutoRevenue AI homepage, service page or supported guide.',
   target:'The audited page, draft and approved step must use the same URL.',
   inputs:'Open the implementation plan to review missing owner inputs.',
   duplicate:'Multiple draft items target this page. Prepare one version for review.',
   copy:'Both fields need complete plain text without placeholders.',
   length:'Shorten the title to 60 characters or fewer and the description to 155 or fewer.',
   unchanged:'The source already contains these tags.',
   source:'Could not safely identify the page tags. Check the source before retrying.',
   reverted:'Previously rolled back. A new approval is required.',
   active:'A change is already saved for this page. Check publication history.'
  };
  const blocked=data.blocked||[];
  status.textContent=data.candidates.length+' ready to publish · '+blocked.length+' other results from the latest 30 owner plans.';
  if(!blocked.length&&!data.candidates.length)element(list,'p','No matching owner plans found. Check that your project is https://autorevenueai.com and has a saved Growth Plan under the owner account.');
  if(blocked.length){
   const details=element(list,'details','');
   details.open=!data.candidates.length;
   element(details,'summary','Why changes are unavailable');
   for(const row of blocked){
    const card=element(details,'article','');
    element(card,'strong',row.name);
    if(row.url)element(card,'p',new URL(row.url).pathname);
    element(card,'p',reasons[row.reason]||'Review this action in the Growth Plan.');
   }
  }
  const portal=element(list,'a','Open website projects and Growth Plans');
  portal.href='/customer-portal.html#seo-workspace';
  for(const row of data.candidates){
   const card=element(list,'article','');
   element(card,'h3',row.name);link(card,row.url);
   element(card,'p','Approved '+new Date(row.approved).toLocaleString());
   element(card,'strong','Current source');element(card,'p',row.before.join(' '));
   element(card,'strong','Proposed');element(card,'p',row.preview.join(' '));
   control(card,'Publish these tags',()=>change(row,false));
  }
  if(data.history.length)element(list,'h3','Publication history');
  for(const row of data.history){
   const card=element(list,'article','');
   link(card,row.url);
   element(card,'p',new Date(row.at).toLocaleString()+' · '+(row.reverted?'Rolled back':row.stale?'Source changed. Override suspended.':'Override saved'));
   element(card,'p',row.after.titleTag+' · '+row.after.metaDescription);
   if(row.reverted)continue;
   if(!row.stale)control(card,'Check public page',async()=>{
    const encoded=document.createElement('div');
    const escape=value=>{encoded.textContent=value.replace(/\s+/g,' ').trim();return encoded.innerHTML.replace(/"/g,'&quot;').replace(/'/g,'&#39;')};
    const preview=['<title>'+escape(row.after.titleTag)+'</title>','<meta name="description" content="'+escape(row.after.metaDescription)+'">'];
    status.textContent=await verify({...row,preview})?'Both tags verified.':'Live page differs. Review before continuing.';
   });
   control(card,'Roll back',()=>change(row,true));
  }
 }
 control(panel,'Load approved plans and history',refresh);
 new MutationObserver(()=>{if(document.getElementById('app').classList.contains('hidden')){list.replaceChildren();status.textContent='';panel.open=false}})
 .observe(document.getElementById('app'),{attributes:true,attributeFilter:['class']});
})();
