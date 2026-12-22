'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeInvisiblePath } = require('../lib/seo-url-normalization');

test('redirects encoded word-joiner variants to the clean path', () => {
  assert.equal(normalizeInvisiblePath('/monthly-seo-management.html%E2%81%A0'), '/monthly-seo-management.html');
});

test('redirects literal word-joiner variants to the clean path', () => {
  assert.equal(normalizeInvisiblePath('/monthly-seo-management.html' + String.fromCharCode(0x2060)), '/monthly-seo-management.html');
});

test('preserves query parameters while normalizing the path', () => {
  assert.equal(normalizeInvisiblePath('/page.html%E2%81%A0?source=search'), '/page.html?source=search');
});

test('leaves normal URLs unchanged', () => {
  assert.equal(normalizeInvisiblePath('/monthly-seo-management.html?source=search'), null);
});
