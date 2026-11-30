'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeHtml, isPublicAddress, shouldAnalyzeResponse } = require('../lib/seo-crawler');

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

test('robots.txt parser selects the most specific matching user-agent groups', () => {
  const { parseRobotsRules } = require('../lib/seo-crawler');
  const rules = parseRobotsRules('User-agent: *\\nDisallow: /private\\n\\nUser-agent: AutoRevenueSEOAudit\\nAllow: /private/public\\nDisallow: /secret');
  assert.deepEqual(rules, [{ allow: true, path: '/private/public' }, { allow: false, path: '/secret' }]);
});

test('robots path matching supports wildcards, end anchors, and allow tie-breaks', () => {
  const { robotsAllows } = require('../lib/seo-crawler');
  const rules = [{ allow: false, path: '/private*' }, { allow: true, path: '/private/public
  assert.equal(isPublicAddress('127.0.0.1'), false);
  assert.equal(isPublicAddress('10.0.0.4'), false);
  assert.equal(isPublicAddress('192.168.1.1'), false);
  assert.equal(isPublicAddress('8.8.8.8'), true);
});

test('technical SEO parser estimates visible word count and flags thin content as a review heuristic', () => {
  const shortText = Array.from({ length: 144 }, (_, i) => 'word' + i).join(' ');
  const html = '<html><head><title>Short page</title></head><body><h1>Short page</h1><p>' + shortText + '</p><script>const hidden = "not counted";</script><style>.hidden{display:none}</style></body></html>';
  const page = analyzeHtml(html, 'https://example.com/short', 200, { 'content-type': 'text/html' });
  assert.equal(page.wordCount, 146);
  assert.ok(page.issues.some(issue => issue.code === 'thin_content'));
  assert.match(page.issues.find(issue => issue.code === 'thin_content').message, /heuristic/);
});

test('technical SEO parser does not flag pages at or above the visible word-count threshold', () => {
  const text = Array.from({ length: 200 }, (_, i) => 'content' + i).join(' ');
  const page = analyzeHtml('<html><body><h1>Page</h1><p>' + text + '</p></body></html>', 'https://example.com/full', 200, {});
  assert.equal(page.wordCount, 201);
  assert.equal(page.issues.some(issue => issue.code === 'thin_content'), false);
});

test('crawler retains non-HTML error responses so broken URLs are reported', () => {
  assert.equal(shouldAnalyzeResponse(404, 'text/plain'), true);
  assert.equal(shouldAnalyzeResponse(503, 'application/json'), true);
  assert.equal(shouldAnalyzeResponse(200, 'text/plain'), false);
  assert.equal(shouldAnalyzeResponse(200, 'text/html; charset=utf-8'), true);
});

test('technical SEO parser inventories JSON-LD types and flags incomplete known entities', () => {
  const html = '<html><head><script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization","name":"Example"},{"@type":"Product"},{"@type":"BreadcrumbList","itemListElement":[]}]}</script></head><body><h1>Example</h1></body></html>';
  const page = analyzeHtml(html, 'https://example.com/product', 200, { 'content-type': 'text/html' });
  assert.deepEqual(page.structuredDataTypes, ['BreadcrumbList', 'Organization', 'Product']);
  assert.equal(page.structuredDataItems, 3);
  const review = page.issues.find(issue => issue.code === 'structured_data_review');
  assert.ok(review);
  assert.match(review.message, /Organization missing url/);
  assert.match(review.message, /Product missing name/);
});

test('technical SEO parser reads nested JSON-LD graph entities without false errors', () => {
  const html = '<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization","name":"Example","url":"https://example.com"},{"@type":"Product","name":"Widget"}]}</script>';
  const page = analyzeHtml(html, 'https://example.com/', 200, { 'content-type': 'text/html' });
  assert.deepEqual(page.structuredDataTypes, ['Organization', 'Product']);
  assert.equal(page.issues.some(issue => issue.code === 'structured_data_review'), false);
});

test('crawler reports duplicate meta descriptions with every affected page', () => {
  const { findDuplicateMetaDescriptions } = require('../lib/seo-crawler');
  const findings = findDuplicateMetaDescriptions([
    { url: 'https://example.com/', description: 'A shared description for this website.' },
    { url: 'https://example.com/about', description: '  A SHARED description for this website.  ' },
    { url: 'https://example.com/contact', description: 'A distinct description for this page.' },
    { url: 'https://example.com/empty', description: '' }
  ]);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].code, 'duplicate_meta_description');
  assert.deepEqual(findings[0].affectedUrls, ['https://example.com/', 'https://example.com/about']);
});

test('broken internal link diagnostics identify HTTP errors and the linking pages', () => {
  const { findBrokenInternalLinks } = require('../lib/seo-crawler');
  const findings = findBrokenInternalLinks([
    { url: 'https://example.com/', status: 200, internalLinks: ['https://example.com/missing', 'https://example.com/server-error'] },
    { url: 'https://example.com/about', status: 200, internalLinks: ['https://example.com/missing'] },
    { url: 'https://example.com/missing', status: 404, internalLinks: [] },
    { url: 'https://example.com/server-error', status: 503, internalLinks: [] }
  ]);
  assert.equal(findings.length, 2);
  const missing = findings.find(item => item.url.endsWith('/missing'));
  assert.equal(missing.code, 'broken_internal_link');
  assert.equal(missing.status, 404);
  assert.deepEqual(missing.sourceUrls.sort(), ['https://example.com/', 'https://example.com/about']);
  const serverError = findings.find(item => item.url.endsWith('/server-error'));
  assert.equal(serverError.severity, 'High');
});

test('broken internal link diagnostics do not flag successful or uncrawled targets', () => {
  const { findBrokenInternalLinks } = require('../lib/seo-crawler');
  const findings = findBrokenInternalLinks([
    { url: 'https://example.com/', status: 200, internalLinks: ['https://example.com/ok', 'https://example.com/not-crawled'] },
    { url: 'https://example.com/ok', status: 200, internalLinks: [] }
  ]);
  assert.deepEqual(findings, []);
});
 }];
  assert.equal(robotsAllows('/private/account', rules), false);
  assert.equal(robotsAllows('/private/public', rules), true);
  assert.equal(robotsAllows('/private/public/extra', rules), false);
  assert.equal(robotsAllows('/public', rules), true);
});

test('crawler rejects private and reserved IP ranges', () => {
  assert.equal(isPublicAddress('127.0.0.1'), false);
  assert.equal(isPublicAddress('10.0.0.4'), false);
  assert.equal(isPublicAddress('192.168.1.1'), false);
  assert.equal(isPublicAddress('8.8.8.8'), true);
});

test('technical SEO parser estimates visible word count and flags thin content as a review heuristic', () => {
  const shortText = Array.from({ length: 144 }, (_, i) => 'word' + i).join(' ');
  const html = '<html><head><title>Short page</title></head><body><h1>Short page</h1><p>' + shortText + '</p><script>const hidden = "not counted";</script><style>.hidden{display:none}</style></body></html>';
  const page = analyzeHtml(html, 'https://example.com/short', 200, { 'content-type': 'text/html' });
  assert.equal(page.wordCount, 146);
  assert.ok(page.issues.some(issue => issue.code === 'thin_content'));
  assert.match(page.issues.find(issue => issue.code === 'thin_content').message, /heuristic/);
});

test('technical SEO parser does not flag pages at or above the visible word-count threshold', () => {
  const text = Array.from({ length: 200 }, (_, i) => 'content' + i).join(' ');
  const page = analyzeHtml('<html><body><h1>Page</h1><p>' + text + '</p></body></html>', 'https://example.com/full', 200, {});
  assert.equal(page.wordCount, 201);
  assert.equal(page.issues.some(issue => issue.code === 'thin_content'), false);
});

test('crawler retains non-HTML error responses so broken URLs are reported', () => {
  assert.equal(shouldAnalyzeResponse(404, 'text/plain'), true);
  assert.equal(shouldAnalyzeResponse(503, 'application/json'), true);
  assert.equal(shouldAnalyzeResponse(200, 'text/plain'), false);
  assert.equal(shouldAnalyzeResponse(200, 'text/html; charset=utf-8'), true);
});

test('technical SEO parser inventories JSON-LD types and flags incomplete known entities', () => {
  const html = '<html><head><script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization","name":"Example"},{"@type":"Product"},{"@type":"BreadcrumbList","itemListElement":[]}]}</script></head><body><h1>Example</h1></body></html>';
  const page = analyzeHtml(html, 'https://example.com/product', 200, { 'content-type': 'text/html' });
  assert.deepEqual(page.structuredDataTypes, ['BreadcrumbList', 'Organization', 'Product']);
  assert.equal(page.structuredDataItems, 3);
  const review = page.issues.find(issue => issue.code === 'structured_data_review');
  assert.ok(review);
  assert.match(review.message, /Organization missing url/);
  assert.match(review.message, /Product missing name/);
});

test('technical SEO parser reads nested JSON-LD graph entities without false errors', () => {
  const html = '<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization","name":"Example","url":"https://example.com"},{"@type":"Product","name":"Widget"}]}</script>';
  const page = analyzeHtml(html, 'https://example.com/', 200, { 'content-type': 'text/html' });
  assert.deepEqual(page.structuredDataTypes, ['Organization', 'Product']);
  assert.equal(page.issues.some(issue => issue.code === 'structured_data_review'), false);
});

test('crawler reports duplicate meta descriptions with every affected page', () => {
  const { findDuplicateMetaDescriptions } = require('../lib/seo-crawler');
  const findings = findDuplicateMetaDescriptions([
    { url: 'https://example.com/', description: 'A shared description for this website.' },
    { url: 'https://example.com/about', description: '  A SHARED description for this website.  ' },
    { url: 'https://example.com/contact', description: 'A distinct description for this page.' },
    { url: 'https://example.com/empty', description: '' }
  ]);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].code, 'duplicate_meta_description');
  assert.deepEqual(findings[0].affectedUrls, ['https://example.com/', 'https://example.com/about']);
});

test('broken internal link diagnostics identify HTTP errors and the linking pages', () => {
  const { findBrokenInternalLinks } = require('../lib/seo-crawler');
  const findings = findBrokenInternalLinks([
    { url: 'https://example.com/', status: 200, internalLinks: ['https://example.com/missing', 'https://example.com/server-error'] },
    { url: 'https://example.com/about', status: 200, internalLinks: ['https://example.com/missing'] },
    { url: 'https://example.com/missing', status: 404, internalLinks: [] },
    { url: 'https://example.com/server-error', status: 503, internalLinks: [] }
  ]);
  assert.equal(findings.length, 2);
  const missing = findings.find(item => item.url.endsWith('/missing'));
  assert.equal(missing.code, 'broken_internal_link');
  assert.equal(missing.status, 404);
  assert.deepEqual(missing.sourceUrls.sort(), ['https://example.com/', 'https://example.com/about']);
  const serverError = findings.find(item => item.url.endsWith('/server-error'));
  assert.equal(serverError.severity, 'High');
});

test('broken internal link diagnostics do not flag successful or uncrawled targets', () => {
  const { findBrokenInternalLinks } = require('../lib/seo-crawler');
  const findings = findBrokenInternalLinks([
    { url: 'https://example.com/', status: 200, internalLinks: ['https://example.com/ok', 'https://example.com/not-crawled'] },
    { url: 'https://example.com/ok', status: 200, internalLinks: [] }
  ]);
  assert.deepEqual(findings, []);
});
