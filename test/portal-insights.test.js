'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const src=fs.readFileSync(require.resolve('../public/customer-portal.js'),'utf8');
const insights=vm.runInNewContext(src.slice(src.indexOf('function reportAudit('),src.indexOf('function renderCustomerSeoReports('))+
 '\n({latestReports,compareAudits,issueList})',{escapeHtml:String});
const audit=(day,n)=>({created_at:'2026-12-'+day,payload:{audit:{pagesCrawled:n,issues:Array(n).fill({})}}});
test('latest audit and latest plan are selected independently without mutating history',()=>{
 const earlier=audit(10,20),recent=audit(15,5);
 const plan={created_at:'2026-12-17',report_type:'growth_plan'};
 const input=[earlier,plan,recent,{...plan,created_at:'2026-12-13'}];
 const result=insights.latestReports(input);
 assert.equal(result.audits[0],recent);
 assert.equal(result.plan,plan);
 assert.equal(input[0],earlier);
 assert.match(insights.compareAudits(input),/15 fewer findings.*20 → 5.*coverage/);
});
test('first audit has no comparison and a clean crawl has no issue controls',()=>{
 assert.equal(insights.compareAudits([audit(10,2)]),'');
 assert.equal(insights.issueList({issues:[]}), '');
 assert.equal(insights.issueList({}), '');
 assert.match(insights.issueList({issues:[{}]}),/Review 1 finding by priority/);
});
test('unknown activity never appears as idle and only active work schedules refresh',()=>{
 const workSummary={},timeouts=[];
 const update=vm.runInNewContext('let workTimer;'+src.slice(src.indexOf('function updateWorkSummary('),src.indexOf("document.addEventListener?.('visibilitychange'"))+'\nupdateWorkSummary',
 {workSummary,setTimeout:(fn,ms)=>timeouts.push(ms)});
 update(null);assert.match(workSummary.textContent,/unavailable/);
 update({active:0,completed:0,needsAttention:1});assert.equal(timeouts.length,0);
 update({active:1,completed:2,needsAttention:0});assert.deepEqual(timeouts,[30000]);
});
