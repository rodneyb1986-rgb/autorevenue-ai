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
  for (const file of ['index.html', 'seo-services.html', 'ecommerce-seo-services.html']) {
    const canonical = readPublic(file).match(/<link\s+rel=["']canonical["']\s+href=["']([^"']+)["']/i)?.[1];
    assert.ok(canonical, file + ' must declare a canonical');
    assert.ok(urls.includes(canonical), file + ' must be included in sitemap.xml');
  }
});

test('draft SEO pages marked noindex remain excluded from the sitemap', () => {
  const urls = sitemapUrls();
  for (const file of [
    'keyword-research-services.html',
    'monthly-seo-management.html',
    'how-much-does-seo-cost-small-business.html',
    'what-is-keyword-research-business-guide.html'
  ]) {
    const html = readPublic(file);
    assert.match(html, /<meta\s+name=["']robots["']\s+content=["'][^"']*noindex/i, file + ' must retain its draft noindex directive');
    const canonical = html.match(/<link\s+rel=["']canonical["']\s+href=["']([^"']+)["']/i)?.[1];
    if (canonical) assert.ok(!urls.includes(canonical), file + ' must not appear in sitemap while noindex');
  }
});

test('robots.txt advertises the preferred sitemap and does not block public SEO pages', () => {
  const robots = readPublic('robots.txt');
  assert.match(robots, /Sitemap:\s*https:\/\/autorevenueai\.com\/sitemap\.xml/i);
  assert.match(robots, /Disallow:\s*\/api\//i);
  assert.match(robots, /Allow:\s*\//i);
});
