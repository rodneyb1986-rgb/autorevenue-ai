'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildIndexingDiagnostics } = require('../lib/seo-indexing-diagnostics');

test('indexing diagnostics distinguish indexed, unknown and explicitly excluded URLs', () => {
  const report = buildIndexingDiagnostics({
    audit: { target: 'https://example.com/', pages: [{ url:'https://example.com/', status:200, canonical:'https://example.com/', inboundInternalLinks:0, robots:'' }], issues:[], linkGraph:{sitemapUrlsDiscovered:3,sitemapPagesCrawled:2} },
    indexInspection: [
      { inspectedUrl:'https://example.com/', verdict:'PASS', coverageState:'Submitted and indexed', robotsTxtState:'ALLOWED', indexingState:'INDEXING_ALLOWED', pageFetchState:'SUCCESSFUL' },
      { inspectedUrl:'https://example.com/about', verdict:'NEUTRAL', coverageState:'URL is unknown to Google', robotsTxtState:'ROBOTS_TXT_STATE_UNSPECIFIED', indexingState:'INDEXING_STATE_UNSPECIFIED', pageFetchState:'PAGE_FETCH_STATE_UNSPECIFIED' },
      { inspectedUrl:'https://example.com/private', verdict:'FAIL', coverageState:'Excluded by noindex', robotsTxtState:'ALLOWED', indexingState:'BLOCKED_BY_META_TAG', pageFetchState:'SUCCESSFUL' }
    ],
    pageComparisons:[{url:'https://example.com/about',prior:{clicks:0,impressions:0},current:{clicks:0,impressions:0}}]
  });
  assert.equal(report.summary.indexed,1);
  assert.equal(report.summary.unknownToGoogle,1);
  assert.equal(report.summary.excludedOrBlocked,1);
  assert.equal(report.urls[1].observations.some(x=>x.includes('unknown')),true);
  assert.equal(report.prioritizedActions.some(x=>x.title==='Investigate URLs unknown to Google'),true);
  assert.equal(report.prioritizedActions.some(x=>x.title==='Resolve confirmed indexing exclusions'),true);
  assert.equal(report.summary.urlsWithoutReturnedSearchConsoleRows,1);
  assert.match(report.safety,/Read-only/);
});

test('zero search analytics rows are not described as proof of zero traffic or indexing', () => {
  const report = buildIndexingDiagnostics({
    audit:{pages:[],issues:[],linkGraph:{}},
    indexInspection:[{inspectedUrl:'https://example.com/page',verdict:'NEUTRAL',coverageState:'URL is unknown to Google'}],
    pageComparisons:[{url:'https://example.com/page',prior:{clicks:0,impressions:0},current:{clicks:0,impressions:0}}]
  });
  assert.equal(report.summary.urlsWithoutReturnedSearchConsoleRows,1);
  assert.match(report.interpretation.join(' '),/does not prove zero traffic or non-indexing/);
});
