'use strict';

// Free discovery adapter. Google autocomplete is used only for idea expansion;
// it does not provide search volume, CPC, difficulty, or ranking measurements.
const ENDPOINT = 'https://suggestqueries.google.com/complete/search';
function normalizeSuggestions(payload) {
  const rows = Array.isArray(payload) && Array.isArray(payload[1]) ? payload[1] : [];
  return [...new Set(rows.map(x => String(x || '').trim()).filter(Boolean))].slice(0, 10);
}
async function discoverAutocompleteIdeas({ keywords = [], locationCode = 2840, languageCode = 'en', fetchImpl = fetch } = {}) {
  const seeds = [...new Set(keywords.map(x => String(x || '').trim()).filter(x => x.length > 1))].slice(0, 8);
  const gl = ({2840:'US',2826:'GB',2124:'CA',2036:'AU'})[Number(locationCode)] || 'US';
  const hl = String(languageCode || 'en').slice(0, 8);
  const output = [];
  for (const seed of seeds) {
    const url = new URL(ENDPOINT);
    url.searchParams.set('client', 'firefox');
    url.searchParams.set('q', seed);
    url.searchParams.set('gl', gl);
    url.searchParams.set('hl', hl);
    try {
      const response = await fetchImpl(url.toString(), { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(7000) });
      if (!response.ok) continue;
      const payload = await response.json();
      for (const query of normalizeSuggestions(payload)) {
        if (query.toLowerCase() === seed.toLowerCase()) continue;
        output.push({ query, seed, source: 'Google autocomplete', status: 'Free discovery suggestion' });
      }
    } catch { /* A transient suggestion failure must not block the core research report. */ }
  }
  const seen = new Set();
  return output.filter(item => {
    const key = item.query.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 80);
}
module.exports = { discoverAutocompleteIdeas, normalizeSuggestions };
