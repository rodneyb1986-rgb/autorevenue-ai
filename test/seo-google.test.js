'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { decodeServiceAccount, pageSpeedReport } = require('../lib/seo-google');

test('Search Console configuration rejects missing or malformed service-account JSON', () => {
  assert.throws(() => decodeServiceAccount(''), /GOOGLE_SERVICE_ACCOUNT_JSON/);
  assert.throws(() => decodeServiceAccount('{bad'), /valid service-account JSON/);
  assert.throws(() => decodeServiceAccount('{"client_email":"x@example.com"}'), /private_key/);
});

test('PageSpeed integration rejects private and loopback targets before requesting Google', async () => {
  await assert.rejects(() => pageSpeedReport({ url: 'http://127.0.0.1/' }), /non-public address/);
  await assert.rejects(() => pageSpeedReport({ url: 'http://10.0.0.1/' }), /non-public address/);
  await assert.rejects(() => pageSpeedReport({ url: 'file:///etc/passwd' }), /Only public HTTP or HTTPS/);
});
