'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildKeywordOpportunities, buildPageQueryOpportunities, scoreOpportunity, matchTopicToSearchConsole } = require('../lib/seo-keyword-opportunities');

test('keyword opportunities use observed Search Console data and rank by transparent priority score', () => {
  const result = buildKeywordOpportunities({
    startDate: '2026-11-01', endDate: '2026-11-28',
    queryRows: [
      { query: 'near top', clicks: 4, impressions: 80, ctr: 0.05, position: 7.2 },
      { query: 'page two', clicks: 2, impressions: 140, ctr: 0.014, position: 14.1 },
      { query: 'top three', clicks: 12, impressions: 300, ctr: 0.04, position: 2.1 },
      { query: 'no impressions', clicks: 0, impressions: 0, ctr: 0, position: 8 },
      { query: 'deep query', clicks: 1, impressions: 40, ctr: 0.025, position: 31 }
    ]
  });
  assert.deepEqual(result.map(row => row.query), ['near top', 'page two', 'deep query']);
  assert.equal(result[0].opportunityType, 'Page-one improvement');
  assert.equal(result[1].opportunityType, 'Page-two opportunity');
  assert.equal(result[2].opportunityType, 'Relevance / coverage review');
  assert.equal(result[0].source, 'Google Search Console');
  assert.equal(result[0].sourceRange, '2026-11-01 to 2026-11-28');
  assert.ok(result.every(row => row.priorityScore >= 0 && row.priorityScore <= 80));
  assert.ok(result.every(row => ['High', 'Medium', 'Low'].includes(row.priorityBand)));
  assert.match(result[0].scoreNote, /not a traffic, revenue or ranking forecast/i);
});

test('relative CTR gap rewards below-median CTR within the same position band', () => {
  const report = { queryRows: [
    { query: 'above', clicks: 10, impressions: 100, ctr: 0.10, position: 6 },
    { query: 'below', clicks: 1, impressions: 100, ctr: 0.01, position: 7 }
  ] };
  const rows = buildKeywordOpportunities(report);
  const below = rows.find(row => row.query === 'below');
  const above = rows.find(row => row.query === 'above');
  assert.ok(below.scoreBreakdown.relativeCtrGap > above.scoreBreakdown.relativeCtrGap);
});

test('keyword opportunity builder handles absent data and clamps result limits', () => {
  assert.deepEqual(buildKeywordOpportunities(null), []);
  const rows = Array.from({ length: 60 }, (_, i) => ({
    query: 'query ' + i, clicks: 0, impressions: 100 - i, ctr: 0, position: 4
  }));
  assert.equal(buildKeywordOpportunities({ queryRows: rows }, 100).length, 50);
});

test('score helper clamps malformed or extreme inputs safely', () => {
  const score = scoreOpportunity({ impressions: 1e12, position: 1, ctr: 0 }, 0.5);
  assert.ok(score.priorityScore <= 80);
  assert.equal(score.priorityBand, 'High');
});

test('competitor topic validation uses observed Search Console queries and leaves unmatched topics unvalidated', () => {
  const report = { startDate: '2026-11-01', endDate: '2026-11-28', queryRows: [
    { query: 'hvac seo services', clicks: 12, impressions: 420, ctr: 0.028, position: 12.4 },
    { query: 'plumbing repair', clicks: 5, impressions: 180, ctr: 0.027, position: 8.2 }
  ] };
  const matched = matchTopicToSearchConsole('HVAC SEO Services for Contractors', report);
  assert.equal(matched.status, 'matched');
  assert.equal(matched.matchedQueries[0].query, 'hvac seo services');
  assert.equal(matched.source, 'Google Search Console');
  assert.equal(matched.sourceRange, '2026-11-01 to 2026-11-28');
  const unmatched = matchTopicToSearchConsole('Commercial Roofing Cost Guide', report);
  assert.equal(unmatched.status, 'unvalidated');
  assert.equal(unmatched.priorityScore, null);
  assert.equal(unmatched.priorityBand, 'Unvalidated');
});


test('competitor topic validation rejects one-word query matches as insufficient evidence', () => {
  const report = { queryRows: [
    { query: 'hvac', clicks: 20, impressions: 900, ctr: 0.022, position: 9 },
    { query: 'roofing estimate', clicks: 4, impressions: 90, ctr: 0.044, position: 14 }
  ] };
  const result = matchTopicToSearchConsole('HVAC SEO services', report);
  assert.equal(result.status, 'unvalidated');
  assert.equal(result.priorityScore, null);
});

test('page/query opportunities preserve the exact page associated with observed search demand', () => {
  const result = buildPageQueryOpportunities({
    startDate: '2026-11-01', endDate: '2026-11-28',
    queryPageRows: [
      { query: 'monthly seo services', page: 'https://autorevenueai.com/monthly-seo-management.html', clicks: 2, impressions: 90, ctr: 0.022, position: 12 },
      { query: 'seo cost small business', page: 'https://autorevenueai.com/how-much-does-seo-cost-small-business.html', clicks: 0, impressions: 70, ctr: 0, position: 8 },
      { query: 'irrelevant', page: 'https://autorevenueai.com/', clicks: 0, impressions: 0, ctr: 0, position: 5 }
    ]
  });
  assert.equal(result.length, 2);
  assert.equal(result[0].page, 'https://autorevenueai.com/how-much-does-seo-cost-small-business.html');
  assert.equal(result[0].query, 'seo cost small business');
  assert.equal(result[0].source, 'Google Search Console query/page report');
  assert.equal(result[0].sourceRange, '2026-11-01 to 2026-11-28');
  assert.ok(result.every(row => row.recommendedAction && row.priorityScore >= 0));
});
