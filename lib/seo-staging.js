'use strict';

function safeHttpUrl(value) {
  let url;
  try { url = new URL(String(value || '')); } catch { throw new Error('A valid evidence URL is required.'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Only public HTTP or HTTPS evidence URLs are supported.');
  url.hash = '';
  return url.toString();
}

function buildSeoStagingProposal(task) {
  if (!task || !task.ownerApprovedAt) throw new Error('Owner approval is required before preparing a staging proposal.');
  if (task.executionResult?.status !== 'analysis_completed') throw new Error('Run the approved read-only analysis before preparing a staging proposal.');
  const evidence = task.executionResult.evidence || {};
  const site = safeHttpUrl(evidence.site);
  const host = new URL(site).hostname;
  const issues = Array.isArray(evidence.sourceIssues) ? evidence.sourceIssues.slice(0, 20) : [];
  if (!issues.length) throw new Error('The saved analysis contains no source findings to prepare.');
  const artifacts = [];
  for (const issue of issues) {
    let url;
    try { url = safeHttpUrl(issue.url); } catch { continue; }
    if (new URL(url).hostname !== host) continue;
    if (issue.code === 'missing_canonical') {
      artifacts.push({
        type: 'html_change_proposal', finding: issue.code, severity: issue.severity || 'Unrated',
        targetUrl: url, change: 'Add one self-referencing canonical link inside the document head.',
        before: 'The saved audit reports no declared canonical link; original HTML source was not retained.',
        afterSnippet: '<link rel="canonical" href="' + url.replace(/&/g, '&amp;').replace(/"/g, '&quot;') + '">',
        validation: ['Confirm the URL is the preferred indexable version.', 'Confirm exactly one canonical link exists.', 'Re-crawl the staging URL and verify the canonical resolves to the intended URL.'],
        requiresHumanReview: true
      });
    } else if (issue.code === 'thin_content') {
      artifacts.push({
        type: 'content_brief', finding: issue.code, severity: issue.severity || 'Unrated',
        targetUrl: url, change: 'Prepare a page-specific content brief; do not add copy until the page purpose and factual source material are reviewed.',
        observedEvidence: String(issue.message || '').slice(0, 500),
        proposedSections: ['Clarify the page purpose and intended visitor task.', 'Answer the primary customer questions supported by the business.', 'Add verifiable product, service, process, or policy details where relevant.', 'Provide a useful next step and links to related pages.'],
        validation: ['Owner verifies every factual statement.', 'Content satisfies the page purpose without filler.', 'Re-crawl and review title, H1, internal links, and visible content.'],
        requiresHumanReview: true
      });
    } else if (issue.code === 'shared_canonical') {
      artifacts.push({
        type: 'manual_review', finding: issue.code, severity: issue.severity || 'Unrated',
        targetUrl: url, change: 'Do not change canonical tags automatically. Confirm whether the pages are duplicates, variants, or intentionally consolidated.',
        affectedUrls: Array.isArray(issue.affectedUrls) ? issue.affectedUrls.filter(x => { try { return new URL(safeHttpUrl(x)).hostname === host; } catch { return false; } }).slice(0, 10) : [],
        validation: ['Compare page purpose and unique content.', 'Choose the preferred URL with the site owner.', 'Only then prepare individual canonical changes.'],
        requiresHumanReview: true
      });
    } else {
      artifacts.push({
        type: 'manual_review', finding: String(issue.code || 'unknown').slice(0, 80),
        severity: String(issue.severity || 'Unrated').slice(0, 20), targetUrl: url,
        change: 'No automatic patch is available for this finding. Prepare a reviewed change after inspecting the source page and confirming intended behavior.',
        observedEvidence: String(issue.message || '').slice(0, 500),
        validation: ['Inspect the current staging page and source.', 'Confirm the intended behavior with the owner.', 'Define a measurable validation check before implementation.'],
        requiresHumanReview: true
      });
    }
  }
  if (!artifacts.length) throw new Error('No supported same-site findings were found in the saved analysis.');
  return {
    schemaVersion: 1, status: 'proposal_ready', generatedAt: new Date().toISOString(),
    site, taskId: String(task.id), sourceAuditDate: evidence.auditDate || null,
    artifacts, notApplied: true, deploymentStatus: 'not_connected',
    safety: ['This is a reviewable proposal, not a deployed staging change.', 'No website, CMS, repository, metadata, content, or settings were modified.', 'A real staging connector and separate owner approval are required before applying any change.', 'Production publication always requires a separate approval.']
  };
}

module.exports = { buildSeoStagingProposal };
