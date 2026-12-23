'use strict';
const crypto = require('node:crypto');

function encryptRefreshToken(token, secret) {
  if (!secret || secret.length < 32) throw new Error('APP_SESSION_SECRET must be configured before storing Google OAuth credentials.');
  const key = crypto.createHash('sha256').update(secret).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return { iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: ciphertext.toString('base64') };
}
function decryptRefreshToken(payload, secret) {
  if (!secret || secret.length < 32 || !payload?.iv || !payload?.tag || !payload?.data) throw new Error('Saved Google OAuth credentials are unavailable. Reconnect Google Search Console.');
  const key = crypto.createHash('sha256').update(secret).digest();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(payload.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(payload.tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(payload.data, 'base64')), decipher.final()]).toString('utf8');
}
function authorizationUrl({ clientId, redirectUri, state }) {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: clientId, redirect_uri: redirectUri, response_type: 'code',
    scope: 'https://www.googleapis.com/auth/webmasters.readonly',
    access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state
  }).toString();
  return url.toString();
}
async function exchangeCode({ code, clientId, clientSecret, redirectUri }) {
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code' }),
    signal: AbortSignal.timeout(15000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.refresh_token) throw new Error(data.error_description || data.error || 'Google did not return a refresh token. Reconnect and approve offline access.');
  return data;
}
async function refreshAccessToken({ refreshToken, clientId, clientSecret }) {
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ refresh_token: refreshToken, client_id: clientId, client_secret: clientSecret, grant_type: 'refresh_token' }),
    signal: AbortSignal.timeout(15000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) {
    const code = String(data.error || 'unknown_error').slice(0, 100);
    const description = String(data.error_description || 'Google did not provide an error description.').slice(0, 240);
    const hint = code === 'invalid_grant'
      ? ' The saved refresh token may be expired or revoked; reconnect Google Search Console.'
      : code === 'invalid_client'
        ? ' Check GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in the test Render service.'
        : ' Verify the Google OAuth client configuration and reconnect if necessary.';
    throw new Error(`Google OAuth token refresh failed (HTTP ${response.status}; ${code}): ${description}.${hint}`);
  }
  return data.access_token;
}
module.exports = { encryptRefreshToken, decryptRefreshToken, authorizationUrl, exchangeCode, refreshAccessToken };
