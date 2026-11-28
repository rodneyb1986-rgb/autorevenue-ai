'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeHtml, isPublicAddress } = require('../lib/seo-crawler');

test('technical SEO parser identifies missing metadata and semantic issues', () => {
  const html = '<html><head><title>Example Site</title><meta name="description" content="A useful description for a website audit that is long enough to pass."><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="canonical" href="https://example.com/"></head><body><h1>Welcome</h1><img src="/hero.webp"><a href="/about">About</a></body></html>';
  const page = analyzeHtml(html, 'https://example.com/', 200, { 'content-type': 'text/html' });
  assert.equal(page.title, 'Example Site');
  assert.equal(page.description.startsWith('A useful description'), true);
  assert.equal(page.h1Count, 1);
  assert.equal(page.missingAlt, 1);
  assert.equal(page.internalLinks[0], 'https://example.com/about');
  assert.equal(page.issues.some(issue => issue.code === 'missing_image_alt'), true);
  assert.equal(page.issues.some(issue => issue.code === 'missing_title'), false);
  assert.equal(page.issues.some(issue => issue.code === 'missing_canonical'), false);
});

test('technical SEO parser flags noindex, missing H1, and invalid JSON-LD', () => {
  const html = '<html><head><meta name="robots" content="noindex"><script type="application/ld+json">{bad json}</script></head><body><p>Content</p></body></html>';
  const page = analyzeHtml(html, 'https://example.com/private', 200, { 'content-type': 'text/html' });
  const codes = page.issues.map(issue => issue.code);
  assert.ok(codes.includes('noindex'));
  assert.ok(codes.includes('missing_h1'));
  assert.ok(codes.includes('invalid_jsonld'));
});

test('crawler rejects private and reserved IP ranges', () => {
  assert.equal(isPublicAddress('127.0.0.1'), false);
  assert.equal(isPublicAddress('10.0.0.4'), false);
  assert.equal(isPublicAddress('192.168.1.1'), false);
  assert.equal(isPublicAddress('8.8.8.8'), true);
});
