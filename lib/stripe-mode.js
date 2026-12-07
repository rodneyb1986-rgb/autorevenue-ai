'use strict';

// This service is an isolated test deployment. Never accept live Stripe credentials.
function isStripeTestKey(key, mode = 'test') {
  const normalizedMode = String(mode || '').trim().toLowerCase();
  return normalizedMode === 'test'
    && typeof key === 'string'
    && /^(sk|rk)_test_/.test(key);
}

module.exports = { isStripeTestKey };
