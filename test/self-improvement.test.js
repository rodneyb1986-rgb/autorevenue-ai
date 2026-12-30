'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {improvementReport}=require('../lib/self-improvement');
const now=Date.parse('2026-12-29T00:00:00Z');
const start=Date.parse('2026-08-01T00:00:00Z');
function fixture({signal=true,count=100}={}) {
  return Array.from({length:count},(_,i)=>{
    const type=i%2?'measurement':'revenue_experiment';
    const yes=signal ? (i%2===1 ? i%10!==9 : i%10===0) : i%4<2;
    const createdAt=new Date(start+i*86400000).toISOString(), updatedAt=new Date(start+i*86400000+3600000).toISOString();
    return {id:'test-'+i,type,requiresApproval:false,createdAt,updatedAt,status:yes?'Completed':'Dismissed',
      result:yes?{ownerConfirmed:true,outcome:'synthetic outcome',recordedAt:updatedAt}:undefined};
  });
}
test('learns from a strong synthetic signal without activating changes',()=>{
  const result=improvementReport(fixture(),{now});
  assert.equal(result.status,'candidate_for_prospective_test');
  assert.equal(result.applied,false);
  assert.equal(result.requiresOwnerApproval,true);
  assert.equal(result.paidApiCalls,0);
  assert.equal(result.externalActions,0);
  assert.ok(result.candidateBrier<result.baselineBrier);
});
test('retains baseline on no predictable signal',()=>{
  assert.equal(improvementReport(fixture({signal:false}),{now}).status,'retain_baseline');
});
test('fails closed when data are sparse',()=>{
  assert.equal(improvementReport(fixture({count:40}),{now}).status,'insufficient_evidence');
});
test('excludes unauthorized, unrelated and unconfirmed records',()=>{
  const valid=fixture();
  const extra=[{...valid[0],id:'approval',requiresApproval:true},{...valid[0],id:'unknown',requiresApproval:undefined},
    {...valid[0],id:'seo',type:'seo_fix'},{...valid[0],id:'unconfirmed',status:'Completed',result:{ownerConfirmed:false}},
    {...valid[0],id:'blocked',status:'Blocked'},{...valid[0],id:'future',updatedAt:new Date(now+1).toISOString(),status:'Dismissed'}];
  assert.deepEqual(improvementReport([...valid,...extra],{now}),improvementReport(valid,{now}));
});
test('no raw task identifiers, title, notes, result text or source records in response',()=>{
  const data=fixture(); data[0].title='private-secret-title'; data[0].result.outcome='private-secret-outcome';
  const result=JSON.stringify(improvementReport(data,{now}));
  assert.ok(!result.includes('private-secret'));assert.ok(!result.includes('test-0'));
});
test('prevents future outcome leakage and duplicates',()=>{
  const data=fixture();
  data.slice(0,40).forEach(task=>{task.updatedAt=new Date(now-1).toISOString();if(task.result)task.result.recordedAt=task.updatedAt;});
  assert.equal(improvementReport(data,{now}).status,'insufficient_evidence');
  const fresh=fixture();assert.equal(improvementReport([...fresh,fresh[0]],{now}).observedClosedTasks,99);
});
test('same evidence has stable fingerprint across run times; new evidence changes it',()=>{
  const data=fixture();const a=improvementReport(data,{now});
  assert.equal(a.evidenceFingerprint,improvementReport(data,{now:now+1000}).evidenceFingerprint);
  assert.notEqual(a.evidenceFingerprint,improvementReport(data.slice(1),{now}).evidenceFingerprint);
});
test('does not mutate input',()=>{
  const data=fixture();const before=JSON.stringify(data);improvementReport(data,{now});assert.equal(JSON.stringify(data),before);
});
