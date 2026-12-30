'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { comparisonWindows, evidencePages, pageSearchReport, pageAnalyticsReport } = require('../lib/seo-page-outcomes');

const site = 'https://shop.example/';
const windows = comparisonWindows('2026-11-10', 7, Date.parse('2026-11-25'));
const pages = evidencePages({pages:[{
  url:site+'part?a=1',resolvedUrl:site+'part-123/',canonical:'/part-123/',status:200,title:'Part 123',
  before:{title:'Original title'}
},{
  url:site+'variants?model=d',status:200,title:'Variant'
}]},site);

test('compares equal calendar periods and holds a finalization period after deployment', () => {
  assert.deepEqual(windows.before,{startDate:'2026-11-03',endDate:'2026-11-09'});
  assert.deepEqual(windows.after,{startDate:'2026-11-11',endDate:'2026-11-17'});
  assert.equal(windows.readyOn,'2026-11-21');
  assert.equal(comparisonWindows('2026-11-10',7,Date.parse('2026-11-20')).ready,false);
  assert.throws(()=>comparisonWindows('2026-02-30',7),/valid deployment date/);
  assert.throws(()=>comparisonWindows('2026-11-10',8),/choose 7, 14, or 28 days/);
});

test('uses successful same-site validation rows and keeps external canonicals outside Search Console reporting', () => {
  const result = evidencePages({pages:[
    {url:site+'p',status:404}, {url:'https://other.example/p',status:200},
    {url:site+'legacy',resolvedUrl:site+'p',canonical:'https://other.example/canonical',status:200},
    {url:site+'p',status:200},
    {url:site+'outside',resolvedUrl:'https://other.example/outside',status:200}
  ]},site);
  assert.deepEqual(result.map(p=>[p.approvedUrl,p.liveUrl,p.searchUrl]),[[site+'legacy',site+'p',null]]);
});

test('asks verified Search Console for final per-page figures and preserves omitted rows', async t => {
  const requests=[];
  t.mock.method(globalThis,'fetch',async (url,request)=>{
    if(!request.body)return Response.json({siteEntry:[
      {siteUrl:'sc-domain:other.example',permissionLevel:'siteOwner'},
      {siteUrl:'sc-domain:shop.example',permissionLevel:'siteFullUser'}
    ]});
    const body=JSON.parse(request.body);
    requests.push(body);
    assert.match(url,/sc-domain%3Ashop\.example/);
    assert.equal(body.dataState,'final');
    const filter=body.dimensionFilterGroups[0].filters[0];
    assert.equal(filter.dimension,'page');
    const regex=new RegExp(filter.expression);
    assert.equal(regex.test(site+'variants?model=d'),true);
    assert.equal(regex.test(site+'variantsZmodel=d'),false);
    return Response.json({rows:body.startDate===windows.before.startDate?
      [{keys:[pages[0].searchUrl],clicks:0,impressions:10},{keys:['https://other.example/'],clicks:100}]:[]});
  });
  const result=await pageSearchReport('fixture',pages,windows);
  assert.equal(requests.length,2);
  assert.deepEqual(result.rows.before[pages[0].searchUrl],{clicks:0,impressions:10});
  assert.equal(result.rows.after[pages[0].searchUrl],undefined);
  assert.equal(Object.keys(result.rows.before).length,1);
});

test('GA4 verifies the exact stream and filters organic landings without inventing restricted money', async t => {
  t.mock.method(globalThis,'fetch',async (url,request)=>{
    if(!request.body)return Response.json({dataStreams:[
      {type:'WEB_DATA_STREAM',name:'properties/11/dataStreams/21',webStreamData:{defaultUri:site}},
      {type:'WEB_DATA_STREAM',name:'properties/11/dataStreams/22',webStreamData:{defaultUri:'https://other.example'}}
    ]});
    const body=JSON.parse(request.body);
    const filters=body.dimensionFilter.andGroup.expressions.map(item=>item.filter);
    assert.deepEqual(filters.map(f=>[f.fieldName,f.stringFilter?.value??f.inListFilter?.values]),[
      ['streamId','21'],['hostName','shop.example'],['sessionDefaultChannelGroup','Organic Search'],['landingPage',['/part-123/']]
    ]);
    assert.deepEqual(body.dateRanges.map(d=>d.name),['before','after']);
    return Response.json({
      dimensionHeaders:[{name:'landingPage'},{name:'dateRange'}],
      metricHeaders:body.metrics,
      metadata:{currencyCode:'USD',timeZone:'America/Chicago',
        schemaRestrictionResponse:{activeMetricRestrictions:[{metricName:'purchaseRevenue'}]}},
      rows:[{dimensionValues:[{value:'/part-123/'},{value:'after'}],
        metricValues:[{value:'17'},{value:'2'},{value:'0'}]}]
    });
  });
  const report=await pageAnalyticsReport('fixture','11',pages,windows,site);
  assert.equal(report.streamId,'21');
  assert.equal(report.limited,true);
  assert.deepEqual(report.rows.after['/part-123/'],{sessions:17,purchases:2,purchaseRevenue:null});
  assert.deepEqual(report.rows.before,{});
});

test('GA4 never runs a data report for another site or an ambiguous stream', async t => {
  const fetchMock=t.mock.method(globalThis,'fetch',async ()=>Response.json({dataStreams:[
    {type:'WEB_DATA_STREAM',name:'properties/11/dataStreams/21',webStreamData:{defaultUri:'https://other.example'}},
    {type:'WEB_DATA_STREAM',name:'properties/11/dataStreams/22',webStreamData:{defaultUri:'https://other.example'}}
  ]}));
  assert.match((await pageAnalyticsReport('fixture','11',pages,windows,site)).unavailable,/no web stream/);
  assert.match((await pageAnalyticsReport('fixture','11',pages,windows,'https://other.example')).unavailable,/More than one/);
  assert.equal(fetchMock.mock.callCount(),2);
});
