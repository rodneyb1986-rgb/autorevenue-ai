'use strict';

const SEO_FUNCTION_KEYS = Object.freeze(['audit','keywords','searchConsole','competitors','technical','onPage','content','localLinks','growth','monitoring']);

function normalizeLevel(value, fallback = 0) {
  const level = Number(value);
  return Number.isInteger(level) ? Math.max(0, Math.min(4, level)) : fallback;
}

function effectiveSeoLevel(automation, key) {
  const parent = normalizeLevel(automation?.departments?.seo, 2);
  const child = normalizeLevel(automation?.seoFunctions?.[key], 2);
  return Math.min(parent, child);
}

function seoPermission(automation, key, minimumLevel = 1) {
  const parent = normalizeLevel(automation?.departments?.seo, 2);
  const child = normalizeLevel(automation?.seoFunctions?.[key], 2);
  const effective = Math.min(parent, child);
  return {
    enabled: automation?.masterEnabled !== false && SEO_FUNCTION_KEYS.includes(key) && effective >= minimumLevel,
    parentLevel: parent,
    functionLevel: child,
    effectiveLevel: effective,
    requiredLevel: minimumLevel,
    reason: automation?.masterEnabled === false ? 'The master automation switch is paused.' :
      effective < minimumLevel ? 'This action requires Level ' + minimumLevel + '; effective permission is Level ' + effective + '.' : null
  };
}

function buildOnPageReport(audit) {
  if (!audit || !Array.isArray(audit.pages) || !audit.pages.length) throw new Error('Run a technical SEO audit first.');
  const pages = audit.pages;
  const duplicateGroups = field => {
    const grouped = new Map();
    for (const page of pages) {
      const value = String(page[field] || '').trim().toLowerCase();
      if (value) grouped.set(value, [...(grouped.get(value) || []), page.url]);
    }
    return [...grouped.entries()].filter(([, urls]) => urls.length > 1).map(([value, urls]) => ({ value, urls }));
  };
  const duplicateTitles = duplicateGroups('title');
  const duplicateDescriptions = duplicateGroups('description');
  const pageChecks = pages.map(page => {
    const issues = Array.isArray(page.issues) ? page.issues : [];
    return {
      url: page.url, status: page.status, title: page.title || '', titleLength: page.titleLength || 0,
      description: page.description || '', descriptionLength: page.descriptionLength || 0,
      h1: Array.isArray(page.h1) ? page.h1 : [], canonical: page.canonical || '',
      robots: page.robots || '', wordCount: page.wordCount || 0, internalLinks: (page.internalLinks || []).length,
      imageCount: page.imageCount || 0, missingAlt: page.missingAlt || 0,
      structuredDataTypes: page.structuredDataTypes || [],
      issues: issues.map(x => ({ severity: x.severity, code: x.code, message: x.message }))
    };
  });
  const issueCounts = {};
  for (const page of pageChecks) for (const issue of page.issues) issueCounts[issue.code] = (issueCounts[issue.code] || 0) + 1;
  const findings = [];
  for (const [code, count] of Object.entries(issueCounts)) findings.push({ code, affectedPages: count, severity: /http_status|missing_title|missing_h1|multiple_canonicals|noindex/.test(code) ? 'High' : /missing_meta_description|missing_canonical|invalid_jsonld/.test(code) ? 'Medium' : 'Low' });
  if (duplicateTitles.length) findings.push({ code: 'duplicate_titles', affectedPages: duplicateTitles.reduce((n, x) => n + x.urls.length, 0), severity: 'Medium', groups: duplicateTitles });
  if (duplicateDescriptions.length) findings.push({ code: 'duplicate_descriptions', affectedPages: duplicateDescriptions.reduce((n, x) => n + x.urls.length, 0), severity: 'Medium', groups: duplicateDescriptions });
  return {
    id: null, createdAt: new Date().toISOString(), target: audit.target, auditId: audit.id || null,
    scope: { pagesSampled: pages.length, pageLimit: audit.pageLimit || null, coverageNote: audit.coverageNote || 'Bounded crawl sample; full-site coverage not established.' },
    summary: { pagesReviewed: pages.length, pagesWithIssues: pageChecks.filter(p => p.issues.length).length, findings: findings.length, duplicateTitleGroups: duplicateTitles.length, duplicateDescriptionGroups: duplicateDescriptions.length },
    findings, duplicateTitles, duplicateDescriptions, pages: pageChecks,
    limitations: ['This report analyzes the crawler’s captured HTML response; it does not establish search rankings or guarantee how every crawler renders the page.', 'Content quality, factual accuracy, search intent and conversion fit require human review.']
  };
}

function buildLocalSeoReport({ audit, business = {} } = {}) {
  if (!audit || !Array.isArray(audit.pages) || !audit.pages.length) throw new Error('Run a technical SEO audit first.');
  const name = String(business.name || '').trim().slice(0, 160);
  const address = String(business.address || '').trim().slice(0, 240);
  const phone = String(business.phone || '').trim().slice(0, 80);
  const areas = Array.isArray(business.serviceAreas) ? business.serviceAreas.map(x => String(x).trim()).filter(Boolean).slice(0, 20) : [];
  const schemaPages = audit.pages.filter(p => (p.structuredDataTypes || []).some(t => /LocalBusiness|Organization/i.test(t)));
  const findings = [];
  if (!name) findings.push({ priority: 'High', item: 'Confirm the exact public business name', evidence: 'Business name was not supplied.', action: 'Use the same real-world business name consistently across the website and business profiles.' });
  if (!address) findings.push({ priority: 'High', item: 'Confirm the public business address or service-area model', evidence: 'Address/service-area details were not supplied.', action: 'Decide whether the business is a storefront or service-area business and publish only the address information appropriate to that model.' });
  if (!phone) findings.push({ priority: 'Medium', item: 'Verify the primary business phone', evidence: 'Phone number was not supplied.', action: 'Check that the public phone number is current and consistent across customer-facing profiles.' });
  if (!areas.length) findings.push({ priority: 'Medium', item: 'Define service areas', evidence: 'No service areas were supplied.', action: 'List only the cities or regions the business genuinely serves.' });
  if (!schemaPages.length) findings.push({ priority: 'Medium', item: 'Review LocalBusiness structured data', evidence: 'No LocalBusiness/Organization type was detected in the sampled page structured data.', action: 'If appropriate, add accurate structured data that matches visible business information; do not invent reviews, opening hours or service locations.' });
  const contactPages = audit.pages.filter(p => /contact|location|about/i.test((p.url || '') + ' ' + (p.title || '') + ' ' + (p.h1 || []).join(' ')));
  if (!contactPages.length) findings.push({ priority: 'Low', item: 'Identify a clear contact or service-area page', evidence: 'No sampled URL/title/H1 was clearly identified as a contact, location or about page.', action: 'Confirm whether an appropriate public contact or service-area page exists and link to it from relevant navigation.' });
  return {
    id: null, createdAt: new Date().toISOString(), target: audit.target, auditId: audit.id || null,
    business: { name, address, phone, serviceAreas: areas },
    summary: { pagesSampled: audit.pages.length, localBusinessSchemaPages: schemaPages.map(p => p.url), possibleContactPages: contactPages.map(p => p.url), findings: findings.length },
    findings,
    backlinkEvidence: { available: false, provider: null, referringDomains: null, backlinks: null, note: 'No backlink data provider is connected. Backlink counts, referring domains and link quality were not measured.' },
    businessProfileEvidence: { available: false, note: 'Google Business Profile access is not connected; profile ownership, categories, reviews and map visibility were not verified.' },
    limitations: ['This is a website and supplied-business-information review, not a live citation or map-pack audit.', 'The crawler does not extract or verify name/address/phone text across every page.', 'No backlinks, referring domains, local rankings, map-pack positions or Google Business Profile data were measured.']
  };
}

module.exports = { SEO_FUNCTION_KEYS, normalizeLevel, effectiveSeoLevel, seoPermission, buildOnPageReport, buildLocalSeoReport };
