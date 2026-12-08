'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {effectiveSeoLevel,seoPermission,buildOnPageReport,buildLocalSeoReport}=require('../lib/seo-automation');

test('SEO function permission is capped by the parent SEO level',()=>{
 const automation={masterEnabled:true,departments:{seo:2},seoFunctions:{content:4}};
 assert.equal(effectiveSeoLevel(automation,'content'),2);
 assert.equal(seoPermission(automation,'content',3).enabled,false);
 assert.equal(seoPermission(automation,'content',2).enabled,true);
});

test('master pause disables every SEO function',()=>{
 assert.equal(seoPermission({masterEnabled:false,departments:{seo:4},seoFunctions:{audit:4}},'audit',1).enabled,false);
});

test('on-page report summarizes sampled page issues and duplicate metadata',()=>{
 const report=buildOnPageReport({id:'a1',target:'https://example.com',pages:[
  {url:'https://example.com/a',title:'Same title',description:'Same description',h1:['A'],issues:[{severity:'High',code:'missing_canonical',message:'missing'}]},
  {url:'https://example.com/b',title:'Same title',description:'Same description',h1:['B'],issues:[]}
 ]});
 assert.equal(report.summary.pagesReviewed,2);
 assert.equal(report.duplicateTitles.length,1);
 assert.equal(report.duplicateDescriptions.length,1);
});

test('local SEO report does not invent backlink metrics',()=>{
 const report=buildLocalSeoReport({audit:{target:'https://example.com',pages:[{url:'https://example.com',title:'Home',h1:['Home'],structuredDataTypes:[]}]}});
 assert.equal(report.backlinkEvidence.available,false);
 assert.equal(report.backlinkEvidence.backlinks,null);
 assert.ok(report.findings.length>0);
});
