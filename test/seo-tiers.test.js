'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { SEO_TIERS, normalizeSeoTier, resolveSeoTier, getSeoTier } = require('../lib/seo-tiers');

test('defines three ordered SEO service tiers with increasing workspace limits', () => {
  assert.deepEqual(Object.keys(SEO_TIERS), ['intelligence', 'growth', 'super_agent']);
  assert.ok(SEO_TIERS.intelligence.maxProjects < SEO_TIERS.growth.maxProjects);
  assert.ok(SEO_TIERS.growth.maxProjects < SEO_TIERS.super_agent.maxProjects);
  assert.ok(SEO_TIERS.intelligence.auditsPerMonth < SEO_TIERS.growth.auditsPerMonth);
  assert.ok(SEO_TIERS.growth.auditsPerMonth < SEO_TIERS.super_agent.auditsPerMonth);
});

test('tier capabilities match the customer SEO workflows actually available', () => {
  assert.equal(SEO_TIERS.intelligence.capabilities.growthPlans, false);
  assert.equal(SEO_TIERS.intelligence.capabilities.contentDrafts, false);
  assert.equal(SEO_TIERS.growth.capabilities.growthPlans, true);
  assert.equal(SEO_TIERS.growth.capabilities.contentDrafts, true);
  assert.equal(SEO_TIERS.super_agent.capabilities.growthPlans, true);
  assert.equal(SEO_TIERS.super_agent.capabilities.contentDrafts, true);
  for (const id of ['intelligence', 'growth', 'super_agent']) {
    assert.equal(SEO_TIERS[id].capabilities.automatedExecution, false);
    assert.equal(SEO_TIERS[id].capabilities.approvalBasedImplementation, false);
  }
});

test('normalizes public tier labels safely', () => {
  assert.equal(normalizeSeoTier('SEO Intelligence'), 'intelligence');
  assert.equal(normalizeSeoTier('SEO Growth'), 'growth');
  assert.equal(normalizeSeoTier('SEO Super Agent'), 'super_agent');
  assert.equal(normalizeSeoTier('unknown'), null);
});

test('resolves tier from explicit subscription metadata before product name', () => {
  assert.equal(resolveSeoTier({ seoTier: 'growth', productName: 'SEO Super Agent Premium Management' }), 'growth');
  assert.equal(resolveSeoTier({ metadata: { seoTier: 'super_agent' } }), 'super_agent');
});

test('maps existing monthly subscriptions without disrupting existing customers', () => {
  assert.equal(resolveSeoTier({ productKey: 'autorevenue-seo-growth-management-499-month' }), 'growth');
  assert.equal(resolveSeoTier({ productKey: 'autorevenue-seo-premium-management-999-month' }), 'super_agent');
});

test('does not grant a tier to unknown or one-time SEO products by name alone', () => {
  assert.equal(resolveSeoTier({ productName: 'SEO Super Agent Starter Keyword Research' }), null);
  assert.equal(getSeoTier({ productName: 'unrelated product' }), null);
});

test('returns immutable tier data for known subscriptions', () => {
  const tier = getSeoTier({ productName: 'SEO Super Agent Growth Management' });
  assert.equal(tier.id, 'growth');
  assert.equal(tier.monitoringFrequencyDays, 30);
  assert.equal(Object.isFrozen(tier), true);
});
