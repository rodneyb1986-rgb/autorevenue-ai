'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { summarize, productDraft } = require('../lib/hayspear-search');
const siteUrl = 'sc-domain:hayspear.com';
const row = (page, clicks=2, impressions=800) => ({page,clicks,impressions,position:9});
test('excludes other sites and private or parameterized paths', () => {
  assert.throws(()=>summarize({ siteUrl:'sc-domain:example.com' }));
  const pageRows = ['https://example.com/test','/checkout','/cart.php','/page?q=1','/account/details'].map(p=>row(p));
  assert.deepEqual(summarize({siteUrl,pageRows}).opportunities, []);
});
test('tracks buildings separately even at low volumes and joins trailing slashes', () => {
  const result = summarize({siteUrl,pageRows:[row('/metal-buildings/',1,115),row('/tool'),row('/tool/'),row('/good',50)]});
  assert.equal(result.building.clicks,1);
  assert.equal(result.opportunities.length,1);
  assert.equal(result.opportunities[0].impressions,1600);
  assert.equal(result.opportunities[0].clicks,4);
});
test('no search report fabricates building results',()=>assert.equal(summarize({siteUrl}).building,null));
const urls=["https://hayspear.com/flatbed-with-10-drop-12v-hydraulic-truck-unit-with-choice-of-spears/","https://hayspear.com/easy-to-use-t-post-puller/","https://hayspear.com/skid-steer-4-spear-6-wide-frame-your-choice-of-spears/"];
const descriptions=['Flatbed 10" drop 12V hydraulic','T-post chain hook 3/8" 4 1/2','skid round square 72 33 39 48'];
urls.forEach((customUrl,i)=>test('verified product draft '+i,()=>{
  const product={ customUrl, isVisible:true, description:descriptions[i] };
  const draft=productDraft(product);
  assert.ok(draft.pageTitle.length<=65 && draft.metaDescription.length<=160);
  assert.equal(productDraft({...product,description:''}),null);
  assert.equal(productDraft({...product,isVisible:false}),null);
  assert.equal(productDraft({...product,customUrl:customUrl+'other'}),null);
}));
