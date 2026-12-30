'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildGrowthPlanMessages } = require('../lib/seo-growth-evidence');
const { calculateMaximumCost } = require('../lib/ai-budget');

const testBudget = {
  dailyLimitUsd: 1, inputUsdPer1M: 2, outputUsdPer1M: 8,
  maxInputChars: 10000, maxOutputTokens: 4500
};

function parseEvidence(messages) {
  return JSON.parse(messages[1].content.split('\n').at(-1));
}

test('oversized audits preserve useful crawl and search evidence inside the serialized AI budget', () => {
  const firstUrl = 'https://example.org/product';
  const textWithQuotes = 'Product "description" with \\ characters. '.repeat(100);
  const findings = Array.from({ length: 55 }, () => ({
    url: firstUrl, severity: 'High', code: 'test-finding', message: textWithQuotes
  }));
  const evidence = {
    pages: Array.from({ length: 15 }, (_, index) => ({
      url: index ? firstUrl + index : firstUrl, title: textWithQuotes, issues: findings.slice(0, 12)
    })),
    findings,
    integrations: {
      searchConsole: {
        available: true, clicks: 0, impressions: 250, startDate: '2026-12-01', endDate: '2026-12-20',
        queryRows: Array.from({ length: 40 }, (_, i) => ({ query: 'replacement bracket ' + i, clicks: i, impressions: 250 })),
        pageRows: [{ page: firstUrl, clicks: 0, impressions: 250 }]
      },
      pageSpeed: { available: false, reason: 'CrUX data unavailable' }
    }
  };
  const unbounded = [{ role: 'system', content: 'Use supplied evidence only.' }, { role: 'user', content: JSON.stringify(evidence) }];
  assert.throws(() => calculateMaximumCost({ messages: unbounded, max_completion_tokens: 4500 }, testBudget), /AI_MAX_INPUT_CHARS/);

  for (const instructions of ['Create a plan from this evidence.', 'Retry with valid JSON. ' + '"schema": "summary" '.repeat(30)]) {
    const messages = buildGrowthPlanMessages(unbounded[0].content, instructions, evidence, testBudget.maxInputChars);
    const { inputChars } = calculateMaximumCost({ messages, max_completion_tokens: 4500 }, testBudget);
    assert.ok(inputChars <= testBudget.maxInputChars);
    const selected = parseEvidence(messages);
    assert.equal(selected.pages[0].url, firstUrl);
    assert.equal(selected.findings[0].code, 'test-finding');
    assert.equal(selected.integrations.searchConsole.queryRows[0].query, 'replacement bracket 0');
    assert.equal(selected.integrations.searchConsole.clicks, 0);
    assert.equal(selected.integrations.searchConsole.startDate, '2026-12-01');
    assert.equal(selected.integrations.pageSpeed.reason, 'CrUX data unavailable');
    assert.equal(selected.evidenceCompaction.omitted.pages, evidence.pages.length - selected.pages.length);
    assert.ok(selected.evidenceCompaction.omitted.findings > 0);
  }
  assert.equal(evidence.findings[0].message, textWithQuotes);
});

test('small audits retain their samples and fail clearly when the instructions alone exceed the budget', () => {
  const evidence = {
    pages: [{ url: 'https://example.org/a' }],
    findings: [],
    integrations: { searchConsole: { available: false }, pageSpeed: { available: false } }
  };
  assert.equal(parseEvidence(buildGrowthPlanMessages('SEO planner', 'Build a plan', evidence, 1000)).evidenceCompaction.omitted.pages, 0);
  assert.throws(() => buildGrowthPlanMessages('SEO planner', 'Build a plan', evidence, 50), /AI_MAX_INPUT_CHARS/);
});
