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

test('workspace export downloads only the signed-in customer API response data', async () => {
  const calls = [];
  const messages = [];
  let downloadedBlob = null;
  const link = { href: '', download: '', hidden: false, click() { this.clicked = true; }, remove() { this.removed = true; } };
  class MockBlob {
    constructor(parts, options) { this.parts = parts; this.type = options.type; }
  }
  const context = {
    api: async route => {
      calls.push(route);
      if (route === '/api/customer/account') return { email: 'customer@example.com', orders: [], subscriptions: [] };
      if (route === '/api/customer/seo/projects') return { plan: { name: 'Test plan' }, projects: [{ id: 'project/1', name: 'Example', website: 'https://example.com' }] };
      if (route === '/api/customer/seo/projects/project%2F1/reports') return { reports: [{ id: 'report-1', report_type: 'audit', payload: { score: 88 } }] };
      throw new Error('Unexpected API route: ' + route);
    },
    portalPlan: null,
    showMessage: (...args) => messages.push(args),
    Blob: MockBlob,
    URL: { createObjectURL: blob => { downloadedBlob = blob; return 'blob:workspace-export'; }, revokeObjectURL: () => {} },
    document: { createElement: () => link, body: { appendChild: () => {} } },
    setTimeout: callback => callback()
  };
  const start = script.indexOf('async function exportCustomerWorkspace(button){');
  const end = script.indexOf('\n}\nasync function loadAutomationSettings(){', start) + 2;
  assert.ok(start >= 0 && end > start, 'workspace export function must be present');
  vm.runInNewContext(script.slice(start, end) + '\nglobalThis.__testExport = exportCustomerWorkspace;', context);
  const button = { textContent: 'Download my workspace data', disabled: false };
  await context.__testExport(button);
  assert.deepEqual(calls, [
    '/api/customer/account',
    '/api/customer/seo/projects',
    '/api/customer/seo/projects/project%2F1/reports'
  ]);
  assert.equal(link.clicked, true);
  assert.equal(link.removed, true);
  assert.match(link.download, /^autorevenue-ai-workspace-\d{4}-\d{2}-\d{2}\.json$/);
  const exported = JSON.parse(downloadedBlob.parts[0]);
  assert.equal(exported.account.email, 'customer@example.com');
  assert.equal(exported.projects[0].reports[0].payload.score, 88);
  assert.equal(exported.plan.name, 'Test plan');
  assert.equal(button.disabled, false);
  assert.equal(button.textContent, 'Download my workspace data');
  assert.equal(messages.at(-1)[0], 'workspace-export-status');
});

test('customer portal exposes a private AI control center with approval-first controls', () => {
  assert.match(html, /data-portal-tab=["']portal-automation["']/);
  assert.match(html, /id=["']customer-automation-enabled["']/);
  assert.match(html, /id=["']customer-automation-level["']/);
  assert.match(html, /id=["']customer-automation-save["']/);
  assert.match(html, /Approval required/);
  assert.match(script, /api\(['"]\/api\/customer\/automation\/settings['"]\)/);
  assert.match(script, /async function loadAutomationSettings/);
  assert.match(script, /approval is still required/i);
});

test('customer AI controls are stored per customer and enforced server-side', () => {
  assert.match(server, /CREATE TABLE IF NOT EXISTS autorevenue_ai_customer_automation_settings/);
  assert.match(server, /customer_id uuid PRIMARY KEY REFERENCES autorevenue_ai_seo_customers\(id\) ON DELETE CASCADE/);
  assert.match(server, /CHECK \(seo_level BETWEEN 0 AND 4\)/);
  assert.match(server, /CHECK \(autonomy_mode = 'approval'\)/);
  assert.match(server, /app\.get\('\/api\/customer\/automation\/settings', customerSession/);
  assert.match(server, /app\.put\('\/api\/customer\/automation\/settings', customerSession/);
  assert.match(server, /SELECT master_enabled,seo_level FROM autorevenue_ai_customer_automation_settings WHERE customer_id=\$1/);
  assert.match(server, /const effective=Math\.min\(parent,customerLevel,child\)/);
  assert.match(server, /req\.customerAutonomyMode='approval'/);
});

test('customer automation settings cannot raise the global SEO permission ceiling', () => {
  assert.match(server, /Math\.min\(Number\(row\.seo_level\),Number\(global\.departments\?\.seo\?\?2\)\)/);
  assert.match(server, /typeof masterEnabled!=='boolean'/);
  assert.match(server, /level<0\|\|level>4/);
});

test('customer work history is tenant-scoped and exposes only customer-owned SEO work', () => {
  assert.match(server, /app\.get\('\/api\/customer\/work', customerSession/);
  assert.match(server, /WHERE j\.customer_id=\$1/);
  assert.match(server, /WHERE r\.customer_id=\$1/);
  assert.match(server, /WHERE customer_id=\$1 ORDER BY created_at DESC LIMIT 25/);
  assert.match(server, /Cache-Control','no-store'/);
  assert.match(html, /data-portal-tab=["']portal-work["']/);
  assert.match(html, /id=["']customer-work-list["']/);
  assert.match(script, /api\(['"]\/api\/customer\/work['"]\)/);
  assert.match(script, /async function loadWorkHistory/);
});
