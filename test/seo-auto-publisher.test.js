'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { serializeAutoRunResult, patchMetadata, patchPage, validateProductionConfig, parseAiMetadata, parseAiPageUpdate, hasAllTargetsInResult, extractAutoSeoContent, wordSimilarity, hasDuplicateContent, TARGETS } = require('../lib/seo-auto-publisher');
const html = '<html><head><title>Old title</title><meta name="description" content="Old description"><link rel="canonical" href="https://autorevenueai.com/"></head><body><h1>Keep body</h1></body></html>';
const valid = { SEO_AUTO_PUBLISH_METADATA:'true', SEO_GITHUB_REPOSITORY:'rodneyb1986-rgb/autorevenue-ai', SEO_GITHUB_BRANCH:'main', RENDER_GIT_BRANCH:'main', RENDER_SERVICE_ID:'srv-dbuhog4ipgvc738vd7dg', IS_PULL_REQUEST:'false', SEO_GITHUB_TOKEN:'test-token' };

test('changes only title and description, preserving the rest of the page', () => {
 const out = patchMetadata(html, { titleTag:'Better title', metaDescription:'A more useful page description.' });
 assert.match(out, /<title>Better title<\/title>/);
 assert.match(out, /content="A more useful page description\."/);
 assert.match(out, /rel="canonical"/);
 assert.match(out, /<h1>Keep body<\/h1>/);
});
test('escapes HTML entities and rejects markup, excessive lengths, and ambiguous elements', () => {
 assert.match(patchMetadata(html, {titleTag:'A & B',metaDescription:'Plain text'}), /A &amp; B/);
 assert.throws(() => patchMetadata(html, {titleTag:'<script>x</script>',metaDescription:'ok'}));
 assert.throws(() => patchMetadata(html, {titleTag:'x'.repeat(61),metaDescription:'ok'}));
 assert.throws(() => patchMetadata(html.replace('</title>','</title><title>duplicate</title>'), {titleTag:'x',metaDescription:'ok'}));
});
test('production publishing requires explicit opt-in, main branch, exact service, and token', () => {
 assert.equal(validateProductionConfig(valid).branch,'main');
 for (const patch of [{SEO_AUTO_PUBLISH_METADATA:'false'},{SEO_GITHUB_BRANCH:'autorevenue-ai-2.0-test'},{RENDER_GIT_BRANCH:'autorevenue-ai-2.0-test'},{RENDER_SERVICE_ID:'srv-test-123'},{IS_PULL_REQUEST:'true'},{SEO_GITHUB_TOKEN:''}]) {
  assert.throws(() => validateProductionConfig({...valid,...patch}));
 }
});
test('AI metadata parser requires exactly two bounded plain-text fields', () => {
 assert.deepEqual(parseAiMetadata('{"titleTag":"Good title","metaDescription":"Good description"}'), {titleTag:'Good title',metaDescription:'Good description'});
 assert.throws(() => parseAiMetadata('{"titleTag":"<b>x</b>","metaDescription":"ok"}'));
 assert.throws(() => parseAiMetadata('{"titleTag":"x","metaDescription":"y","canonical":"https://bad"}'));
});

const pageHtml = '<html><head><title>Old title</title><meta name="description" content="Old description"></head><body><!-- AUTO-SEO-CONTENT:START --><!-- AUTO-SEO-CONTENT:END --><p>Keep this page content.</p></body></html>';
const pageUpdate = {titleTag:'Useful page title',metaDescription:'A useful page description.',contentHeading:'Helpful information',contentIntro:'A concise overview for visitors.',faqs:[{question:'Question one?',answer:'Answer one.'},{question:'Question two?',answer:'Answer two.'},{question:'Question three?',answer:'Answer three.'}]};
test('publishes bounded, escaped FAQ content only inside the explicit content markers', () => {
 const out=patchPage(pageHtml,pageUpdate);
 assert.match(out,/<h2 id="auto-seo-content-heading">Helpful information<\/h2>/);
 assert.match(out,/<h3>Question one\?<\/h3>/);
 assert.match(out,/<p>Keep this page content\.<\/p>/);
 assert.throws(()=>patchPage(pageHtml,{...pageUpdate,faqs:[{question:'<script>',answer:'bad'},...pageUpdate.faqs.slice(1)]}));
 assert.throws(()=>patchPage(pageHtml,{...pageUpdate,faqs:pageUpdate.faqs.slice(0,2)}));
 assert.throws(()=>patchPage(pageHtml.replace('<!-- AUTO-SEO-CONTENT:END -->',''),pageUpdate));
});
test('AI page-update parser accepts only the exact page schema',()=>{
 assert.deepEqual(parseAiPageUpdate(JSON.stringify(pageUpdate)),pageUpdate);
 assert.throws(()=>parseAiPageUpdate(JSON.stringify({...pageUpdate,extra:'not allowed'})));
});

test('weekly cooldown is bypassed until every currently configured page has been processed',()=>{
 const oldTargets=TARGETS.slice(0,2).map(x=>({path:x.path,changed:true}));
 assert.equal(hasAllTargetsInResult(oldTargets,TARGETS),TARGETS.length===2);
 assert.equal(hasAllTargetsInResult(oldTargets,[...TARGETS,{path:'public/new.html'}]),false);
 assert.equal(hasAllTargetsInResult([...oldTargets,...TARGETS.slice(2).map(x=>({path:x.path}))],TARGETS),true);
 assert.equal(hasAllTargetsInResult('not-json',TARGETS),false);
});

const autoSection = text => '<!-- AUTO-SEO-CONTENT:START --><section><h2>Helpful information</h2><p>' + text + '</p></section><!-- AUTO-SEO-CONTENT:END -->';
test('extracts only the marked automatic SEO content region',()=>{
 assert.equal(extractAutoSeoContent('<h1>Page body</h1>'+autoSection('Unique helpful guidance for customers.')+'<footer>Footer</footer>'),'Helpful information Unique helpful guidance for customers.');
});
test('blocks exact and substantially similar recently published content',()=>{
 const previous=autoSection('A clear guide explains how keyword research helps small businesses identify relevant search terms and organize useful website content.');
 const exact=autoSection('A clear guide explains how keyword research helps small businesses identify relevant search terms and organize useful website content.');
 const similar=autoSection('A clear guide explains how keyword research helps small businesses identify relevant search terms and organize useful website content for their website.');
 assert.equal(hasDuplicateContent(exact,[previous]),true);
 assert.equal(hasDuplicateContent(similar,[previous]),true);
});
test('allows genuinely different content and ignores pages without the marked section',()=>{
 const previous=autoSection('A clear guide explains how keyword research helps small businesses identify relevant search terms and organize useful website content.');
 const different=autoSection('Product photography, accessible image descriptions, and compressed image files can improve page usability and load performance.');
 assert.equal(hasDuplicateContent(different,[previous]),false);
 assert.equal(hasDuplicateContent('<main>No automatic content region</main>',[previous]),false);
});
test('content similarity uses normalized word overlap',()=>{
 assert.ok(wordSimilarity('Keyword research helps small businesses','Keyword research helps growing small businesses')>0.5);
 assert.equal(wordSimilarity('apples oranges','volcano bicycles'),0);
});

test('serializes auto-run result arrays as valid JSONB parameter strings',()=>{
 const results=[{path:'public/index.html',changed:true},{path:'public/seo-services.html',changed:false}];
 const serialized=serializeAutoRunResult(results);
 assert.equal(typeof serialized,'string');
 assert.deepEqual(JSON.parse(serialized),results);
 assert.equal(serialized.startsWith('['),true);
});
