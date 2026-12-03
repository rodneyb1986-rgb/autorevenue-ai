'use strict';

const SEO_TIERS = Object.freeze({
  intelligence: Object.freeze({
    id: 'intelligence',
    name: 'SEO Intelligence',
    maxProjects: 1,
    auditsPerMonth: 2,
    monitoring: false,
    monitoringFrequencyDays: null,
    capabilities: Object.freeze({
      customerProjects: true,
      technicalAudits: true,
      savedReports: true,
      growthPlans: false,
      ongoingMonitoring: false,
      contentDrafts: false,
      approvalBasedImplementation: false,
      automatedExecution: false
    })
  }),
  growth: Object.freeze({
    id: 'growth',
    name: 'SEO Growth',
    maxProjects: 3,
    auditsPerMonth: 8,
    monitoring: true,
    monitoringFrequencyDays: 30,
    capabilities: Object.freeze({
      customerProjects: true,
      technicalAudits: true,
      savedReports: true,
      growthPlans: true,
      ongoingMonitoring: true,
      growthPlans: true,
      contentDrafts: true,
      approvalBasedImplementation: false,
      automatedExecution: false
    })
  }),
  super_agent: Object.freeze({
    id: 'super_agent',
    name: 'SEO Super Agent',
    maxProjects: 10,
    auditsPerMonth: 30,
    monitoring: true,
    monitoringFrequencyDays: 7,
    capabilities: Object.freeze({
      customerProjects: true,
      technicalAudits: true,
      savedReports: true,
      ongoingMonitoring: true,
      contentDrafts: true,
      approvalBasedImplementation: false,
      automatedExecution: false
    })
  })
});

const PRODUCT_KEY_TO_TIER = Object.freeze({
  'autorevenue-seo-intelligence-month': 'intelligence',
  'autorevenue-seo-growth-month': 'growth',
  'autorevenue-seo-super-agent-month': 'super_agent',
  // Existing subscriptions retain their access while the new catalogue is staged.
  'autorevenue-seo-growth-management-499-month': 'growth',
  'autorevenue-seo-premium-management-999-month': 'super_agent'
});

function normalizeSeoTier(value) {
  const raw = String(value || '').trim().toLowerCase().replace(/[ -]+/g, '_');
  if (raw === 'seo_intelligence') return 'intelligence';
  if (raw === 'seo_growth') return 'growth';
  if (raw === 'seo_super_agent' || raw === 'superagent') return 'super_agent';
  return Object.prototype.hasOwnProperty.call(SEO_TIERS, raw) ? raw : null;
}

function resolveSeoTier(subscription = {}) {
  const metadataTier = normalizeSeoTier(subscription.seoTier || subscription.tier || subscription.metadata?.seoTier);
  if (metadataTier) return metadataTier;
  const productKey = String(subscription.productKey || subscription.metadata?.productKey || '').trim();
  if (PRODUCT_KEY_TO_TIER[productKey]) return PRODUCT_KEY_TO_TIER[productKey];
  const name = String(subscription.productName || '').toLowerCase();
  if (/intelligence/.test(name)) return 'intelligence';
  if (/premium management/.test(name)) return 'super_agent';
  if (/growth management|seo growth/.test(name)) return 'growth';
  return null;
}

function getSeoTier(subscription) {
  const id = resolveSeoTier(subscription);
  return id ? SEO_TIERS[id] : null;
}

module.exports = { SEO_TIERS, PRODUCT_KEY_TO_TIER, normalizeSeoTier, resolveSeoTier, getSeoTier };
