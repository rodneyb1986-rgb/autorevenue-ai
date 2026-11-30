'use strict';

function credentialsConfigured(env = process.env) {
  return Boolean(String(env.DATAFORSEO_LOGIN || '').trim() && String(env.DATAFORSEO_PASSWORD || '').trim());
}
function normalizeKeywordItem(item) {
  const info = item?.keyword_info || {};
  const keyword = String(item?.keyword || '').trim();
  if (!keyword) return null;
  return {
    query: keyword,
    source: 'DataForSEO Google keyword database',
    status: 'Third-party keyword estimate',
    searchVolume: Number.isFinite(Number(info.search_volume)) ? Number(info.search_volume) : null,
    cpc: Number.isFinite(Number(info.cpc)) ? Number(info.cpc) : null,
    paidCompetition: Number.isFinite(Number(info.competition)) ? Number(info.competition) : null,
    paidCompetitionLevel: info.competition_level || null,
    dataUpdatedAt: info.last_updated_time || null,
    monthlySearches: Array.isArray(info.monthly_searches) ? info.monthly_searches.slice(-12).map(x => ({
      year: Number(x.year), month: Number(x.month), searchVolume: Number(x.search_volume) || 0
    })) : [],
    searchVolumeTrend: info.search_volume_trend || null,
    keywordDifficulty: null,
    keywordDifficultyNote: 'Not supplied by this endpoint; no difficulty score is inferred.'
  };
}
async function keywordIdeas({ keywords, locationCode = 2840, languageCode = 'en', env = process.env, fetchImpl = fetch } = {}) {
  if (!credentialsConfigured(env)) return { configured: false, provider: 'DataForSEO', keywords: [], note: 'External keyword metrics are not connected. Add DATAFORSEO_LOGIN and DATAFORSEO_PASSWORD to the test service to enable paid keyword data. No provider request was made.' };
  const seeds = [...new Set((keywords || []).map(x => String(x || '').trim()).filter(Boolean))].slice(0, 20);
  if (!seeds.length) return { configured: true, provider: 'DataForSEO', keywords: [], note: 'Add at least one seed keyword or crawl page topic.' };
  const auth = Buffer.from(String(env.DATAFORSEO_LOGIN).trim() + ':' + String(env.DATAFORSEO_PASSWORD).trim()).toString('base64');
  const response = await fetchImpl('https://api.dataforseo.com/v3/dataforseo_labs/google/keyword_ideas/live', {
    method: 'POST',
    headers: { Authorization: 'Basic ' + auth, 'Content-Type': 'application/json' },
    body: JSON.stringify([{
      keywords: seeds,
      location_code: Number(locationCode) || 2840,
      language_code: String(languageCode || 'en'),
      closely_variants: true,
      include_serp_info: false,
      include_clickstream_data: false,
      limit: 150,
      order_by: ['relevance,desc']
    }]),
    signal: AbortSignal.timeout(25000)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error('DataForSEO returned HTTP ' + response.status);
  const task = payload.tasks?.[0];
  if (!task || (Number(task.status_code) >= 40000)) throw new Error(String(task?.status_message || payload.status_message || 'DataForSEO keyword request failed').slice(0, 240));
  const result = task.result?.[0] || {};
  const items = (result.items || []).map(normalizeKeywordItem).filter(Boolean);
  return {
    configured: true,
    provider: 'DataForSEO',
    locationCode: Number(locationCode) || 2840,
    languageCode: String(languageCode || 'en'),
    keywords: items,
    returnedCount: items.length,
    totalAvailable: Number(result.total_count) || items.length,
    costUsd: Number(task.cost ?? payload.cost) || 0,
    dataSourceNote: 'Google keyword database. Search volume is approximate monthly Google search demand for the selected location; CPC and competition are paid-search metrics, not organic ranking difficulty.',
    note: items.length ? 'Third-party keyword estimates returned. Verify strategic fit and compare with first-party Search Console data.' : 'The provider returned no keyword ideas for these seeds.'
  };
}
module.exports = { credentialsConfigured, keywordIdeas, normalizeKeywordItem };
