'use strict';

const STOP = new Set(['the','and','for','with','from','your','our','how','what','why','best','top','near','in','on','to','of','a','an','is','are','by','at','it','this','that']);

function tokens(value) {
  return [...new Set(String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(/\\s+/).filter(x => x.length > 2 && !STOP.has(x)))];
}
function intentFor(query) {
  const q = String(query || '').toLowerCase();
  if (/\\b(buy|price|pricing|cost|coupon|discount|order|for sale|near me|quote)\\b/.test(q)) return 'Transactional';
  if (/\\b(review|reviews|vs|versus|compare|comparison|best|top|alternative|alternatives)\\b/.test(q)) return 'Commercial';
  if (/\\b(login|sign in|website|official|customer service|phone number)\\b/.test(q)) return 'Navigational';
  return 'Informational';
}
function overlapScore(a, b) {
  const aa = new Set(tokens(a)), bb = new Set(tokens(b));
  if (!aa.size || !bb.size) return 0;
  const common = [...aa].filter(x => bb.has(x)).length;
  return common / Math.max(aa.size, bb.size);
}
function mapPage(query, pages) {
  let best = null, score = 0;
  for (const page of pages) {
    const label = [page.title, page.h1, page.url].filter(Boolean).join(' ');
    const candidate = overlapScore(query, label);
    if (candidate > score) { score = candidate; best = page; }
  }
  return score >= 0.34 ? { url: best.url, title: best.title || best.h1 || best.url, matchScore: Number(score.toFixed(2)), mappingType: 'Lexical suggestion; verify search intent manually.' } : null;
}
function buildKeywordResearch({ report, audit, seedTerms = [] } = {}) {
  const rows = Array.isArray(report?.queryRows) ? report.queryRows : [];
  const pages = Array.isArray(audit?.pages) ? audit.pages : [];
  const measured = rows.map(row => {
    const query = String(row.query || '').trim();
    const impressions = Math.max(0, Number(row.impressions) || 0);
    const clicks = Math.max(0, Number(row.clicks) || 0);
    const ctr = Math.max(0, Number(row.ctr) || 0);
    const position = Math.max(0, Number(row.position) || 0);
    const demandScore = Math.min(35, Math.round(Math.log10(impressions + 1) * 10));
    const rankScore = position > 0 && position <= 20 ? 25 : position > 20 && position <= 50 ? 15 : 5;
    const ctrScore = Math.max(0, Math.min(15, Math.round((0.04 - ctr) * 250)));
    return { query, source: 'Google Search Console', intent: intentFor(query), clicks, impressions, ctr, averagePosition: position, priorityScore: demandScore + rankScore + ctrScore, mappedPage: mapPage(query, pages) };
  }).filter(x => x.query && x.impressions > 0).sort((a,b) => b.priorityScore-a.priorityScore || b.impressions-a.impressions);
  const clusterMap = new Map();
  for (const item of measured) {
    const key = tokens(item.query).sort().slice(0,3).join(' ') || item.query.toLowerCase();
    const cluster = clusterMap.get(key) || { name: item.query, intent: item.intent, keywords: [], totalImpressions: 0, totalClicks: 0, source: 'Google Search Console' };
    cluster.keywords.push(item); cluster.totalImpressions += item.impressions; cluster.totalClicks += item.clicks;
    if (item.priorityScore > (cluster.priorityScore || 0)) { cluster.priorityScore = item.priorityScore; cluster.name = item.query; cluster.intent = item.intent; }
    clusterMap.set(key, cluster);
  }
  const suggestions = [...new Set(seedTerms.map(x => String(x).trim()).filter(Boolean))].slice(0,20).map(seed => ({
    query: seed, source: 'User-provided seed', intent: intentFor(seed), status: 'Unvalidated',
    note: 'Research seed only. Search volume, CPC, keyword difficulty, rankings and demand have not been verified.'
  }));
  const clusters = [...clusterMap.values()].sort((a,b) => b.priorityScore-a.priorityScore).slice(0,30);
  return {
    generatedAt: new Date().toISOString(),
    website: audit?.target || report?.siteUrl || null,
    evidence: {
      searchConsoleAvailable: Boolean(report),
      searchConsoleRange: report?.startDate && report?.endDate ? { startDate: report.startDate, endDate: report.endDate } : null,
      queryCount: measured.length,
      crawledPages: pages.length,
      crawlCoverage: audit?.coverageNote || 'No matching crawl was supplied',
      metricsNote: 'Impressions, clicks, CTR and average position are observed Search Console metrics for this property and date range. Average position is not a fixed rank.'
    },
    measuredKeywords: measured.slice(0,100),
    clusters,
    seedSuggestions: suggestions,
    limitations: [
      'Search Console only reports queries for which this property received impressions; it is not a complete keyword database.',
      'Search volume, CPC, paid competition, keyword difficulty, backlink strength and competitor rankings are not available in this report.',
      'Suggested page mappings use lexical similarity between query text and crawled page titles, headings and URLs; confirm intent before changing pages.',
      'No ranking, traffic or revenue outcomes are forecast or guaranteed.'
    ]
  };
}
module.exports = { buildKeywordResearch, intentFor, mapPage };
