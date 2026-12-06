'use strict';

const TEST_MANAGER_HOST = 'hayspear-seo-manager-test.onrender.com';

function validateHayspearManagerUrl(value) {
  let parsed;
  try { parsed = new URL(String(value || '')); }
  catch { throw new Error('Hayspear SEO Manager URL is not configured.'); }
  if (parsed.protocol !== 'https:' || parsed.hostname !== TEST_MANAGER_HOST || parsed.username || parsed.password) {
    throw new Error('Hayspear SEO operations are restricted to the dedicated test manager over HTTPS.');
  }
  return parsed.origin;
}

function hayspearSandboxPublishGate(env = {}) {
  return env.HAYSPEAR_SEO_PUBLISH_ENABLED === 'true' &&
    env.HAYSPEAR_SEO_STORE_ENVIRONMENT === 'sandbox';
}

module.exports = { validateHayspearManagerUrl, hayspearSandboxPublishGate, TEST_MANAGER_HOST };
