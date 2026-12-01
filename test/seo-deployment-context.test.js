'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildSeoDeploymentContext } = require('../lib/seo-deployment-context');

test('deployment context distinguishes test branch source from audited production evidence', () => {
  const context = buildSeoDeploymentContext({
    audit: {
      target: 'https://autorevenueai.com/',
      pages: [
        { url: 'https://autorevenueai.com/seo-services.html', canonical: '', robots: '' },
        { url: 'https://autorevenueai.com/customer-portal.html', canonical: '', robots: '' },
        { url: 'https://autorevenueai.com/admin', canonical: '', robots: '' }
      ]
    },
    publicDir: '/repo/public',
    serverSource: "app.get('/admin', (req,res) => { res.set('X-Robots-Tag', 'noindex, nofollow'); res.sendFile('index.html'); }); app.get('/lead.html', (req,res) => res.status(404).send('Not found'));",
    env: {
      RENDER_GIT_BRANCH: 'autorevenue-ai-2.0-test',
      RENDER_SERVICE_NAME: 'autorevenue-ai-2-0-test',
      RENDER_EXTERNAL_URL: 'https://autorevenue-ai-2-0-test.onrender.com',
      APP_BASE_URL: 'https://autorevenueai.com'
    }
  });
  assert.equal(context.deployment.isNonProduction, true);
  assert.equal(context.deployment.environment, 'test_or_staging');
  assert.equal(context.targetMatchesConfiguredSite, true);
  assert.match(context.interpretation, /staged only/i);
  assert.equal(context.stagedChecks.find(x => x.id === 'admin_noindex_header').stagedInThisDeployment, true);
  assert.equal(context.stagedChecks.find(x => x.id === 'admin_noindex_header').liveEvidenceMatches, false);
});

test('unknown deployment is not falsely labelled production', () => {
  const context = buildSeoDeploymentContext({
    audit: { target: 'https://example.com', pages: [] },
    publicDir: '/missing',
    serverSource: '',
    env: {}
  });
  assert.equal(context.deployment.environment, 'production_or_unclassified');
  assert.equal(context.targetMatchesConfiguredSite, false);
});
