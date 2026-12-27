'use strict';

const DAY = 86400000;
const WINDOWS = [7, 14, 28];
const MAX_PAGES = 16;
const GOOGLE_ANALYTICS_SCOPE = 'https://www.googleapis.com/auth/analytics.readonly';
const GOOGLE_SEARCH_SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';

function dateStamp(value) {
  const stamp = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0, 10) === value ? stamp : null;
}

function comparisonWindows(deployedOn, days, now = Date.now()) {
  const date = dateStamp(deployedOn);
  if (date === null || !WINDOWS.includes(days)) throw new Error('Enter a valid deployment date and choose 7, 14, or 28 days.');
  const iso = offset => new Date(date + offset * DAY).toISOString().slice(0, 10);
  const readyOn = iso(days + 4);
  return {
    deployedOn, days, readyOn, ready: now >= dateStamp(readyOn),
    before: { startDate: iso(-days), endDate: iso(-1) },
    after: { startDate: iso(1), endDate: iso(days) }
  };
}

function sameOriginUrl(value, site) {
  try {
    const url = new URL(value, site);
    if (url.origin !== site.origin || url.username || url.password) return null;
    url.hash = '';
    return url;
  } catch {
    return null;
  }
}

function evidencePages(validation, website) {
  const site = new URL(website);
  const pages = [];
  const measured = new Set();
  for (const record of validation.pages || []) {
    if (!record.url || !(record.status >= 200 && record.status < 300)) continue;
    const approved = sameOriginUrl(record.url, site);
    const live = sameOriginUrl(record.resolvedUrl || record.url, site);
    if (!approved || !live || measured.has(live.href)) continue;
    const canonical = record.canonical ? sameOriginUrl(record.canonical, live) : live;
    // A canonical on another host belongs outside this project's search measurements.
    const searchUrl = canonical?.href || null;
    measured.add(live.href);
    pages.push({ approvedUrl: approved.href, liveUrl: live.href, searchUrl, before: record.before || null,
      current: { title: record.title || '', description: record.description || '', status: record.status } });
    if (pages.length === MAX_PAGES) break;
  }
  return pages;
}

class ProviderError extends Error {
  constructor(source, status) {
    const descriptions = {
      401: 'Reconnect the Google account and try again.',
      403: 'Check Google account permissions and whether this API is enabled.',
      404: 'Check the selected Google property.',
      429: 'Google rate-limited this request. Try again shortly.'
    };
    super(source + ' returned HTTP ' + status + '. ' + (descriptions[status] || 'Try again or verify the report configuration.'));
  }
}

async function googleJson(url, accessToken, source, body) {
  let response;
  try {
    response = await fetch(url, {
      method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(12000),
      headers: { authorization: 'Bearer ' + accessToken, ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
  } catch {
    throw new Error(source + ' did not respond in time. Try again shortly.');
  }
  if (!response.ok) throw new ProviderError(source, response.status);
  return response.json().catch(() => { throw new Error(source + ' returned an unreadable report.'); });
}

function propertyCovers(property, page) {
  const url = new URL(page);
  const id = property.siteUrl;
  if (typeof id !== 'string' || property.permissionLevel === 'siteUnverifiedUser') return false;
  if (id.startsWith('sc-domain:')) {
    const domain = id.slice(10).toLowerCase();
    return url.hostname === domain || url.hostname.endsWith('.' + domain);
  }
  try {
    const prefix = new URL(id);
    return url.origin === prefix.origin &&
      (url.pathname === prefix.pathname || url.pathname.startsWith(prefix.pathname.replace(/\/$/, '') + '/'));
  } catch {
    return false;
  }
}

function numberOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

async function pageSearchReport(accessToken, pages, windows) {
  if (!accessToken) return { unavailable: 'Connect Google Search Console to read exact-page search data.' };
  const urls = [...new Set(pages.map(p => p.searchUrl).filter(Boolean))];
  if (!urls.length) return { unavailable: 'No verified page has a canonical URL within this project.' };
  const base = 'https://searchconsole.googleapis.com/webmasters/v3/sites';
  const source = 'Google Search Console';
  const data = await googleJson(base, accessToken, source);
  const properties = (data.siteEntry || []).filter(p => urls.every(url => propertyCovers(p, url)));
  const property = properties.find(p => p.siteUrl.startsWith('sc-domain:')) || properties[0];
  if (!property) return { unavailable: 'The connected Google account has no verified Search Console property covering these pages.' };
  const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const expression = '^(' + urls.map(escapeRegex).join('|') + ')$';
  if (expression.length > 4096) return { unavailable: 'The approved URLs are too long for a single Search Console filter.' };
  const endpoint = base + '/' + encodeURIComponent(property.siteUrl) + '/searchAnalytics/query';
  const periods = Object.entries({ before: windows.before, after: windows.after });
  const reports = await Promise.all(periods.map(async ([key, dates]) => {
    const report = await googleJson(endpoint, accessToken, source, {
      ...dates, type: 'web', dimensions: ['page'], aggregationType: 'byPage', dataState: 'final',
      rowLimit: urls.length,
      dimensionFilterGroups: [{ filters: [{ dimension: 'page', operator: 'includingRegex', expression }] }]
    });
    const rows = Object.fromEntries((report.rows || []).filter(r => urls.includes(r.keys?.[0])).map(r => [
      r.keys[0], { clicks: numberOrNull(r.clicks), impressions: numberOrNull(r.impressions) }
    ]));
    return [key, rows];
  }));
  return { property: property.siteUrl, rows: Object.fromEntries(reports) };
}

async function analyticsStream(accessToken, propertyId, hostname) {
  const endpoint = 'https://analyticsadmin.googleapis.com/v1beta/properties/' + propertyId + '/dataStreams';
  let pageToken = '';
  const matches = [];
  do {
    const params = new URLSearchParams({ pageSize: '200', ...(pageToken ? { pageToken } : {}) });
    const data = await googleJson(endpoint + '?' + params, accessToken, 'Google Analytics Admin API');
    for (const stream of data.dataStreams || []) {
      if (stream.type !== 'WEB_DATA_STREAM') continue;
      let streamHost;
      try { streamHost = new URL(stream.webStreamData?.defaultUri).hostname; } catch { continue; }
      const id = stream.name?.split('/').at(-1);
      if (streamHost === hostname && /^\d+$/.test(id || '')) matches.push(id);
    }
    pageToken = data.nextPageToken || '';
  } while (pageToken && matches.length < 2);
  return matches;
}

async function pageAnalyticsReport(accessToken, propertyId, pages, windows, website) {
  if (!propertyId) return { unavailable: 'Enter the GA4 property ID to report purchases and revenue.' };
  if (!accessToken) return { unavailable: 'Connect Google Analytics to read organic landing-page purchases and revenue.' };
  const site = new URL(website);
  const paths = [...new Set(pages.map(p => new URL(p.liveUrl)).filter(url => !url.search).map(url => url.pathname))];
  if (!paths.length) return { unavailable: 'No verified page has a landing path without a query string.' };
  const streams = await analyticsStream(accessToken, propertyId, site.hostname);
  if (streams.length !== 1) return { unavailable: streams.length
    ? 'More than one web stream matches the project hostname. Use a GA4 property with one matching stream.'
    : 'This GA4 property has no web stream for the exact project hostname.' };
  const equals = (fieldName, value) => ({ filter: { fieldName, stringFilter: { matchType: 'EXACT', value, caseSensitive: true } } });
  const metrics = ['sessions', 'ecommercePurchases', 'purchaseRevenue'];
  const endpoint = 'https://analyticsdata.googleapis.com/v1beta/properties/' + propertyId + ':runReport';
  const report = await googleJson(endpoint, accessToken, 'Google Analytics Data API', {
    dateRanges: [{ ...windows.before, name: 'before' }, { ...windows.after, name: 'after' }],
    dimensions: [{ name: 'landingPage' }, { name: 'dateRange' }],
    metrics: metrics.map(name => ({ name })), limit: String(paths.length * 2),
    dimensionFilter: { andGroup: { expressions: [
      equals('streamId', streams[0]), equals('hostName', site.hostname), equals('sessionDefaultChannelGroup', 'Organic Search'),
      { filter: { fieldName: 'landingPage', inListFilter: { values: paths, caseSensitive: true } } }
    ] } }
  });
  const rows = { before: {}, after: {} };
  const metadata = report.metadata || {};
  const currency = /^[A-Z]{3}$/.test(metadata.currencyCode || '') ? metadata.currencyCode : null;
  const restricted = new Set((metadata.schemaRestrictionResponse?.activeMetricRestrictions || []).map(item => item.metricName));
  for (const row of report.rows || []) {
    const dims = Object.fromEntries((report.dimensionHeaders || []).map((header, i) => [header.name, row.dimensionValues?.[i]?.value]));
    if (!['before', 'after'].includes(dims.dateRange) || !paths.includes(dims.landingPage)) continue;
    const values = Object.fromEntries((report.metricHeaders || []).map((header, i) => [
      header.name, restricted.has(header.name) ? null : numberOrNull(row.metricValues?.[i]?.value)
    ]));
    rows[dims.dateRange][dims.landingPage] = {
      sessions: values.sessions ?? null, purchases: values.ecommercePurchases ?? null,
      purchaseRevenue: currency ? values.purchaseRevenue ?? null : null
    };
  }
  return { propertyId, streamId: streams[0], currency, timeZone: metadata.timeZone || null, rows,
    limited: !!(metadata.subjectToThresholding || metadata.dataLossFromOtherRow || metadata.samplingMetadatas?.length || restricted.size) };
}

module.exports = { GOOGLE_ANALYTICS_SCOPE, GOOGLE_SEARCH_SCOPE, dateStamp, comparisonWindows, evidencePages, pageSearchReport, pageAnalyticsReport };
