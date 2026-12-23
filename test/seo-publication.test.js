'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const PUBLIC = path.join(__dirname, '..', 'public');
const SITE_ORIGIN = 'https://autorevenueai.com';

function readPublic(file) {
  return fs.readFileSync(path.join(PUBLIC, file), 'utf8');
}

function sitemapUrls() {
  const xml = readPublic('sitemap.xml');
  return [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)].map(match => match[1]);
}

test('sitemap contains each approved, indexable public landing page with its canonical URL', () => {
  const urls = sitemapUrls();
  assert.ok(urls.length > 0, 'sitemap must not be empty');
  assert.equal(new Set(urls).size, urls.length, 'sitemap URLs must be unique');

  for (const url of urls) {
    const parsed = new URL(url);
    assert.equal(parsed.origin, SITE_ORIGIN, 'sitemap must use the preferred HTTPS host');
    const relative = parsed.pathname === '/' ? 'index.html' : parsed.pathname.slice(1);
    const html = readPublic(relative);
    const canonical = html.match(/<link\s+rel=["']canonical["']\s+href=["']([^"']+)["']/i)?.[1];
    assert.equal(canonical, url, relative + ' must have a matching self-referencing canonical');
    assert.doesNotMatch(html, /<meta\s+name=["']robots["']\s+content=["'][^"']*noindex/i, relative + ' must be indexable');
  }
});

test('approved indexable SEO service pages are discoverable in the sitemap', () => {
  const urls = sitemapUrls();
  for (const file of ['index.html', 'seo-services.html', 'keyword-research-services.html', 'monthly-seo-management.html', 'how-much-does-seo-cost-small-business.html', 'what-is-keyword-research-business-guide.html', 'ecommerce-seo-services.html']) {
    const canonical = readPublic(file).match(/<link\s+rel=["']canonical["']\s+href=["']([^"']+)["']/i)?.[1];
    assert.ok(canonical, file + ' must declare a canonical');
    assert.ok(urls.includes(canonical), file + ' must be included in sitemap.xml');
  }
});

test('four SEO resource pages are indexable and included in the sitemap', () => {
  const urls = sitemapUrls();
  for (const file of [
    'keyword-research-services.html',
    'monthly-seo-management.html',
    'how-much-does-seo-cost-small-business.html',
    'what-is-keyword-research-business-guide.html'
  ]) {
    const html = readPublic(file);
    assert.doesNotMatch(html, /<meta\s+name=["']robots["']\s+content=["'][^"']*noindex/i, file + ' must be indexable');
    const canonical = html.match(/<link\s+rel=["']canonical["']\s+href=["']([^"']+)["']/i)?.[1];
    assert.ok(canonical, file + ' must declare a self-referencing canonical');
    assert.ok(urls.includes(canonical), file + ' must appear in sitemap.xml');
  }
});

test('homepage and SEO services page link to the published SEO resource pages', () => {
  for (const file of ['index.html', 'seo-services.html']) {
    const html = readPublic(file);
    for (const resource of ['keyword-research-services.html','monthly-seo-management.html','how-much-does-seo-cost-small-business.html','what-is-keyword-research-business-guide.html']) {
      assert.ok(html.includes('/' + resource), file + ' must link to ' + resource);
    }
  }
});

test('private customer portal remains noindex and excluded from sitemap', () => {
  const html = readPublic('customer-portal.html');
  assert.match(html, /<meta\s+name=["']robots["']\s+content=["'][^"']*noindex/i);
  const canonical = html.match(/<link\s+rel=["']canonical["']\s+href=["']([^"']+)["']/i)?.[1];
  if (canonical) assert.ok(!sitemapUrls().includes(canonical));
});

test('robots.txt advertises the preferred sitemap and does not block public SEO pages', () => {
  const robots = readPublic('robots.txt');
  assert.match(robots, /Sitemap:\s*https:\/\/autorevenueai\.com\/sitemap\.xml/i);
  assert.match(robots, /Disallow:\s*\/api\//i);
  assert.match(robots, /Allow:\s*\//i);
});

test('public SEO pages and checkout configuration contain no legacy RankPilot branding', () => {
  const publicFiles = [
    'index.html',
    'app.js',
    'style.css',
    'marketing.html',
    'seo-services.html',
    'ecommerce-seo-services.html',
    'keyword-research-services.html',
    'monthly-seo-management.html',
    'how-much-does-seo-cost-small-business.html',
    'what-is-keyword-research-business-guide.html'
  ];
  for (const file of publicFiles) {
    assert.doesNotMatch(readPublic(file), /rankpilot/i, file + ' must not contain legacy branding');
  }
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.doesNotMatch(server, /rankpilot/i, 'server must not contain legacy branding');
});

test('SEO service page offer keys match the server checkout allowlist', () => {
  const page = readPublic('seo-services.html');
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const offers = [...page.matchAll(/data-offer=["']([^"']+)["']/g)].map(match => match[1]);
  const uniqueOffers = [...new Set(offers)];
  const allowed = server.split("app.post('/api/public/seo-checkout'")[1].split('if (!allowed.has')[0];
  const keys = [...allowed.matchAll(/'(autorevenue-seo-[^']+)'/g)].map(m=>m[1]);
  assert.deepEqual(uniqueOffers.sort(), [
    'autorevenue-seo-growth-strategy-399','autorevenue-seo-keyword-research-149','autorevenue-seo-professional-strategy-799'
  ]);
  assert.deepEqual(keys.sort(),uniqueOffers);
  for(const file of ['seo-services.html','marketing.html','customer-portal.html','monthly-seo-management.html','how-much-does-seo-cost-small-business.html']){
    const html=readPublic(file);
    assert.match(html,/SEO Super Agent/);
    assert.match(html,/\$456/);
    assert.doesNotMatch(html,/\$(499|999)\b/);
  }
  assert.match(page,/href="\/customer-portal.html">Start a 14-day free trial/);
  assert.match(server,/app.post\('\/api\/customer\/upgrade', customerSession/);
});
