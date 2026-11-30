'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { credentialsConfigured, keywordIdeas, normalizeKeywordItem } = require('../lib/seo-keyword-provider');

test('provider remains disabled without credentials and makes no request', async () => {
  let called = false;
  const result = await keywordIdeas({ keywords: ['seo software'], env: {}, fetchImpl: async () => { called = true; } });
  assert.equal(result.configured, false);
  assert.equal(called, false);
});

test('normalizes third-party metrics without inventing organic difficulty', () => {
  const row = normalizeKeywordItem({ keyword: 'seo software', keyword_info: { search_volume: 880, cpc: 4.25, competition: 0.72, competition_level: 'HIGH', last_updated_time: '2026-11-01 00:00:00 +00:00' } });
  assert.equal(row.searchVolume, 880);
  assert.equal(row.cpc, 4.25);
  assert.equal(row.paidCompetitionLevel, 'HIGH');
  assert.equal(row.keywordDifficulty, null);
  assert.match(row.keywordDifficultyNote, /Not supplied/);
});

test('sends one live task and parses provider response when enabled by caller', async () => {
  assert.equal(credentialsConfigured({ DATAFORSEO_LOGIN: 'user', DATAFORSEO_PASSWORD: 'pass' }), true);
  let request;
  const result = await keywordIdeas({
    keywords: ['SEO software'],
    env: { DATAFORSEO_LOGIN: 'user', DATAFORSEO_PASSWORD: 'pass' },
    fetchImpl: async (url, options) => {
      request = { url, options };
      return { ok: true, json: async () => ({ tasks: [{ status_code: 20000, cost: 0.01, result: [{ total_count: 1, items: [{ keyword: 'seo tools', keyword_info: { search_volume: 1200, cpc: 2.1, competition: 0.4, competition_level: 'MEDIUM' } }] }] }] }) };
    }
  });
  assert.match(request.url, /dataforseo_labs\/google\/keyword_ideas\/live/);
  assert.equal(result.keywords[0].query, 'seo tools');
  assert.equal(result.costUsd, 0.01);
});
