'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { discoverAutocompleteIdeas, normalizeSuggestions } = require('../lib/seo-free-discovery');

test('normalizes Google autocomplete payload safely', () => {
  assert.deepEqual(normalizeSuggestions(['seed', ['seed idea', 'seed idea', '', 'other']]), ['seed idea', 'other']);
  assert.deepEqual(normalizeSuggestions({}), []);
});

test('free discovery expands seeds, deduplicates, and labels suggestions', async () => {
  const calls = [];
  const result = await discoverAutocompleteIdeas({
    keywords: ['loader adapter', 'loader adapter', 'auger repair'],
    locationCode: 2840,
    fetchImpl: async url => {
      calls.push(url);
      const q = new URL(url).searchParams.get('q');
      return { ok: true, json: async () => [q, [q, q + ' for sale', q + ' near me']] };
    }
  });
  assert.equal(calls.length, 2);
  assert.equal(result.length, 4);
  assert.equal(result[0].source, 'Google autocomplete');
  assert.equal(result[0].status, 'Free discovery suggestion');
});

test('free discovery tolerates provider errors and bounds seed count', async () => {
  let calls = 0;
  const result = await discoverAutocompleteIdeas({
    keywords: Array.from({length: 20}, (_, i) => 'topic ' + i),
    fetchImpl: async () => { calls++; throw new Error('network unavailable'); }
  });
  assert.equal(calls, 8);
  assert.deepEqual(result, []);
});
