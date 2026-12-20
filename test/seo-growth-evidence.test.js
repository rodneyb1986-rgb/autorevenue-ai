'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { compactGrowthEvidence } = require('../lib/seo-growth-evidence');

test('keeps core SEO evidence while compacting large audit payloads', () => {
  const input = {
    website:'https://example.com', projectName:'Example',
    pages:Array.from({length:15},(_,i)=>({url:'https://example.com/'+i,status:200,title:'Page '+i,description:'d'.repeat(900),issues:Array.from({length:12},(_,j)=>({severity:'high',code:'issue-'+j,message:'m'.repeat(600)}))})),
    findings:Array.from({length:50},(_,i)=>({severity:'high',code:'finding-'+i,message:'f'.repeat(500),url:'https://example.com/'+i})),
    integrations:{searchConsole:{available:true,clicks:12,impressions:300,queryRows:Array.from({length:50},(_,i)=>({query:'query-'+i,clicks:i,impressions:100,ctr:.1,position:4})),pageRows:Array.from({length:50},(_,i)=>({page:'https://example.com/'+i,clicks:i,impressions:100})),keywordOpportunities:Array.from({length:30},(_,i)=>({keyword:'kw-'+i}))},pageSpeed:{available:false,reason:'Not connected'}}
  };
  const result = compactGrowthEvidence(input, 12000);
  assert.ok(JSON.stringify(result).length <= 12000);
  assert.equal(result.website, input.website);
  assert.equal(result.integrations.searchConsole.clicks, 12);
  assert.ok(result.evidenceCompaction);
  assert.ok(result.evidenceCompaction.omitted.findings > 0 || result.evidenceCompaction.omitted.pages > 0);
});

test('rejects an irreducibly oversized evidence object', () => {
  assert.throws(() => compactGrowthEvidence({ huge:'x'.repeat(5000) }, 100), /too large/);
});
