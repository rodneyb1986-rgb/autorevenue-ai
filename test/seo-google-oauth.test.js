'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { encryptRefreshToken, decryptRefreshToken, authorizationUrl } = require('../lib/seo-google-oauth');

test('Google OAuth refresh tokens are encrypted and decrypt only with the same secret', () => {
  const secret = 'a-test-session-secret-that-is-long-enough-123456';
  const encrypted = encryptRefreshToken('refresh-token-value', secret);
  assert.notEqual(encrypted.data, Buffer.from('refresh-token-value').toString('base64'));
  assert.equal(decryptRefreshToken(encrypted, secret), 'refresh-token-value');
  assert.throws(() => decryptRefreshToken(encrypted, 'a-different-session-secret-long-enough-123'), /Unsupported state|unable to authenticate|authenticate/i);
});

test('Google OAuth authorization requests only read-only Search Console access', () => {
  const url = new URL(authorizationUrl({ clientId: 'client-id', redirectUri: 'https://example.com/callback', state: 'random-state' }));
  assert.equal(url.origin + url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(url.searchParams.get('scope'), 'https://www.googleapis.com/auth/webmasters.readonly');
  assert.equal(url.searchParams.get('access_type'), 'offline');
  assert.equal(url.searchParams.get('state'), 'random-state');
});
