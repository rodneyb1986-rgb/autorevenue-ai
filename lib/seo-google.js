'use strict';

const crypto = require('node:crypto');
const { GoogleAuth } = require('google-auth-library');
const { validatePublicTarget } = require('./seo-crawler');

function decodeServiceAccount(raw) {
  if (!raw) throw new Error('Google Search Console is not connected. Add GOOGLE_SERVICE_ACCOUNT_JSON in Render and grant its service-account email access to your Search Console property.');
  let account;
  try { account = JSON.parse(raw); } catch { throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON must contain valid service-account JSON.'); }
  if (!account.client_email || !account.private_key) throw new Error('The Google service-account JSON is missing client_email or private_key.');
  return account;
}

function base64url(value) {
  return Buffer.from(value).toString('base64url');
}

async function googleAccessToken(serviceAccountJson) {
  // Prefer Render-managed Workload Identity Federation when configured. Render
  // supplies GOOGLE_APPLICATION_CREDENTIALS at runtime; never set it manually.
  if (process.env.GCP_WORKLOAD_IDENTITY_PROVIDER) {
    if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      throw new Error('Render Google OIDC credentials are not available yet. Confirm GCP_WORKLOAD_IDENTITY_PROVIDER is set and redeploy the test service.');
    }
    const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/webmasters.readonly'] });
    const client = await auth.getClient();
    const result = await client.getAccessToken();
    if (!result?.token) throw new Error('Google Workload Identity authentication did not return an access token.');
    return result.token;
  }

  // Backward-compatible fallback for a service-account JSON key.
  const account = decodeServiceAccount(serviceAccountJson);
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64url(JSON.stringify({
    iss: account.client_email,
    scope: 'https://www.googleapis.com/auth/webmasters.readonly',
    aud: account.token_uri || 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600
  }));
  const unsigned = header + '.' + claim;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  signer.end();
  const assertion = unsigned + '.' + signer.sign(account.private_key, 'base64url');
  const response = await fetch(account.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion
    }),
    signal: AbortSignal.timeout(12000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) throw new Error('Google authorization failed. Verify Google OIDC configuration or service-account key and Search Console property permissions.');
  return data.access_token;
}

async function searchConsoleReport({ serviceAccountJson, accessToken: suppliedAccessToken, siteUrl, startDate, endDate, includeDaily = false }) {
  const accessToken = suppliedAccessToken || await googleAccessToken(serviceAccountJson);
  const base = 'https://searchconsole.googleapis.com/webmasters/v3/sites/' + encodeURIComponent(siteUrl);
  const headers = { authorization: 'Bearer ' + accessToken, 'content-type': 'application/json' };
  const dailyRowsRequest = includeDaily
    ? fetch(base + '/searchAnalytics/query', {
      method: 'POST', headers, signal: AbortSignal.timeout(12000),
      body: JSON.stringify({ startDate, endDate, type: 'web', aggregationType: 'byProperty',
        dimensions: ['date'], dataState: 'final' })
    }).then(async response => {
      if (!response.ok) return [];
      const data = await response.json();
      return (data.rows || []).filter(row => /^\d{4}-\d{2}-\d{2}$/.test(row.keys?.[0]) && Number.isFinite(row.clicks))
        .map(row => ({ date: row.keys[0], clicks: row.clicks }))
        .sort((a, b) => a.date.localeCompare(b.date));
    }).catch(() => [])
    : Promise.resolve([]);
  const [siteResponse, queryResponse, pageResponse, totalsResponse, dailyRows] = await Promise.all([
    fetch('https://searchconsole.googleapis.com/webmasters/v3/sites', { headers, signal: AbortSignal.timeout(12000) }),
    fetch(base + '/searchAnalytics/query', {
      method: 'POST', headers,
      body: JSON.stringify({ startDate, endDate, dimensions: ['query'], rowLimit: 1000, dataState: 'final' }),
      signal: AbortSignal.timeout(20000)
    }),
    fetch(base + '/searchAnalytics/query', {
      method: 'POST', headers,
      body: JSON.stringify({ startDate, endDate, dimensions: ['page'], rowLimit: 1000, dataState: 'final' }),
      signal: AbortSignal.timeout(20000)
    }),
    fetch(base + '/searchAnalytics/query', {
      method:'POST', headers, signal:AbortSignal.timeout(20000),
      body: JSON.stringify({startDate,endDate,type:'web',aggregationType:'byProperty',dataState:'final'})
    }),
    dailyRowsRequest
  ]);
  const [siteData, queryData, pageData] = await Promise.all([
    siteResponse.json().catch(() => ({})),
    queryResponse.json().catch(() => ({})),
    pageResponse.json().catch(() => ({}))
  ]);
  if (!siteResponse.ok) {
    const apiMessage = siteData.error?.message || siteData.error?.status || 'Google did not provide an error description.';
    const status = siteResponse.status;
    const hint = status === 403 ? ' Enable the Google Search Console API in the Google Cloud project used by this OAuth client, and confirm the connected Google account has access to this Search Console property.' : status === 401 ? ' Reconnect the Google account and approve Search Console read-only access.' : '';
    throw new Error(`Google Search Console property lookup failed (HTTP ${status}): ${apiMessage}.${hint}`);
  }
  if (!queryResponse.ok) throw new Error(queryData.error?.message || 'Search Console query report failed.');
  if (!pageResponse.ok) throw new Error(pageData.error?.message || 'Search Console page report failed.');
  const property = (siteData.siteEntry || []).find(item => item.siteUrl === siteUrl);
  if (!property) throw new Error('The configured Search Console property was not returned for this account. Add the service-account email as a user of this exact property.');
  const sum = rows => (rows || []).reduce((acc, row) => ({
    clicks: acc.clicks + (Number(row.clicks) || 0),
    impressions: acc.impressions + (Number(row.impressions) || 0),
    weightedPosition: acc.weightedPosition + ((Number(row.position) || 0) * (Number(row.impressions) || 0))
  }), { clicks: 0, impressions: 0, weightedPosition: 0 });
  if (!totalsResponse.ok) throw new Error('Search Console property totals unavailable.');
  const total=(await totalsResponse.json()).rows?.[0];
  const queryTotals = sum(queryData.rows), pageTotals = sum(pageData.rows);
  return {
    siteUrl, startDate, endDate, fetchedAt: new Date().toISOString(),
    aggregation:'byProperty', searchType:'web', dataState:'final',
    clicks:total?.clicks??null, impressions:total?.impressions??null,
    ctr:total?.ctr??null, averagePosition:total?.position??null,
    queryRows: (queryData.rows || []).map(row => ({ query: row.keys?.[0] || '', clicks: row.clicks || 0, impressions: row.impressions || 0, ctr: row.ctr || 0, position: row.position || 0 })),
    pageRows: (pageData.rows || []).map(row => ({ page: row.keys?.[0] || '', clicks: row.clicks || 0, impressions: row.impressions || 0, ctr: row.ctr || 0, position: row.position || 0 })),
    queryTotals, pageTotals,
    ...(includeDaily ? { dailyRows } : {}),
    propertyPermissionLevel: property.permissionLevel || 'unknown',
    note: 'Property totals are reported directly. Query and page lists are limited to returned rows and may omit anonymized queries. Average position is a search-result metric, not a guaranteed rank.'
  };
}

async function inspectUrlIndexing({ accessToken, siteUrl, inspectionUrl, languageCode = 'en-US' }) {
  const response = await fetch('https://searchconsole.googleapis.com/v1/urlInspection/index:inspect', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + accessToken, 'content-type': 'application/json' },
    body: JSON.stringify({ inspectionUrl, siteUrl, languageCode }),
    signal: AbortSignal.timeout(20000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message || 'Google URL Inspection request failed.');
  const result = data.inspectionResult || {};
  const index = result.indexStatusResult || {};
  return {
    inspectedUrl: inspectionUrl,
    verdict: index.verdict || 'VERDICT_UNAVAILABLE',
    coverageState: index.coverageState || null,
    robotsTxtState: index.robotsTxtState || null,
    indexingState: index.indexingState || null,
    pageFetchState: index.pageFetchState || null,
    googleCanonical: index.googleCanonical || null,
    userCanonical: index.userCanonical || null,
    lastCrawlTime: index.lastCrawlTime || null,
    crawledAs: index.crawledAs || null,
    referringUrls: Array.isArray(index.referringUrls) ? index.referringUrls.slice(0, 10) : [],
    sitemap: Array.isArray(index.sitemap) ? index.sitemap.slice(0, 10) : [],
    richResults: result.richResultsResult?.verdict || null
  };
}

async function chromeUxFieldData(url, apiKey) {
  if (!apiKey) return { available: false, reason: 'Add GOOGLE_PAGESPEED_API_KEY to enable Chrome UX Report field data.' };
  const parsed = new URL(url);
  const origin = parsed.origin;
  const endpoint = new URL('https://chromeuxreport.googleapis.com/v1/records:queryRecord');
  endpoint.searchParams.set('key', apiKey);
  const headers = { 'content-type': 'application/json' };
  const metrics = ['largest_contentful_paint', 'interaction_to_next_paint', 'cumulative_layout_shift'];
  const request = async payload => {
    const response = await fetch(endpoint, {
      method: 'POST', headers, body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20000)
    });
    const data = await response.json().catch(() => ({}));
    return { response, data };
  };
  // Try the exact page first. If it has no field-data record, try the
  // origin-level record so smaller sites can still get representative data.
  let result = await request({ url, metrics });
  let scope = 'url';
  if (!result.response.ok && result.response.status === 404) {
    result = await request({ origin, metrics });
    scope = 'origin';
  }
  const { response, data } = result;
  if (!response.ok) return { available: false, reason: data.error?.message || 'Chrome UX Report data is unavailable for this URL or origin.' };
  const record = data.record || {};
  const values = record.metrics || {};
  const parsedMetrics = {};
  for (const [key, value] of Object.entries(values)) {
    parsedMetrics[key] = {
      p75: value.percentiles?.p75 ?? null,
      histogram: (value.histogram || []).map(bin => ({ start: bin.start, end: bin.end, density: bin.density }))
    };
  }
  return {
    available: Object.keys(parsedMetrics).length > 0,
    scope,
    collectionPeriod: record.collectionPeriod || null,
    formFactor: 'All available form factors',
    metrics: parsedMetrics,
    note: scope === 'origin'
      ? 'URL-level field data was unavailable, so origin-level Chrome UX Report data is shown for the site.'
      : 'Chrome UX Report field data is aggregated from opted-in Chrome users over a rolling collection period. It may be unavailable for low-traffic URLs or origins.'
  };
}

async function pageSpeedReport({ url, apiKey }) {
  const validatedUrl = await validatePublicTarget(url);
  const endpoint = new URL('https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
  endpoint.searchParams.set('url', validatedUrl);
  endpoint.searchParams.set('strategy', 'mobile');
  for (const category of ['performance', 'seo', 'accessibility', 'best-practices']) endpoint.searchParams.append('category', category);
  if (apiKey) endpoint.searchParams.set('key', apiKey);
  const response = await fetch(endpoint, { signal: AbortSignal.timeout(60000) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message || 'PageSpeed Insights request failed.');
  const audits = data.lighthouseResult?.audits || {};
  const categories = data.lighthouseResult?.categories || {};
  const metric = id => {
    const item = audits[id];
    return item ? { value: item.numericValue ?? null, displayValue: item.displayValue || '', score: item.score ?? null } : null;
  };
  const fieldData = await chromeUxFieldData(validatedUrl, apiKey).catch(error => ({ available: false, reason: String(error.message || 'Chrome UX Report request failed') }));
  return {
    url: data.id || url,
    fetchedAt: new Date().toISOString(),
    strategy: 'mobile',
    fieldData,
    scores: Object.fromEntries(['performance','seo','accessibility','best-practices'].map(key => [key, categories[key]?.score == null ? null : Math.round(categories[key].score * 100)])),
    labMetrics: {
      lcp: metric('largest-contentful-paint'),
      cls: metric('cumulative-layout-shift'),
      tbt: metric('total-blocking-time'),
      speedIndex: metric('speed-index'),
      fcp: metric('first-contentful-paint'),
      inp: metric('interaction-to-next-paint')
    },
    opportunities: Object.values(audits).filter(item => item.details?.type === 'opportunity' && item.score !== null && item.score < 1).slice(0, 12).map(item => ({ id: item.id, title: item.title, description: item.description, displayValue: item.displayValue || '' })),
    diagnostics: Object.values(audits).filter(item => item.details?.type === 'table' && item.score !== null && item.score < 1).slice(0, 12).map(item => ({ id: item.id, title: item.title, description: item.description })),
    reportUrl: data.lighthouseResult?.finalDisplayedUrl || data.id || url,
    note: 'These are Lighthouse lab results from a single mobile test, not field Core Web Vitals. Field LCP, INP and CLS require Chrome UX Report or Search Console data.'
  };
}

async function searchConsoleProperties({ accessToken: suppliedAccessToken, serviceAccountJson } = {}) {
  const accessToken = suppliedAccessToken || await googleAccessToken(serviceAccountJson);
  const response = await fetch('https://searchconsole.googleapis.com/webmasters/v3/sites', {
    headers: { authorization: 'Bearer ' + accessToken },
    signal: AbortSignal.timeout(12000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const status = response.status;
    const message = data.error?.message || data.error?.status || 'Google did not provide an error description.';
    const hint = status === 403
      ? ' Confirm this Google account has access to the exact Search Console property and that the Search Console API is enabled.'
      : status === 401 ? ' Reconnect Google Search Console and approve read-only access.' : '';
    throw new Error(`Could not list Search Console properties (HTTP ${status}): ${message}.${hint}`);
  }
  return (data.siteEntry || []).map(item => ({
    siteUrl: String(item.siteUrl || ''),
    permissionLevel: String(item.permissionLevel || 'unknown')
  })).filter(item => item.siteUrl).sort((a,b) => a.siteUrl.localeCompare(b.siteUrl));
}

module.exports = { decodeServiceAccount, googleAccessToken, searchConsoleReport, searchConsoleProperties, inspectUrlIndexing, pageSpeedReport, chromeUxFieldData };
