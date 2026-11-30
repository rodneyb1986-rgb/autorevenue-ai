'use strict';

function buildKeywordOpportunities(report, limit = 20) {
  if (!report || !Array.isArray(report.queryRows)) return [];
  const max = Math.max(1, Math.min(Number.parseInt(limit, 10) || 20, 50));
  return report.queryRows
    .map(row => ({
      query: String(row.query || '').trim(),
      clicks: Number(row.clicks) || 0,
      impressions: Number(row.impressions) || 0,
      ctr: Number(row.ctr) || 0,
      position: Number(row.position) || 0
    }))
    .filter(row => row.query && row.impressions > 0 && row.position > 3)
    .sort((a, b) => b.impressions - a.impressions || a.position - b.position)
    .slice(0, max)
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
      return { ...row, opportunityType, recommendedAction, source: 'Google Search Console', sourceRange: report.startDate && report.endDate ? report.startDate + ' to ' + report.endDate : null };
    });
}

module.exports = { buildKeywordOpportunities };
