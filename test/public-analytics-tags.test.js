'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const pages = [
  'marketing.html',
  'seo-services.html',
  'keyword-research-services.html',
  'monthly-seo-management.html',
  'ecommerce-seo-services.html',
  'how-much-does-seo-cost-small-business.html',
  'what-is-keyword-research-business-guide.html'
];

for (const page of pages) {
  test('public page has one Google Tag Manager install: ' + page, () => {
    const html = fs.readFileSync(path.join(__dirname, '..', 'public', page), 'utf8');
    assert.equal((html.match(/GTM-KBG3WZ8N/g) || []).length, 2);
    assert.match(html, /googletagmanager\\.com\\/gtm\\.js\\?id=GTM-KBG3WZ8N/);
    assert.match(html, /googletagmanager\\.com\\/ns\\.html\\?id=GTM-KBG3WZ8N/);
  });
}

test('customer portal remains outside marketing analytics to avoid collecting sign-in URLs', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'customer-portal.html'), 'utf8');
  assert.doesNotMatch(html, /GTM-KBG3WZ8N/);
});
