'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { isStripeTestKey } = require('../lib/stripe-mode');

test('accepts standard and restricted Stripe test keys in test mode', () => {
  assert.equal(isStripeTestKey('sk_test_example'), true);
  assert.equal(isStripeTestKey('rk_test_example'), true);
});

test('rejects live keys even when configured mode says test', () => {
  assert.equal(isStripeTestKey('sk_live_example', 'test'), false);
  assert.equal(isStripeTestKey('rk_live_example', 'test'), false);
});

test('rejects all credentials when service mode is live or invalid', () => {
  assert.equal(isStripeTestKey('sk_live_example', 'live'), false);
  assert.equal(isStripeTestKey('sk_test_example', 'live'), false);
  assert.equal(isStripeTestKey('sk_test_example', 'production'), false);
});

test('rejects missing or malformed credentials', () => {
  assert.equal(isStripeTestKey('', 'test'), false);
  assert.equal(isStripeTestKey(null, 'test'), false);
  assert.equal(isStripeTestKey('pk_test_example', 'test'), false);
});
