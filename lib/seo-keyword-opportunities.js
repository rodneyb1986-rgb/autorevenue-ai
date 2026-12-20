'use strict';

function median(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return 0;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function positionBucket(position) {
  if (position <= 10) return '1-10';
  if (position <= 20) return '11-20';
  return '21+';
}

function scoreOpportunity(row, bucketMedianCtr) {
  // A transparent prioritization heuristic, not a prediction of ranking or revenue.
  const demand = Math.min(35, Math.round(Math.log10(row.impressions + 1) * 10));
  const position = row.position <= 10 ? 30 : row.position <= 20 ? 24 : 12;
  const ctrGap = Math.max(0, Math.min(15, Math.round((bucketMedianCtr - row.ctr) * 1000)));
  const priorityScore = Math.max(0, Math.min(80, demand + position + ctrGap));
  return {
    priorityScore,
    priorityBand: priorityScore >= 60 ? 'High' : priorityScore >= 42 ? 'Medium' : 'Low',
    scoreBreakdown: { impressionDemand: demand, rankingProximity: position, relativeCtrGap: ctrGap },
    scoreNote: 'Heuristic based only on this report: impressions, average position and CTR versus the median CTR for the same position band. Not a traffic, revenue or ranking forecast.'
  };
}

function buildKeywordOpportunities(report, limit = 20) {
  if (!report || !Array.isArray(report.queryRows)) return [];
  const max = Math.max(1, Math.min(Number.parseInt(limit, 10) || 20, 50));
  const rows = report.queryRows
    .map(row => ({
      query: String(row.query || '').trim(),
      clicks: Number(row.clicks) || 0,
      impressions: Number(row.impressions) || 0,
      ctr: Number(row.ctr) || 0,
      position: Number(row.position) || 0
    }))
    .filter(row => row.query && row.impressions > 0 && row.position > 3 && row.position > 0);
  const medians = {};
  for (const bucket of ['1-10', '11-20', '21+']) {
    medians[bucket] = median(rows.filter(row => positionBucket(row.position) === bucket).map(row => row.ctr));
  }
  return rows
    .map(row => {
      let opportunityType, recommendedAction;
      if (row.position <= 10) {
        opportunityType = 'Page-one improvement';
        recommendedAction = 'Review the page already earning impressions for this query. Improve intent match, title/snippet clarity, useful content and relevant internal links.';
      } else if (row.position <= 20) {
        opportunityType = 'Page-two opportunity';
        recommendedAction = 'Inspect the most relevant existing page and strengthen its topical coverage, supporting evidence and internal links before creating a new URL.';
      } else {
        opportunityType = 'Relevance / coverage review';
        recommendedAction = 'Confirm this query fits the business and search intent. If it does, assess whether an existing page needs expansion or a genuinely distinct page is justified.';
      }
      return {
        ...row,
        ...scoreOpportunity(row, medians[positionBucket(row.position)]),
        opportunityType,
        recommendedAction,
        source: 'Google Search Console',
        sourceRange: report.startDate && report.endDate ? report.startDate + ' to ' + report.endDate : null
      };
    })
    .sort((a, b) => b.priorityScore - a.priorityScore || b.impressions - a.impressions)
    .slice(0, max);
}


function topicTokens(value) {
  const stop = new Set(['the','and','for','with','from','your','our','how','what','why','best','top','near','in','on','to','of','a','an']);
  return new Set(String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(token => token.length > 2 && !stop.has(token)));
}

function matchTopicToSearchConsole(topic, report, limit = 5) {
  const rows = Array.isArray(report?.queryRows) ? report.queryRows : [];
  const topicSet = topicTokens(topic);
  if (!topicSet.size || !rows.length) return { status: 'unvalidated', matchedQueries: [], priorityScore: null, priorityBand: 'Unvalidated', sourceRange: report?.startDate && report?.endDate ? report.startDate + ' to ' + report.endDate : null };
  const normalized = rows.map(row => ({
    query: String(row.query || '').trim(),
    clicks: Number(row.clicks) || 0,
    impressions: Number(row.impressions) || 0,
    ctr: Number(row.ctr) || 0,
    position: Number(row.position) || 0
  })).filter(row => row.query && row.impressions > 0);
  const buckets = {};
  for (const bucket of ['1-10', '11-20', '21+']) {
    buckets[bucket] = median(normalized.filter(row => positionBucket(row.position) === bucket).map(row => row.ctr));
  }
  const matches = normalized.map(row => {
    const querySet = topicTokens(row.query);
    const overlap = [...querySet].filter(token => topicSet.has(token)).length;
    const coverage = querySet.size ? overlap / querySet.size : 0;
    const topicCoverage = topicSet.size ? overlap / topicSet.size : 0;
    // A single generic token is too weak to validate a topic. Require at least
    // two shared terms so broad queries cannot create misleading demand evidence.
    const matched = overlap >= 2 && (coverage >= 0.6 || topicCoverage >= 0.5);
    if (!matched) return null;
    return { ...row, matchCoverage: Number(coverage.toFixed(2)), ...scoreOpportunity(row, buckets[positionBucket(row.position)]) };
  }).filter(Boolean).sort((a, b) => b.priorityScore - a.priorityScore || b.impressions - a.impressions).slice(0, Math.max(1, Math.min(Number(limit) || 5, 10)));
  const best = matches[0];
  return {
    status: matches.length ? 'matched' : 'unvalidated',
    matchedQueries: matches,
    priorityScore: best?.priorityScore ?? null,
    priorityBand: best?.priorityBand || 'Unvalidated',
    source: matches.length ? 'Google Search Console' : null,
    sourceRange: report?.startDate && report?.endDate ? report.startDate + ' to ' + report.endDate : null,
    note: matches.length ? 'Lexical topic/query overlap only; matched query data is observed in Search Console. This does not establish identical search intent. Priority is a heuristic, not a forecast.' : 'No sufficiently close query match was found in the connected Search Console report; demand is unvalidated.'
  };
}


function buildPageQueryOpportunities(report, limit = 20) {
  if (!report || !Array.isArray(report.queryPageRows)) return [];
  const max = Math.max(1, Math.min(Number.parseInt(limit, 10) || 20, 50));
  const rows = report.queryPageRows.map(row => ({
    query: String(row.query || '').trim(),
    page: String(row.page || '').trim(),
    clicks: Number(row.clicks) || 0,
    impressions: Number(row.impressions) || 0,
    ctr: Number(row.ctr) || 0,
    position: Number(row.position) || 0
  })).filter(row => row.query && row.page && row.impressions > 0 && row.position > 3);
  const medians = {};
  for (const bucket of ['1-10', '11-20', '21+']) {
    medians[bucket] = median(rows.filter(row => positionBucket(row.position) === bucket).map(row => row.ctr));
  }
  return rows.map(row => {
    const opportunity = scoreOpportunity(row, medians[positionBucket(row.position)]);
    const action = row.position <= 10
      ? 'Improve the existing ranking page: test title and snippet alignment, strengthen the answer to this query, and add relevant internal links.'
      : row.position <= 20
        ? 'Strengthen this existing page before creating another URL: improve intent coverage, evidence, structure, and internal links.'
        : 'Validate relevance and search intent first. Create a new page only if the query represents a distinct, valuable intent not served by this URL.';
    return {
      ...row,
      ...opportunity,
      opportunityType: row.position <= 10 ? 'Page-one improvement' : row.position <= 20 ? 'Page-two opportunity' : 'Relevance / coverage review',
      recommendedAction: action,
      source: 'Google Search Console query/page report',
      sourceRange: report.startDate && report.endDate ? report.startDate + ' to ' + report.endDate : null
    };
  }).sort((a, b) => b.priorityScore - a.priorityScore || b.impressions - a.impressions).slice(0, max);
}

module.exports = { buildKeywordOpportunities, buildPageQueryOpportunities, scoreOpportunity, matchTopicToSearchConsole };
