'use strict';

function buildIndexingDiagnostics({ audit, indexInspection = [], pageComparisons = [] }) {
  const pages = Array.isArray(audit?.pages) ? audit.pages : [];
  const issues = Array.isArray(audit?.issues) ? audit.issues : [];
  const byUrl = new Map(pages.map(page => [normalize(page.url), page]));
  const issueCounts = issues.reduce((counts, issue) => {
    const key = String(issue.severity || 'Unrated');
    counts[key] = (counts[key] || 0) + 1;
    return counts;
  }, {});
  const indexed = indexInspection.filter(row => row.verdict === 'PASS');
  const unknown = indexInspection.filter(row => /unknown to google/i.test(String(row.coverageState || '')));
  const excluded = indexInspection.filter(row => row.verdict === 'FAIL' || /excluded|blocked|noindex/i.test([row.coverageState,row.robotsTxtState,row.indexingState].join(' ')));
  const urls = indexInspection.map(row => {
    const page = byUrl.get(normalize(row.inspectedUrl));
    const related = issues.filter(issue => normalize(issue.url) === normalize(row.inspectedUrl));
    const comparison = pageComparisons.find(item => normalize(item.url) === normalize(row.inspectedUrl));
    const flags = [];
    if (row.verdict === 'PASS') flags.push('Google reports this URL as indexed.');
    else if (/unknown to google/i.test(String(row.coverageState || ''))) flags.push('Google currently reports this URL as unknown; this is not proof of a robots or canonical block.');
    else flags.push('Google returned ' + String(row.verdict || 'an unavailable verdict') + ' for this URL; inspect the coverage details.');
    if (page?.robots && /noindex/i.test(page.robots)) flags.push('The crawl found a noindex directive; reconcile this with the intended indexability.');
    if (page?.canonical && normalize(page.canonical) !== normalize(row.inspectedUrl)) flags.push('The declared canonical points to a different URL; confirm that consolidation is intentional.');
    if (page && Number(page.inboundInternalLinks || 0) === 0 && normalize(page.url) !== normalize(audit?.target)) flags.push('No inbound internal links were found in the sampled crawl.');
    if (related.length) flags.push(related.map(issue => issue.code + ': ' + issue.message).join(' '));
    const metrics = comparison ? {
      prior: comparison.prior,
      current: comparison.current,
      hasSearchConsoleRows: Boolean((comparison.prior?.clicks || 0) || (comparison.prior?.impressions || 0) || (comparison.current?.clicks || 0) || (comparison.current?.impressions || 0))
    } : null;
    return {
      url: row.inspectedUrl,
      verdict: row.verdict,
      coverageState: row.coverageState || 'Not supplied',
      robotsTxtState: row.robotsTxtState || 'Not supplied',
      indexingState: row.indexingState || 'Not supplied',
      pageFetchState: row.pageFetchState || 'Not supplied',
      lastCrawlTime: row.lastCrawlTime || null,
      googleCanonical: row.googleCanonical || null,
      declaredCanonical: page?.canonical || null,
      httpStatus: page?.status ?? null,
      inboundInternalLinks: page?.inboundInternalLinks ?? null,
      sitemapDiscoveredCount: audit?.linkGraph?.sitemapUrlsDiscovered ?? null,
      sitemapCrawledCount: audit?.linkGraph?.sitemapPagesCrawled ?? null,
      metrics,
      observations: flags
    };
  });
  const actions = [];
  if (excluded.length) actions.push({ priority: 'Critical', title: 'Resolve confirmed indexing exclusions', rationale: 'Google returned a failing verdict or an explicit exclusion/blocking state for one or more sampled URLs.', evidence: excluded.map(x => x.inspectedUrl + ' — ' + (x.coverageState || x.indexingState || x.robotsTxtState)).join('; '), ownerCheck: 'Confirm each URL is intended to be indexable, then review robots.txt, meta robots, X-Robots-Tag, canonical and HTTP response.' });
  if (unknown.length) actions.push({ priority: 'High', title: 'Investigate URLs unknown to Google', rationale: 'Google URL Inspection does not currently know these sampled URLs.', evidence: unknown.map(x => x.inspectedUrl).join('; '), ownerCheck: 'Verify the live sitemap contains the canonical URL, ensure crawlable internal links exist, confirm HTTP 200 and a self-consistent canonical, then request indexing only after validation.' });
  const sitemapCount = Number(audit?.linkGraph?.sitemapUrlsDiscovered || 0);
  if (!sitemapCount) actions.push({ priority: 'High', title: 'Verify XML sitemap discovery and submission', rationale: 'The crawl did not discover any sitemap URLs.', evidence: 'linkGraph.sitemapUrlsDiscovered = 0', ownerCheck: 'Check robots.txt Sitemap directives, /sitemap.xml and sitemap index responses; submit the correct sitemap in Search Console.' });
  const noInbound = urls.filter(x => x.inboundInternalLinks === 0 && normalize(x.url) !== normalize(audit?.target));
  if (noInbound.length) actions.push({ priority: 'Medium', title: 'Strengthen internal discovery paths', rationale: 'Sampled pages have no inbound internal links in this crawl.', evidence: noInbound.map(x => x.url).join('; '), ownerCheck: 'Add contextual links from relevant indexable pages where useful; avoid sitewide links added solely to manipulate rankings.' });
  const canonicalMismatches = urls.filter(x => x.declaredCanonical && normalize(x.declaredCanonical) !== normalize(x.url));
  if (canonicalMismatches.length) actions.push({ priority: 'High', title: 'Review canonical URL alignment', rationale: 'The declared canonical differs from the inspected URL.', evidence: canonicalMismatches.map(x => x.url + ' → ' + x.declaredCanonical).join('; '), ownerCheck: 'Confirm whether each URL should be indexed independently or consolidated; do not rewrite canonicals automatically.' });
  const zeroRows = pageComparisons.filter(x => !((x.prior?.clicks || 0) || (x.prior?.impressions || 0) || (x.current?.clicks || 0) || (x.current?.impressions || 0))).length;
  return {
    generatedAt: new Date().toISOString(),
    summary: {
      urlsInspected: indexInspection.length,
      indexed: indexed.length,
      unknownToGoogle: unknown.length,
      excludedOrBlocked: excluded.length,
      sampledPagesCrawled: pages.length,
      sitemapUrlsDiscovered: sitemapCount,
      sitemapPagesCrawled: Number(audit?.linkGraph?.sitemapPagesCrawled || 0),
      issueCounts,
      urlsWithoutReturnedSearchConsoleRows: zeroRows
    },
    urls,
    prioritizedActions: actions,
    interpretation: [
      'URL Inspection is Google’s latest known index state, not a live crawl or ranking guarantee.',
      '“URL is unknown to Google” is distinct from an explicit noindex or robots block; investigate discovery and crawl paths before changing directives.',
      'Zero clicks and impressions with no returned page row means Search Console returned no page-level row for that URL in the selected window; it does not prove zero traffic or non-indexing.',
      'The crawl is bounded. Sitemap counts and internal-link observations describe only the crawler’s discovered sample.'
    ],
    safety: 'Read-only diagnostic. No website files, metadata, code, content, CMS settings, or production systems were changed.'
  };
}

function normalize(value) {
  try {
    const url = new URL(String(value || ''));
    url.hash = '';
    return url.href.replace(/\/$/, '').toLowerCase();
  } catch {
    return String(value || '').replace(/\/$/, '').toLowerCase();
  }
}

module.exports = { buildIndexingDiagnostics };
