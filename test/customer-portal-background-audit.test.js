const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../public/customer-portal.js'),'utf8');
const helper=source.slice(source.indexOf('async function runTechnicalAuditJob('),source.indexOf('function renderEcommerceAiReadiness('));
function harness(responses){
 const calls=[],messages=[];
 const run=vm.runInNewContext(helper+'\nrunTechnicalAuditJob',{
  api:async(url,options)=>{calls.push({url,options});const response=responses.shift();if(response instanceof Error)throw response;return response},
  setTimeout:fn=>fn(),Date,encodeURIComponent,TypeError
 });
 return {calls,messages,run:()=>run('test/project',message=>messages.push(message))};
}
test('customer technical audit uses background path, not long-running synchronous POST',()=>{
 const handler=source.slice(source.indexOf("box.querySelectorAll('[data-audit]')"),source.indexOf("box.querySelectorAll('[data-full-analysis]')"));
 assert.match(handler,/runTechnicalAuditJob\(b.dataset.audit/);
 assert.doesNotMatch(handler,/growth-plan/);
});
test('queues once, polls, recovers transient errors and returns saved report',async()=>{
 const report={report:{audit:{pagesCrawled:3}}};
 const temporary=Object.assign(new Error('Gateway unavailable'),{status:503});
 const h=harness([{jobId:'job-1'},temporary,{job:{status:'running'}},{job:{status:'completed',result:report}}]);
 assert.equal(await h.run(),report);
 assert.equal(h.calls[0].url,'/api/customer/seo/projects/test%2Fproject/audit-jobs');
 assert.equal(h.calls.filter(c=>c.options?.method==='POST').length,1);
 assert.equal(h.calls.length,4);
 assert.match(h.messages.join(' '),/Reconnecting/);
});
test('failed job returns meaningful error without a retry or duplicate job',async()=>{
 const h=harness([{jobId:'job-2'},{job:{status:'failed',error:'Crawl failed'}}]);
 await assert.rejects(h.run(),/Crawl failed/);
 assert.equal(h.calls.length,2);
});
