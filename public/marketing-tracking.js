(() => {
  const params=new URLSearchParams(location.search);
  const attribution={
    utmSource:(params.get('utm_source')||'').slice(0,120),
    utmMedium:(params.get('utm_medium')||'').slice(0,120),
    utmCampaign:(params.get('utm_campaign')||'').slice(0,160)
  };
  const sendEvent=eventName=>{
    const payload={eventName,pagePath:location.pathname,referrerHost:(()=>{try{return document.referrer?new URL(document.referrer).hostname:''}catch{return ''}})(),...attribution};
    fetch('/api/marketing/events',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),keepalive:true}).catch(()=>{});
  };
  document.getElementById('year').textContent=new Date().getFullYear();
  sendEvent('page_view');
  document.addEventListener('click',event=>{
    const link=event.target.closest('a');
    if(!link)return;
    if(link.matches('[href="#pricing"]'))sendEvent('pricing_click');
    if(link.matches('[href="#request-demo"],[data-track="demo"]'))sendEvent('demo_click');
  });
  const form=document.getElementById('public-lead-form');
  if(form){
    const status=document.getElementById('public-lead-status');
    if('IntersectionObserver' in window){
      const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){sendEvent('lead_form_view');observer.disconnect();}});
      observer.observe(form);
    }
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      const button=form.querySelector('button[type="submit"]')||form.querySelector('button');
      const values=Object.fromEntries(new FormData(form).entries());
      values.consent=form.elements.consent.checked;
      values.pageUrl=location.origin+location.pathname;
      Object.assign(values,attribution);
      button.disabled=true;status.textContent='Sending your request…';
      try{
        const response=await fetch('/api/public/leads',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(values)});
        const result=await response.json().catch(()=>({}));
        if(!response.ok)throw new Error(result.error||'Your request could not be submitted.');
        form.reset();status.textContent='Thank you. Your request has been received. We will review it before responding.';
      }catch(error){status.textContent=error.message;}
      finally{button.disabled=false;}
    });
  }
})();