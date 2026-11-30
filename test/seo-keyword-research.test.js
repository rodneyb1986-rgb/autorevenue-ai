'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildKeywordResearch, intentFor, mapPage } = require('../lib/seo-keyword-research');

test('classifies common search intent modifiers', () => {
  assert.equal(intentFor('buy skid steer attachments'), 'Transactional');
  assert.equal(intentFor('best skid steer attachment reviews'), 'Commercial');
  assert.equal(intentFor('how to choose a loader adapter'), 'Informational');
});

test('uses observed Search Console metrics and keeps seed topics unvalidated', () => {
  const report = buildKeywordResearch({
    report: { siteUrl: 'https://example.com/', startDate: '2026-10-01', endDate: '2026-10-28', queryRows: [
      { query: 'skid steer attachments', clicks: 12, impressions: 340, ctr: 0.035, position: 12.4 },
      { query: 'skid steer attachment price', clicks: 4, impressions: 80, ctr: 0.05, position: 8.1 }
    ] },
    audit: { target: 'https://example.com/', pages: [{ url: 'https://example.com/skid-steer-attachments', title: 'Skid Steer Attachments', h1: 'Attachments for Skid Steers' }] },
    seedTerms: ['loader adapter']
  });
  assert.equal(report.measuredKeywords.length, 2);
  assert.equal(report.measuredKeywords[0].source, 'Google Search Console');
  assert.equal(report.measuredKeywords[0].mappedPage.url, 'https://example.com/skid-steer-attachments');
  assert.equal(report.seedSuggestions[0].status, 'Unvalidated');
  assert.match(report.seedSuggestions[0].note, /Search volume/);
  assert.match(report.limitations.join(' '), /not a complete keyword database/);
});

test('does not claim a page mapping when lexical evidence is weak', () => {
  assert.equal(mapPage('industrial welding services', [{ url: 'https://example.com/blog', title: 'Company News', h1: 'Latest updates' }]), null);
});
