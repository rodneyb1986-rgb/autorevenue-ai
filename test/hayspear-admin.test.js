'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  MANAGER_HOST,
  managerConfig,
  cleanSeoText,
  normalizedUrl,
  matchingSearchConsoleReport
} = require('../lib/hayspear-admin');

test('production manager configuration accepts only the fixed HTTPS endpoint', () => {
  const config = managerConfig({
    HAYSPEAR_SEO_MANAGER_URL: 'https://' + MANAGER_HOST,
    HAYSPEAR_SEO_MANAGER_ADMIN_KEY: 'a'.repeat(40)
  });
  assert.equal(config.baseUrl, 'https://' + MANAGER_HOST);
  assert.equal(config.adminKey.length, 40);
});

test('manager configuration rejects unapproved hosts and insecure URLs', () => {
  const key = 'a'.repeat(40);
  assert.throws(() => managerConfig({ HAYSPEAR_SEO_MANAGER_URL: 'https://attacker.example', HAYSPEAR_SEO_MANAGER_ADMIN_KEY: key }));
  assert.throws(() => managerConfig({ HAYSPEAR_SEO_MANAGER_URL: 'http://' + MANAGER_HOST, HAYSPEAR_SEO_MANAGER_ADMIN_KEY: key }));
  assert.throws(() => managerConfig({ HAYSPEAR_SEO_MANAGER_URL: 'https://' + MANAGER_HOST, HAYSPEAR_SEO_MANAGER_ADMIN_KEY: 'short' }));
});

test('SEO metadata is trimmed, bounded plain text', () => {
  assert.equal(cleanSeoText('  Skid Steer Adapter  ', 'Page title', 255), 'Skid Steer Adapter');
  assert.throws(() => cleanSeoText('<script>alert(1)</script>', 'Page title', 255));
  assert.throws(() => cleanSeoText('x'.repeat(256), 'Page title', 255));
});

test('meta descriptions are limited to 160 characters', () => {
  assert.equal(cleanSeoText('x'.repeat(160), 'Meta description', 160).length, 160);
  assert.throws(() => cleanSeoText('x'.repeat(161), 'Meta description', 160));
});

test('product URLs are normalized only on the canonical Hayspear host', () => {
  assert.equal(normalizedUrl('/product/example/'), 'https://hayspear.com/product/example');
  assert.equal(normalizedUrl('https://attacker.example/product'), null);
});

test('Search Console report matching requires the exact Hayspear property', () => {
  assert.equal(matchingSearchConsoleReport({ seoSearchConsoleReports: [{ siteUrl: 'https://not-hayspear.com' }] }), null);
  assert.equal(matchingSearchConsoleReport({ seoSearchConsoleReports: [{ siteUrl: 'sc-domain:hayspear.com' }] }).siteUrl, 'sc-domain:hayspear.com');
});
