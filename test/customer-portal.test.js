'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PUBLIC = path.join(__dirname, '..', 'public');
const html = fs.readFileSync(path.join(PUBLIC, 'customer-portal.html'), 'utf8');
const script = fs.readFileSync(path.join(PUBLIC, 'customer-portal.js'), 'utf8');
const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const guide = fs.readFileSync(path.join(PUBLIC, 'seo-agent-guide.html'), 'utf8');

test('customer portal remains private and excluded from search indexing', () => {
  assert.match(html, /<meta\s+name=["']robots["']\s+content=["'][^"']*noindex/i);
  assert.match(html, /<meta\s+name=["']robots["']\s+content=["'][^"']*nofollow/i);
});

test('customer portal provides a useful service overview and guided progress', () => {
  for (const id of [
    'portal-sites-count',
    'portal-reports-count',
    'portal-findings-count',
    'portal-actions-count',
    'portal-plan-name',
    'portal-plan-benefits',
    'portal-next-steps',
    'portal-activity'
  ]) assert.ok(html.includes('id="' + id + '"'), 'missing customer dashboard element: ' + id);
  assert.match(html, /Your next steps/);
  assert.match(html, /Recent activity/);
  assert.match(html, /Websites, reports & recommendations/);
});

test('customer portal script parses and uses the authenticated customer SEO APIs', () => {
  assert.doesNotThrow(() => new vm.Script(script), 'customer-portal.js must be valid JavaScript');
  for (const route of [
    '/api/customer/account',
    '/api/customer/seo/projects',
    '/api/customer/seo/projects/',
    '/api/customer/billing-portal'
  ]) assert.ok(script.includes(route), 'portal must continue to use ' + route);
  assert.match(script, /updatePortalOverview/);
  assert.match(script, /portalPlan=d\.plan/);
});

test('customer portal has no legacy RankPilot branding', () => {
  assert.doesNotMatch(html + script, /rankpilot/i);
});

test('customer portal renders plan benefits from server-provided tier capabilities', () => {
  assert.match(script, /const capabilities=plan\.capabilities\|\|\{\}/);
  assert.match(script, /capabilities\.growthPlans/);
  assert.match(script, /capabilities\.contentDrafts/);
  assert.match(script, /capabilities\.automatedExecution/);
  assert.match(script, /approval-based planning available on an eligible upgrade/i);
});

test('customer portal uses real section tabs instead of one long anchor page', () => {
  for (const id of ['portal-overview','seo-workspace','portal-service','portal-billing']) {
    assert.match(html, new RegExp('id="' + id + '"[^>]*role="tabpanel"'));
  }
  assert.match(html, /data-portal-tab=["']seo-workspace["']/);
  assert.match(script, /function activatePortalTab/);
  assert.match(script, /aria-selected/);
});

test('customer portal exposes a one-click full SEO analysis workflow', () => {
  assert.match(script, /data-full-analysis/);
  assert.match(script, /Step 1 of 2/);
  assert.match(script, /Step 2 of 2/);
  assert.match(script, /\/api\/customer\/seo\/projects\/.*\/audit/);
  assert.match(script, /\/growth-plan/);
  assert.match(script, /No website changes have been applied/);
});


test('customer SEO audit enriches reports only with verified same-host Google evidence', () => {
  assert.match(server, /audit\.integrations=\{searchConsole:/);
  assert.match(server, /const prefixProperties=matchingProperties\.filter/);
  assert.match(server, /const ordered=\[/);
  assert.match(server, /selectedReport=await searchConsoleReport/);
  assert.match(server, /propertiesAvailable:matchingProperties\.map/);
  assert.match(server, /normalizeHost\(host\)===normalizeHost\(projectUrl\.hostname\)/);
  assert.match(server, /PageSpeed Insights was not run/);
  assert.match(server, /integrations:\{/);
  assert.match(script, /Search Console clicks/);
  assert.match(script, /Mobile PageSpeed/);
  assert.match(script, /Lighthouse lab score/);
});

test('SEO Super Agent guide is linked from the portal and explains evidence and approval boundaries', () => {
  assert.match(html, /href=["']\/seo-agent-guide\.html["']/);
  assert.match(guide, /Technical health score/);
  assert.match(guide, /Search Console/);
  assert.match(guide, /PageSpeed/);
  assert.match(guide, /does not automatically publish/i);
  assert.match(guide, /coverage/i);
});

test('customer portal lets authenticated customers export their own workspace data', () => {
  assert.match(html, /id=["']export-workspace["']/);
  assert.match(html, /id=["']workspace-export-status["'][^>]*aria-live=["']polite["']/);
  assert.match(script, /async function exportCustomerWorkspace/);
  assert.match(script, /api\(['"]\/api\/customer\/account['"]\)/);
  assert.match(script, /api\(['"]\/api\/customer\/seo\/projects['"]\)/);
  assert.match(script, /\/api\/customer\/seo\/projects\/.*\/reports/);
  assert.match(script, /autorevenue-ai-customer-workspace/);
  assert.match(script, /URL\.createObjectURL/);
  assert.match(script, /button\.disabled=true/);
});
