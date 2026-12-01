'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { patchSeoMetadata, validateExecutionConfig, validateTargetPath } = require('../lib/seo-repo-executor');

const html = '<!doctype html><html><head><title>Old title</title><meta name="description" content="Old description"><link rel="canonical" href="https://autorevenueai.com/"><script src="/app.js"></script></head><body><h1>Keep this</h1></body></html>';

test('updates only approved metadata and preserves canonical, scripts, and body', () => {
  const out = patchSeoMetadata(html, { title: 'New title', metaDescription: 'A useful description.' });
  assert.match(out, /<title>New title<\/title>/);
  assert.match(out, /content="A useful description\."/);
  assert.match(out, /rel="canonical"/);
  assert.match(out, /<script src="\/app.js"><\/script>/);
  assert.match(out, /<h1>Keep this<\/h1>/);
});

test('escapes text and rejects markup injection', () => {
  const out = patchSeoMetadata(html, { title: 'A & B' });
  assert.match(out, /A &amp; B/);
  assert.throws(() => patchSeoMetadata(html, { title: '<script>alert(1)</script>' }), /plain text/);
});

test('rejects unknown fields and ambiguous or missing metadata elements', () => {
  assert.throws(() => patchSeoMetadata(html, { canonical: 'https://evil.example' }), /Only title/);
  assert.throws(() => patchSeoMetadata(html.replace('</title>', '</title><title>Second</title>'), { title: 'New' }), /exactly one/);
  assert.throws(() => patchSeoMetadata('<html><head></head></html>', { title: 'New' }), /exactly one/);
});

test('restricts writes to the two approved public HTML files', () => {
  assert.equal(validateTargetPath('public/index.html'), 'public/index.html');
  assert.equal(validateTargetPath('public/seo-services.html'), 'public/seo-services.html');
  assert.throws(() => validateTargetPath('server.js'), /allowlist/);
  assert.throws(() => validateTargetPath('public/customer-portal.js'), /allowlist/);
});

test('requires the exact test repo, deployed branch, test service, and token', () => {
  const valid = { SEO_GITHUB_REPOSITORY: 'rodneyb1986-rgb/autorevenue-ai', SEO_GITHUB_BRANCH: 'autorevenue-ai-2.0-test', RENDER_GIT_BRANCH: 'autorevenue-ai-2.0-test', RENDER_SERVICE_NAME: 'autorevenue-ai-2-0-test', SEO_GITHUB_TOKEN: 'test-token' };
  assert.equal(validateExecutionConfig(valid).branch, 'autorevenue-ai-2.0-test');
  assert.throws(() => validateExecutionConfig({ ...valid, SEO_GITHUB_BRANCH: 'main' }), /only when/);
  assert.throws(() => validateExecutionConfig({ ...valid, RENDER_GIT_BRANCH: 'main' }), /only when/);
  assert.throws(() => validateExecutionConfig({ ...valid, RENDER_SERVICE_NAME: 'autorevenue-ai' }), /test Render service/);
  assert.throws(() => validateExecutionConfig({ ...valid, SEO_GITHUB_TOKEN: '' }), /not configured/);
});
