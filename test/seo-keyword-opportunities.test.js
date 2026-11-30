'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildKeywordOpportunities, scoreOpportunity } = require('../lib/seo-keyword-opportunities');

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
