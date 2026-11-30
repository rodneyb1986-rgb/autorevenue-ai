'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildSeoStagingProposal } = require('../lib/seo-staging');

function task(overrides = {}) {
  return {
    id: 'task-1', ownerApprovedAt: '2026-11-30T00:00:00.000Z',
    executionResult: { status: 'analysis_completed', evidence: {
      site: 'https://example.com/', auditDate: '2026-11-30T00:00:00.000Z',
      sourceIssues: [
        { code: 'missing_canonical', severity: 'Medium', url: 'https://example.com/services' },
        { code: 'thin_content', severity: 'Low', url: 'https://example.com/' },
        { code: 'shared_canonical', severity: 'Low', url: 'https://example.com/' }
      ]
    } }, ...overrides
  };
}

test('builds reviewable same-host canonical and content artifacts without applying them', () => {
  const proposal = buildSeoStagingProposal(task());
  assert.equal(proposal.status, 'proposal_ready');
  assert.equal(proposal.notApplied, true);
  assert.equal(proposal.deploymentStatus, 'not_connected');
  assert.equal(proposal.artifacts.length, 3);
  assert.match(proposal.artifacts[0].afterSnippet, /rel="canonical"/);
  assert.equal(proposal.artifacts[1].type, 'content_brief');
  assert.equal(proposal.artifacts[2].type, 'manual_review');
});

test('requires owner approval and completed analysis', () => {
  assert.throws(() => buildSeoStagingProposal(task({ ownerApprovedAt: null })), /approval/i);
  assert.throws(() => buildSeoStagingProposal(task({ executionResult: null })), /analysis/i);
});

test('excludes cross-host findings', () => {
  const input = task();
  input.executionResult.evidence.sourceIssues.push({ code: 'missing_canonical', url: 'https://evil.example/path' });
  const proposal = buildSeoStagingProposal(input);
  assert.equal(proposal.artifacts.length, 3);
});

test('rejects unsafe site URLs', () => {
  const input = task();
  input.executionResult.evidence.site = 'javascript:alert(1)';
  assert.throws(() => buildSeoStagingProposal(input), /HTTP/i);
});
