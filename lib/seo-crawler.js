'use strict';

const dns = require('node:dns').promises;
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const { evaluateProductPage, summarizeReadiness } = require('./ecommerce-ai-readiness');

const DEFAULT_MAX_PAGES = 250;
const MAX_PAGE_CEILING = 250;
const MAX_CRAWL_DURATION_MS = 120000;
const MAX_SITEMAP_FILES = 25;
const MAX_SITEMAP_URLS = 5000;
function configuredPageLimit() {
  const requested = Number.parseInt(process.env.SEO_MAX_PAGES || String(DEFAULT_MAX_PAGES), 10);
  return Number.isFinite(requested) ? Math.max(1, Math.min(requested, MAX_PAGE_CEILING)) : DEFAULT_MAX_PAGES;
}
const MAX_BYTES = 1024 * 1024;
const TIMEOUT_MS = 9000;

function isPublicAddress(address) {
  const family = net.isIP(address);
  if (family === 4) {
    const p = address.split('.').map(Number);
    const [a,b] = p;
    if (a===0 || a===10 || a===127 || a>=224) return false;
    if (a===100 && b>=64 && b<=127) return false;
    if (a===169 && b===254) return false;
    if (a===172 && b>=16 && b<=31) return false;
    if (a===192 && (b===0 || b===168)) return false;
    if (a===198 && (b===18 || b===19 || b===51)) return false;
    if (a===203 && b===0) return false;
    return true;
  }
  if (family === 6) {
    const normalized = address.toLowerCase();
    // Permit only globally-routable 2000::/3 addresses; reject documentation and transition ranges.
    return /^[23]/.test(normalized) && !normalized.startsWith('2001:db8:') && !normalized.startsWith('2002:');
  }
  return false;
}

async function resolvePublic(hostname) {
  if (net.isIP(hostname)) {
    if (!isPublicAddress(hostname)) throw new Error('The target resolves to a non-public address and cannot be audited.');
    return [{ address: hostname, family: net.isIP(hostname) }];
  }
  const records = await dns.lookup(hostname, { all: true, verbatim: true });
  if (!records.length || records.some(record => !isPublicAddress(record.address))) {
    throw new Error('The target host resolves to a private, reserved, or otherwise non-public address.');
  }
  return records;
}

function safeTarget(input, base) {
  let url;
  try { url = base ? new URL(input, base) : new URL(input); } catch { throw new Error('Enter a valid website URL, including https://.'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Only public HTTP or HTTPS website URLs are supported.');
  if (url.port && !['80','443'].includes(url.port)) throw new Error('Only standard HTTP and HTTPS ports can be audited.');
  if (url.protocol === 'https:' && url.port === '80') throw new Error('Unsupported target port.');
  if (url.protocol === 'http:' && url.port === '443') throw new Error('Unsupported target port.');
  url.hash = '';
  return url;
}

async function requestText(url, redirects = 0) {
  const records = await resolvePublic(url.hostname);
  const selected = records.find(record => record.family === 4) || records[0];
  const transport = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = transport.request(url, {
      method: 'GET',
      headers: { 'user-agent': 'AutoRevenueSEOAudit/1.0 (+https://autorevenueai.com; limited technical audit)', accept: 'text/html,application/xhtml+xml,text/plain,application/xml;q=0.9,*/*;q=0.1' },
      timeout: TIMEOUT_MS,
      lookup: (_hostname, options, callback) => {
        if (options && options.all) callback(null, records);
        else callback(null, selected.address, selected.family);
      }
    }, res => {
      const status = res.statusCode || 0;
      if ([301,302,303,307,308].includes(status) && res.headers.location) {
        res.resume();
        if (redirects >= 5) return reject(new Error('The target exceeded five redirects.'));
        let next;
        try { next = safeTarget(res.headers.location, url); } catch (error) { return reject(error); }
        if (next.hostname !== url.hostname) return reject(new Error('Cross-domain redirects are not followed by this audit.'));
        return requestText(next, redirects + 1).then(resolve, reject);
      }
      const chunks = [];
      let size = 0;
      res.on('data', chunk => {
        size += chunk.length;
        if (size > MAX_BYTES) {
          req.destroy(new Error('Response exceeded the 1 MB audit limit.'));
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => resolve({
        status, headers: res.headers,
        body: Buffer.concat(chunks).toString('utf8'),
        finalUrl: url.toString()
      }));
    });
    req.on('timeout', () => req.destroy(new Error('The website did not respond within nine seconds.')));
    req.on('error', reject);
    req.end();
  });
}

function decode(value) {
  return String(value || '').replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
}
function stripTags(value) { return decode(String(value || '').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()); }
function attr(tag, name) {
  const match = String(tag).match(new RegExp(`\\b${name}\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))`, 'i'));
  return match ? decode(match[1] ?? match[2] ?? match[3] ?? '') : '';
}
function metaContent(html, key) {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const tag of tags) if (attr(tag, 'name').toLowerCase() === key.toLowerCase() || attr(tag, 'property').toLowerCase() === key.toLowerCase()) return attr(tag, 'content');
  return '';
}

function shouldAnalyzeResponse(status, contentType) {
  // Keep error responses in the audit even when servers return plain text or
  // another non-HTML body; otherwise broken internal URLs disappear silently.
  return Number(status) >= 400 || /text\/html|application\/xhtml\+xml/i.test(String(contentType || ''));
}

function inspectJsonLd(blocks) {
  const types = new Set();
  const items = [];
  const visit = value => {
    if (Array.isArray(value)) { value.forEach(visit); return; }
    if (!value || typeof value !== 'object') return;
    const rawType = value['@type'];
    const itemTypes = (Array.isArray(rawType) ? rawType : rawType ? [rawType] : []).map(x => String(x).split('/').pop()).filter(Boolean);
    for (const type of itemTypes) types.add(type);
    if (itemTypes.length) items.push({ types: itemTypes, value });
    for (const [key, child] of Object.entries(value)) if (child && typeof child === 'object') visit(child);
  };
  let invalid = 0;
  for (const block of blocks) {
    const closeIndex = block.toLowerCase().lastIndexOf('</script>');
    const body = block.slice(block.indexOf('>') + 1, closeIndex >= 0 ? closeIndex : undefined);
    try { visit(JSON.parse(body)); } catch { invalid++; }
  }
  const reviews = [];
  const required = { Organization: ['name', 'url'], LocalBusiness: ['name', 'address'], Product: ['name'], Article: ['headline', 'datePublished', 'author'], NewsArticle: ['headline', 'datePublished', 'author'], BreadcrumbList: ['itemListElement'] };
  for (const item of items) for (const type of item.types) {
    const missing = (required[type] || []).filter(key => item.value[key] == null || item.value[key] === '');
    if (missing.length) reviews.push({ type, missing });
  }
  return { types: [...types].sort(), items: items.length, invalid, reviews };
}

function analyzeHtml(html, pageUrl, status, headers) {
  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? stripTags(titleMatch[1]) : '';
  // Count visible text rather than raw HTML so scripts, styles, and markup do
  // not inflate the content-depth signal. This is a review heuristic, not a
  // ranking threshold; transactional and utility pages may intentionally be short.
  const visibleText = stripTags(html.replace(/<head[\s\S]*?<\/head>/gi, ' ').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' '));
  const wordCount = visibleText ? visibleText.split(/\s+/).filter(Boolean).length : 0;
  const description = metaContent(html, 'description');
  const robots = metaContent(html, 'robots') || metaContent(html, 'googlebot');
  const canonicals = (html.match(/<link\b[^>]*>/gi) || []).filter(tag => attr(tag, 'rel').toLowerCase().split(/\s+/).includes('canonical')).map(tag => attr(tag, 'href')).filter(Boolean);
  const h1 = (html.match(/<h1\b[^>]*>[\s\S]*?<\/h1>/gi) || []).map(stripTags);
  const images = html.match(/<img\b[^>]*>/gi) || [];
  const missingAlt = images.filter(tag => !/\balt\s*=/i.test(tag) || attr(tag, 'alt').trim() === '').length;
  const links = (html.match(/<a\b[^>]*>/gi) || []).map(tag => attr(tag, 'href')).filter(Boolean);
  const pageIssues = [];
  const add = (severity, code, message) => pageIssues.push({ severity, code, message, url: pageUrl });
  if (status >= 400) add(status >= 500 ? 'High' : 'Medium', 'http_status', 'Page returned HTTP ' + status + '.');
  if (!title) add('High', 'missing_title', 'Page is missing a title element.');
  else if (title.length < 20 || title.length > 65) add('Low', 'title_length', 'Title is ' + title.length + ' characters; review clarity and search-result fit.');
  if (!description) add('Medium', 'missing_meta_description', 'Page is missing a meta description.');
  else if (description.length < 70 || description.length > 170) add('Low', 'meta_description_length', 'Meta description is ' + description.length + ' characters; review its usefulness and snippet fit.');
  if (!h1.length) add('High', 'missing_h1', 'Page has no H1 heading.');
  if (h1.length > 1) add('Medium', 'multiple_h1', 'Page has ' + h1.length + ' H1 headings; review the primary page heading.');
  if (wordCount < 200) add('Low', 'thin_content', 'Page contains approximately ' + wordCount + ' visible words; review whether it sufficiently answers its intended search intent. This is a heuristic and may be appropriate for utility pages.');
  if (!canonicals.length) add('Medium', 'missing_canonical', 'Page has no declared canonical link.');
  if (canonicals.length > 1) add('High', 'multiple_canonicals', 'Page declares more than one canonical URL.');
  if (/\bnoindex\b/i.test(robots) || /noindex/i.test(headers['x-robots-tag'] || '')) add('High', 'noindex', 'A robots directive appears to prevent indexing.');
  if (missingAlt) add('Low', 'missing_image_alt', missingAlt + ' of ' + images.length + ' images have missing or empty alt attributes.');
  if (!/<meta\b[^>]*name\s*=\s*["']viewport["']/i.test(html)) add('Low', 'missing_viewport', 'Page is missing a viewport meta tag.');
  const structuredDataBlocks = (html.match(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi) || []);
  const structuredData = inspectJsonLd(structuredDataBlocks);
  if (structuredData.invalid) add('Medium', 'invalid_jsonld', structuredData.invalid + ' JSON-LD block(s) contain invalid JSON.');
  if (structuredData.reviews.length) {
    const examples = structuredData.reviews.slice(0, 3).map(item => item.type + ' missing ' + item.missing.join(', ')).join('; ');
    add('Low', 'structured_data_review', 'Structured data declares types with potentially important properties missing: ' + examples + '. Review against visible page content and current search-feature requirements; this is not a complete Schema.org validator.');
  }
  const resolvedLinks = [];
  for (const href of links) {
    try {
      const target = new URL(href, pageUrl);
      if (target.origin === new URL(pageUrl).origin && ['http:','https:'].includes(target.protocol)) { target.hash = ''; resolvedLinks.push(target.toString()); }
    } catch {}
  }
  return {
    url: pageUrl, status, title, titleLength: title.length, description, descriptionLength: description.length,
    wordCount, h1Count: h1.length, h1, canonical: canonicals[0] || '', robots: robots || headers['x-robots-tag'] || '',
    imageCount: images.length, missingAlt, internalLinks: [...new Set(resolvedLinks)],
    structuredDataBlocks: structuredDataBlocks.length, structuredDataTypes: structuredData.types, structuredDataItems: structuredData.items, issues: pageIssues,
    contentType: String(headers['content-type'] || '')
  };
}

function parseRobotsRules(robotsText, userAgent = 'AutoRevenueSEOAudit') {
  const groups = [];
  let current = { agents: [], rules: [] };
  let hasDirectives = false;
  const flush = () => {
    if (current.agents.length) groups.push(current);
    current = { agents: [], rules: [] };
    hasDirectives = false;
  };
  for (const rawLine of String(robotsText || '').split(/\r?\n/)) {
    const line = rawLine.split('#')[0].trim();
    if (!line) { if (hasDirectives) flush(); continue; }
    const match = line.match(/^(user-agent|allow|disallow)\s*:\s*(.*)$/i);
    if (!match) continue;
    const field = match[1].toLowerCase(), value = match[2].trim();
    if (field === 'user-agent') {
      if (hasDirectives) flush();
      current.agents.push(value.toLowerCase());
    } else if (current.agents.length) {
      hasDirectives = true;
      if (value) current.rules.push({ allow: field === 'allow', path: value });
    }
  }
  flush();
  const agent = String(userAgent).toLowerCase();
  const matching = groups.map(group => ({
    ...group,
    specificity: Math.max(...group.agents.map(token => token === '*' ? 0 : (agent.includes(token) ? token.length : -1)))
  })).filter(group => group.specificity >= 0);
  if (!matching.length) return [];
  const best = Math.max(...matching.map(group => group.specificity));
  return matching.filter(group => group.specificity === best).flatMap(group => group.rules);
}

function robotsAllows(pathname, rules) {
  let bestSpecificity = -1, bestAllow = true;
  for (const rule of rules || []) {
    if (!rule.path) continue;
    const anchored = rule.path.endsWith('$');
    const pattern = anchored ? rule.path.slice(0, -1) : rule.path;
    const escaped = pattern.replace(/[.+?^\${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
    const expression = new RegExp('^' + escaped + (anchored ? '$' : ''));
    if (!expression.test(pathname)) continue;
    const specificity = pattern.replace(/\*/g, '').length;
    if (specificity > bestSpecificity || (specificity === bestSpecificity && rule.allow)) {
      bestSpecificity = specificity;
      bestAllow = rule.allow;
    }
  }
  return bestAllow;
}

function isSitemapLocation(value, origin) {
  try {
    const url = safeTarget(value);
    if (url.origin !== origin) return false;
    return /(?:^|\/)xmlsitemap\.php$/i.test(url.pathname)
      || /(?:^|\/)sitemap(?:[-_][^/]*)?\.xml$/i.test(url.pathname)
      || /\.xml$/i.test(url.pathname);
  } catch { return false; }
}

async function discoverSitemapUrls(origin, robotsText) {
  const candidates = [];
  for (const line of String(robotsText || '').split(/\r?\n/)) {
    const match = line.match(/^\s*sitemap\s*:\s*(https?:\/\/\S+)/i);
    if (match) candidates.push(match[1].trim());
  }
  // BigCommerce Stencil uses /xmlsitemap.php; Catalyst and many other
  // storefronts use /sitemap.xml. Probe both without assuming either exists.
  candidates.push(new URL('/xmlsitemap.php', origin).toString());
  candidates.push(new URL('/sitemap.xml', origin).toString());
  candidates.push(new URL('/sitemap_index.xml', origin).toString());
  const urls = new Set();
  const visited = new Set();
  const queue = [...new Set(candidates)].slice(0, MAX_SITEMAP_FILES);
  while (queue.length && visited.size < MAX_SITEMAP_FILES && urls.size < MAX_SITEMAP_URLS) {
    const sitemapUrl = queue.shift();
    if (visited.has(sitemapUrl)) continue;
    visited.add(sitemapUrl);
    try {
      const target = safeTarget(sitemapUrl);
      if (target.origin !== origin) continue;
      const response = await requestText(target);
      if (response.status < 200 || response.status >= 300) continue;
      const locs = [...response.body.matchAll(/<loc\b[^>]*>([\s\S]*?)<\/loc>/gi)].map(match => decode(match[1].trim()));
      for (const loc of locs) {
        if (/^https?:\/\//i.test(loc)) {
          const url = safeTarget(loc);
          if (url.origin !== origin) continue;
          if (isSitemapLocation(url.toString(), origin)) {
            if (queue.length + visited.size < MAX_SITEMAP_FILES) queue.push(url.toString());
          } else if (['http:', 'https:'].includes(url.protocol)) { url.hash = ''; urls.add(url.toString()); }
        }
      }
    } catch {}
  }
  return [...urls];
}

function findDuplicateMetaDescriptions(pages) {
  const descriptions = new Map();
  for (const page of pages || []) {
    const description = String(page.description || '').trim().replace(/\s+/g, ' ').toLowerCase();
    if (!description) continue;
    descriptions.set(description, [...(descriptions.get(description) || []), page.url]);
  }
  return [...descriptions.entries()]
    .filter(([, urls]) => urls.length > 1)
    .map(([description, urls]) => ({
      severity: 'Medium',
      code: 'duplicate_meta_description',
      message: 'The same meta description appears on ' + urls.length + ' crawled pages: ' + description.slice(0, 100),
      url: urls[0],
      affectedUrls: urls
    }));
}

function findBrokenInternalLinks(pages) {
  const statusByUrl = new Map((pages || []).map(page => [page.url, Number(page.status) || 0]));
  const references = new Map();
  for (const page of pages || []) {
    for (const target of page.internalLinks || []) {
      if (!references.has(target)) references.set(target, new Set());
      references.get(target).add(page.url);
    }
  }
  const findings = [];
  for (const [target, sources] of references) {
    const status = statusByUrl.get(target);
    if (status && status >= 400) findings.push({
      severity: status >= 500 ? 'High' : 'Medium',
      code: 'broken_internal_link',
      message: 'An internal link points to a URL returning HTTP ' + status + '.',
      url: target, status, sourceUrls: [...sources]
    });
  }
  return findings;
}

async function crawlWebsite(inputUrl) {
  const pageLimit = configuredPageLimit();
  const crawlStartedAt = Date.now();
  const crawlDeadline = crawlStartedAt + MAX_CRAWL_DURATION_MS;
  const start = safeTarget(inputUrl);
  const origin = start.origin;
  await resolvePublic(start.hostname);
  const robotsUrl = new URL('/robots.txt', origin);
  let robotsText = '', robotsState = 'unknown';
  try {
    const robots = await requestText(robotsUrl);
    if (new URL(robots.finalUrl).origin === origin) {
      if (robots.status >= 200 && robots.status < 300 && !/text\/html/i.test(String(robots.headers['content-type'] || ''))) { robotsText = robots.body; robotsState = 'available'; }
      else if ([404,410].includes(robots.status)) robotsState = 'not_found';
    }
  } catch {}
  const rules = parseRobotsRules(robotsText);
  // Build bounded sitemap seeds and crawl-graph bookkeeping before starting the
  // homepage-first queue. These maps also let the report distinguish true
  // sitemap-only orphan URLs from pages linked elsewhere in the sampled crawl.
  const sitemapUrls = await discoverSitemapUrls(origin, robotsText);
  const sitemapSet = new Set(sitemapUrls.map(value => safeTarget(value).toString()));
  const crawlDiagnostics = { fetchAttempts: 0, nonHtmlResponses: 0, robotsBlocked: 0, duplicateQueueSkips: 0, internalLinksDiscovered: 0, sitemapUrlsDiscovered: sitemapSet.size };
  const crawlDepth = new Map([[start.toString(), 0]]);
  const inboundLinks = new Map();

  const queue = [start.toString()];
  const seen = new Set();
  const pages = [];
  const issues = [];
  const errors = [];
  while (queue.length && pages.length < pageLimit && Date.now() < crawlDeadline) {
    const nextUrl = queue.shift();
    if (seen.has(nextUrl)) { crawlDiagnostics.duplicateQueueSkips++; continue; }
    seen.add(nextUrl);
    const url = safeTarget(nextUrl);
    if (url.origin !== origin) continue;
    if (!robotsAllows(url.pathname, rules)) { crawlDiagnostics.robotsBlocked++; continue; }
    try {
      crawlDiagnostics.fetchAttempts++;
      const response = await requestText(url);
      const type = String(response.headers['content-type'] || '');
      if (!shouldAnalyzeResponse(response.status, type)) { crawlDiagnostics.nonHtmlResponses++; continue; }
      const page = analyzeHtml(response.body, response.finalUrl, response.status, response.headers);
      const ecommerceEvidence = evaluateProductPage(response.body, page);
      if (ecommerceEvidence) page.ecommerceAi = ecommerceEvidence;
      pages.push(page);
      issues.push(...page.issues);
      for (const link of page.internalLinks) {
        crawlDiagnostics.internalLinksDiscovered++;
        if (queue.length + pages.length >= pageLimit * 3) break;
        const normalized = safeTarget(link);
        if (normalized.origin === origin) {
          const targetUrl = normalized.toString();
          inboundLinks.set(targetUrl, (inboundLinks.get(targetUrl) || 0) + 1);
          if (!seen.has(targetUrl) && !queue.includes(targetUrl)) {
            if (!crawlDepth.has(targetUrl)) crawlDepth.set(targetUrl, (crawlDepth.get(response.finalUrl) ?? 0) + 1);
            queue.push(targetUrl);
          }
        }
      }
      // Prioritize links found on the homepage before adding sitemap-only URLs.
      if (pages.length === 1) {
        for (const sitemapUrl of sitemapUrls) {
          if (sitemapUrl !== start.toString() && !seen.has(sitemapUrl) && !queue.includes(sitemapUrl) && queue.length + pages.length < pageLimit * 3) queue.push(sitemapUrl);
        }
      }
    } catch (error) {
      errors.push({ url: nextUrl, message: String(error.message || 'Fetch failed').slice(0, 240) });
    }
  }
  issues.push(...findBrokenInternalLinks(pages));
  for (const page of pages) {
    page.crawlDepth = crawlDepth.get(page.url) ?? null;
    page.inboundInternalLinks = inboundLinks.get(page.url) || 0;
    if (sitemapSet.has(page.url) && page.url !== start.toString() && page.inboundInternalLinks === 0) {
      issues.push({ severity: 'Medium', code: 'orphan_page', message: 'This sitemap-listed page received no internal links from the crawled pages.', url: page.url });
    }
  }
  const titleMap = new Map(), canonicalMap = new Map();
  for (const page of pages) {
    if (page.title) titleMap.set(page.title, [...(titleMap.get(page.title) || []), page.url]);
    if (page.canonical) canonicalMap.set(page.canonical, [...(canonicalMap.get(page.canonical) || []), page.url]);
  }
  for (const [title, urls] of titleMap) if (urls.length > 1) issues.push({ severity: 'Medium', code: 'duplicate_title', message: 'The same title appears on ' + urls.length + ' crawled pages: ' + title.slice(0, 100), url: urls[0], affectedUrls: urls });
  issues.push(...findDuplicateMetaDescriptions(pages));
  for (const [canonical, urls] of canonicalMap) if (urls.length > 1) issues.push({ severity: 'Low', code: 'shared_canonical', message: 'Multiple crawled pages point to the same canonical URL.', url: canonical, affectedUrls: urls });
  const counts = { Critical: 0, High: 0, Medium: 0, Low: 0 };
  for (const issue of issues) counts[issue.severity] = (counts[issue.severity] || 0) + 1;
  const internalLinkTargets = new Set(pages.flatMap(page => page.internalLinks || []));
  const crawledPageUrls = new Set(pages.map(page => page.url));
  const linkGraph = {
    internalLinksDiscovered: pages.reduce((total, page) => total + (page.internalLinks || []).length, 0),
    uniqueInternalTargets: internalLinkTargets.size,
    pagesWithInboundLinks: pages.filter(page => (page.inboundInternalLinks || 0) > 0).length,
    sitemapUrlsDiscovered: sitemapSet.size,
    sitemapPagesCrawled: pages.filter(page => sitemapSet.has(page.url)).length,
    orphanPages: issues.filter(issue => issue.code === 'orphan_page').length,
    brokenInternalLinks: issues.filter(issue => issue.code === 'broken_internal_link').length,
    fetchErrors: errors.length,
    pageLimitReached: pages.length >= pageLimit,
    timeBudgetReached: Date.now() >= crawlDeadline,
    uncrawledInternalTargets: [...internalLinkTargets].filter(target => !crawledPageUrls.has(target)).length
  };
  return {
    id: require('node:crypto').randomUUID(), target: origin, startedAt: new Date().toISOString(),
    pagesCrawled: pages.length, pageLimit, robotsTxtFound: Boolean(robotsText), linkGraph,
    crawlDiagnostics: { ...crawlDiagnostics, queueRemaining: queue.length, termination: pages.length >= pageLimit ? 'page_limit_reached' : Date.now() >= crawlDeadline ? 'time_budget_reached' : queue.length ? 'queue_exhausted_after_skips_or_errors' : 'queue_exhausted' },
    pages, issues, errors, counts, score: scoreAudit(pages, issues, linkGraph),
    ecommerceAiReadiness: summarizeReadiness(pages, { origin, robotsState, robotsText, parseRobotsRules, robotsAllows }),
    coverageNote: 'Limited crawl of up to ' + pageLimit + ' same-host HTML pages, seeded from the homepage and discovered XML sitemaps. Sitemap discovery is bounded and does not guarantee complete coverage. ' + (pages.length === 0 ? 'No analyzable HTML pages were collected; inspect fetch errors, robots exclusions, and non-HTML responses before relying on findings. ' : pages.length === 1 ? 'Only one page was collected; this is not evidence that the site contains only one page. Check sitemap discovery, internal-link discovery, robots exclusions, fetch errors, and non-HTML responses. ' : '') + 'This is not a full-site crawl or a substitute for Google Search Console, field Core Web Vitals, or server-log analysis.'
  };
}

function scoreAudit(pages, issues, linkGraph = {}) {
  const pageCount = Math.max(1, Array.isArray(pages) ? pages.length : 0);
  const unique = new Map();
  for (const issue of Array.isArray(issues) ? issues : []) {
    const code = String(issue.code || 'unclassified');
    const url = String(issue.url || issue.affectedUrls?.[0] || 'sitewide');
    const key = code + '|' + url;
    if (!unique.has(key)) unique.set(key, issue);
  }
  const counts = { Critical: 0, High: 0, Medium: 0, Low: 0 };
  const categories = {};
  const weights = { Critical: 15, High: 9, Medium: 4, Low: 1 };
  let penalty = 0;
  for (const issue of unique.values()) {
    const severity = Object.prototype.hasOwnProperty.call(counts, issue.severity) ? issue.severity : 'Low';
    counts[severity]++;
    penalty += weights[severity] || 1;
    const code = String(issue.code || '').toLowerCase();
    const category = /broken_internal|orphan|internal_link/.test(code) ? 'Internal linking'
      : /title|description|h1|canonical|robots|noindex/.test(code) ? 'On-page & indexability'
      : /jsonld|structured/.test(code) ? 'Structured data'
      : /image|content|thin/.test(code) ? 'Content quality'
      : /http_status|fetch/.test(code) ? 'Availability' : 'Technical SEO';
    categories[category] = (categories[category] || 0) + 1;
  }
  const score = Math.max(0, Math.min(100, Math.round(100 - Math.min(85, penalty / pageCount * 3))));
  const assessed = Array.isArray(pages) ? pages.length : 0;
  const confidence = assessed >= 20 && Number(linkGraph.sitemapPagesCrawled || 0) >= 10 ? 'High'
    : assessed >= 5 ? 'Moderate' : 'Limited';
  const band = score >= 90 ? 'Strong' : score >= 75 ? 'Good' : score >= 55 ? 'Needs improvement' : 'Priority attention';
  return {
    value: score, band, confidence, pagesAssessed: assessed, uniqueFindings: unique.size,
    severity: counts, categories,
    methodology: 'Directional technical-health heuristic based on unique findings per crawled page. It is not a Google ranking score or a traffic forecast.',
    coverageWarning: assessed === 1 ? 'Only one page was assessed. Treat this score as a limited sample, not a sitewide result.'
      : linkGraph.pageLimitReached ? 'The crawl reached its configured page limit; additional pages may remain unassessed.'
      : 'The score reflects the pages successfully assessed in this crawl.'
  };
}

async function validatePublicTarget(input) { const url = safeTarget(input); await resolvePublic(url.hostname); return url.toString(); }

module.exports = { crawlWebsite, analyzeHtml, isPublicAddress, validatePublicTarget, shouldAnalyzeResponse, findBrokenInternalLinks, findDuplicateMetaDescriptions, parseRobotsRules, robotsAllows, scoreAudit, isSitemapLocation };
