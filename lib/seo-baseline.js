'use strict';
function baselineAction(title){
  return /search console|\bgsc\b/i.test(title) && /baseline|reconcil|discrepanc|reporting/i.test(title);
}
async function baseline({source,site,accessToken,report}){
  const {siteUrl,startDate,endDate}=source;
  const args={siteUrl,startDate,endDate,accessToken};
  const first=await report(args);
  const second=await report(args);
  const home=new URL('/',site).href;
  const page=r=>r.pageRows.find(x=>x.page===home);
  const result=await fetch('https://searchconsole.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(siteUrl)+'/searchAnalytics/query',{
    method:'POST',headers:{authorization:'Bearer '+accessToken,'content-type':'application/json'},
    body:JSON.stringify({startDate,endDate,type:'web',dataState:'final',aggregationType:'byPage',
      dimensionFilterGroups:[{filters:[{dimension:'page',operator:'equals',expression:home}]}]}),
    signal:AbortSignal.timeout(20000)
  });
  if(!result.ok)throw Error('Page filter unavailable');
  const filtered=(await result.json()).rows?.[0];
  const same=(a,b)=>Number.isFinite(a?.clicks)&&Number.isFinite(a?.impressions)&&a.clicks===b?.clicks&&a.impressions===b?.impressions;
  const consistent=same(first,second)&&same(page(first),page(second))&&same(filtered,page(first));
  const stats=x=>({clicks:x?.clicks??null,impressions:x?.impressions??null});
  const fmt=x=>x?.clicks==null?'unavailable':x.clicks+' clicks and '+x.impressions+' impressions';
  return {kind:'search_console_baseline',status:consistent?'passed':'needs_review',
    summary:siteUrl+' · '+startDate+' to '+endDate+'. Property totals from Google: '+fmt(first)+'. Homepage: '+fmt(filtered)+'. '+
      (consistent?'Both exports and the homepage check were consistent.':'The exports or homepage check were missing or inconsistent. Review before comparing periods.')+
      (source.aggregation?'':' The previous summary used visible queries only.'),
    checks:{siteUrl,startDate,endDate,searchType:'web',dataState:'final',aggregation:'byProperty',homepage:home,
      original:stats(source),first:stats(first),repeat:stats(second),homepageRow:stats(page(first)),repeatHomepage:stats(page(second)),filteredHomepage:stats(filtered)}};
}
module.exports={baselineAction,baseline};
