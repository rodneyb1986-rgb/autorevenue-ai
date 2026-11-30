'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildKeywordOpportunities } = require('../lib/seo-keyword-opportunities');

test('keyword opportunities use observed Search Console rows and prioritize by impressions', () => {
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
  assert.deepEqual(result.map(row => row.query), ['page two', 'near top', 'deep query']);
  assert.equal(result[0].opportunityType, 'Page-two opportunity');
  assert.equal(result[1].opportunityType, 'Page-one improvement');
  assert.equal(result[2].opportunityType, 'Relevance / coverage review');
  assert.equal(result[0].source, 'Google Search Console');
  assert.equal(result[0].sourceRange, '2026-11-01 to 2026-11-28');
});

test('keyword opportunity builder handles absent data and clamps result limits', () => {
  assert.deepEqual(buildKeywordOpportunities(null), []);
  const rows = Array.from({ length: 60 }, (_, i) => ({
    query: 'query ' + i, clicks: 0, impressions: 100 - i, ctr: 0, position: 4
  }));
  assert.equal(buildKeywordOpportunities({ queryRows: rows }, 100).length, 50);
});
