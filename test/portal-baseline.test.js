const test=require('node:test');
const assert=require('node:assert/strict');
const {baseline,baselineAction}=require('../lib/seo-baseline');
test('portal has six valid tabs, including AI controls',()=>{
 const html=require('node:fs').readFileSync('public/customer-portal.html','utf8');
 const tabs=[...html.matchAll(/<button [^<>]*data-portal-tab="([^"]+)"[^<>]*>/g)].map(m=>m[1]);
 assert.equal(new Set(tabs).size,6);
 assert.ok(tabs.includes('portal-automation'));
 for(const tab of tabs)assert.ok(html.includes('id="'+tab+'"'));
});
test('single homepage baseline compares two property exports and a filtered page without changing the plan',async t=>{
 assert.ok(baselineAction('Establish a consistent Search Console baseline'));
 const source={siteUrl:'sc-domain:example.org',startDate:'2026-11-22',endDate:'2026-12-20',clicks:0,impressions:79};
 const page={page:'https://example.org/',clicks:14,impressions:46};
 let calls=0;
 const report=async args=>{calls++;assert.equal(args.startDate,source.startDate);return {clicks:16,impressions:100,pageRows:[page]}};
 let clicks=14;
 t.mock.method(global,'fetch',async(url,options)=>{
  const body=JSON.parse(options.body);
  assert.equal(body.dimensionFilterGroups[0].filters[0].expression,page.page);
  return Response.json({rows:[{...page,clicks}]});
 });
 const args={source,site:page.page,accessToken:'fixture',report};
 const result=await baseline(args);
 assert.equal(result.status,'passed');
 assert.equal(calls,2);
 assert.equal(result.checks.original.clicks,0);
 clicks=0;
 assert.equal((await baseline(args)).status,'needs_review');
});
test('Google summary uses property aggregate instead of visible query rows',async t=>{
 const {searchConsoleReport}=require('../lib/seo-google');
 const siteUrl='sc-domain:example.org';
 t.mock.method(global,'fetch',async(url,opts)=>{
  if(!opts.body)return Response.json({siteEntry:[{siteUrl}]});
  const body=JSON.parse(opts.body);
  return Response.json({rows:[{clicks:body.aggregationType==='byProperty'?16:0,impressions:100,ctr:0.16,position:3}]});
 });
 const data=await searchConsoleReport({siteUrl,accessToken:'fixture',startDate:'2026-11-22',endDate:'2026-12-20'});
 assert.equal(data.clicks,16);
 assert.equal(data.queryTotals.clicks,0);
});
