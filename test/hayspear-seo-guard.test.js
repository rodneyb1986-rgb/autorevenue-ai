'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { validateHayspearManagerUrl, hayspearSandboxPublishGate, TEST_MANAGER_HOST } = require('../lib/hayspear-seo-guard');

test('accepts only the dedicated HTTPS Hayspear test manager', () => {
  assert.equal(validateHayspearManagerUrl('https://' + TEST_MANAGER_HOST), 'https://' + TEST_MANAGER_HOST);
  assert.throws(() => validateHayspearManagerUrl('https://hayspear-seo-manager.onrender.com'), /dedicated test manager/);
  assert.throws(() => validateHayspearManagerUrl('http://' + TEST_MANAGER_HOST), /dedicated test manager/);
  assert.throws(() => validateHayspearManagerUrl('https://user:pass@' + TEST_MANAGER_HOST), /dedicated test manager/);
  assert.throws(() => validateHayspearManagerUrl(''), /not configured/);
});

test('keeps product publishing disabled unless both explicit sandbox gates are set', () => {
  assert.equal(hayspearSandboxPublishGate({}), false);
  assert.equal(hayspearSandboxPublishGate({ HAYSPEAR_SEO_PUBLISH_ENABLED: 'true' }), false);
  assert.equal(hayspearSandboxPublishGate({ HAYSPEAR_SEO_STORE_ENVIRONMENT: 'sandbox' }), false);
  assert.equal(hayspearSandboxPublishGate({ HAYSPEAR_SEO_PUBLISH_ENABLED: 'true', HAYSPEAR_SEO_STORE_ENVIRONMENT: 'production' }), false);
  assert.equal(hayspearSandboxPublishGate({ HAYSPEAR_SEO_PUBLISH_ENABLED: 'true', HAYSPEAR_SEO_STORE_ENVIRONMENT: 'sandbox' }), true);
});
