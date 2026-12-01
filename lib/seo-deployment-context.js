'use strict';

const fs = require('fs');
const path = require('path');

function safeRead(filePath) {
  try { return fs.readFileSync(filePath, 'utf8'); }
  catch { return ''; }
}

function buildSeoDeploymentContext({ audit, publicDir, serverSource, env = process.env }) {
  const branch = String(env.RENDER_GIT_BRANCH || env.GIT_BRANCH || 'unknown');
  const service = String(env.RENDER_SERVICE_NAME || 'unknown');
  const externalUrl = String(env.RENDER_EXTERNAL_URL || '');
  const deploymentText = [branch, service, externalUrl].join(' ').toLowerCase();
  const isNonProduction = deploymentText.split(/[^a-z0-9]+/i).some(token => ['test', 'testing', 'stage', 'staging', 'preview'].includes(token.toLowerCase()));
  const deployment = {
    branch,
    service,
    url: externalUrl || null,
    environment: isNonProduction ? 'test_or_staging' : 'production_or_unclassified',
    isNonProduction
  };

  let targetHost = '';
  let configuredSiteHost = '';
  try { targetHost = new URL(audit?.target).hostname.toLowerCase(); } catch {}
  for (const candidate of [env.PUBLIC_SITE_URL, env.SEO_PRIMARY_SITE_URL, env.APP_BASE_URL]) {
    try { if (candidate) { configuredSiteHost = new URL(candidate).hostname.toLowerCase(); break; } } catch {}
  }
  const targetMatchesConfiguredSite = Boolean(targetHost && configuredSiteHost && targetHost === configuredSiteHost);

  const servicePage = safeRead(path.join(publicDir, 'seo-services.html'));
  const portalPage = safeRead(path.join(publicDir, 'customer-portal.html'));
  const robotsTxt = safeRead(path.join(publicDir, 'robots.txt'));
  const sitemap = safeRead(path.join(publicDir, 'sitemap.xml'));
  const routes = String(serverSource || '');

  const canonicalMatch = servicePage.match(/<link\s+rel=["']canonical["']\s+href=["']([^"']+)["']/i);
  const portalNoindex = /<meta\s+name=["']robots["']\s+content=["'][^"']*noindex/i.test(portalPage);
  const adminNoindex = /app\.get\(['"]\/admin['"][\s\S]{0,1000}?X-Robots-Tag[\s\S]{0,80}?noindex,\s*nofollow/i.test(routes);
  const leadReturns404 = /app\.get\(['"]\/lead\.html['"][\s\S]{0,400}?status\(404\)/i.test(routes);

  const pageFor = pathname => (audit?.pages || []).find(page => {
    try { return new URL(page.url).pathname === pathname; } catch { return false; }
  });
  const liveServicePage = pageFor('/seo-services.html');
  const livePortalPage = pageFor('/customer-portal.html');
  const liveAdminPage = pageFor('/admin');

  const checks = [
    {
      id: 'seo_service_canonical',
      path: '/seo-services.html',
      stagedInThisDeployment: Boolean(canonicalMatch),
      stagedValue: canonicalMatch?.[1] || null,
      auditedValue: liveServicePage?.canonical || null,
      liveEvidenceMatches: Boolean(canonicalMatch && liveServicePage?.canonical === canonicalMatch[1]),
      note: canonicalMatch
        ? (liveServicePage?.canonical === canonicalMatch[1] ? 'The audited page already reports the same canonical.' : 'A canonical exists in this deployment source but is not confirmed by the audited page.')
        : 'No canonical was found in this deployment source.'
    },
    {
      id: 'customer_portal_noindex',
      path: '/customer-portal.html',
      stagedInThisDeployment: portalNoindex,
      stagedValue: portalNoindex ? 'meta robots noindex, nofollow' : null,
      auditedValue: livePortalPage?.robots || null,
      liveEvidenceMatches: Boolean(portalNoindex && /noindex/i.test(String(livePortalPage?.robots || ''))),
      note: portalNoindex
        ? (/noindex/i.test(String(livePortalPage?.robots || '')) ? 'The audited page reports noindex.' : 'Noindex exists in this deployment source but is not confirmed by the audited page.')
        : 'No noindex meta directive was found in this deployment source.'
    },
    {
      id: 'admin_noindex_header',
      path: '/admin',
      stagedInThisDeployment: adminNoindex,
      stagedValue: adminNoindex ? 'X-Robots-Tag: noindex, nofollow' : null,
      auditedValue: liveAdminPage?.robots || null,
      liveEvidenceMatches: Boolean(adminNoindex && /noindex/i.test(String(liveAdminPage?.robots || ''))),
      note: adminNoindex
        ? (/noindex/i.test(String(liveAdminPage?.robots || '')) ? 'The audited admin response reports noindex.' : 'Noindex header exists in this deployment source but is not confirmed by the audited page.')
        : 'No admin noindex response header was found in this deployment source.'
    },
    {
      id: 'legacy_lead_route',
      path: '/lead.html',
      stagedInThisDeployment: leadReturns404,
      stagedValue: leadReturns404 ? 'HTTP 404 route' : null,
      auditedValue: pageFor('/lead.html')?.status ?? null,
      liveEvidenceMatches: Boolean(leadReturns404 && Number(pageFor('/lead.html')?.status) === 404),
      note: leadReturns404
        ? (Number(pageFor('/lead.html')?.status) === 404 ? 'The audited route returns 404.' : 'The route returns 404 in this deployment source but is not confirmed by the audited site.')
        : 'No explicit 404 route was found in this deployment source.'
    }
  ];

  return {
    deployment,
    targetHost: targetHost || null,
    configuredSiteHost: configuredSiteHost || null,
    targetMatchesConfiguredSite,
    stagedChecks: checks,
    sitemap: {
      includesSeoServices: /<loc>https?:\/\/[^<]+\/seo-services\.html<\/loc>/i.test(sitemap),
      includesHomepage: /<loc>https?:\/\/[^<]+\/<\/loc>/i.test(sitemap),
      includesLegacyLeadUrl: /<loc>https?:\/\/[^<]+\/lead\.html<\/loc>/i.test(sitemap),
      robotsReferencesSitemap: /Sitemap:\s*https?:\/\/\S+/i.test(robotsTxt)
    },
    interpretation: isNonProduction
      ? 'This SEO analysis is running from a non-production deployment. Source-level fixes found here are staged only; they are not proof that the public production website has changed. Compare the audited live response with this deployment before recommending duplicate implementation work.'
      : 'Deployment identity is production or unclassified. Do not infer production status unless the deployment metadata confirms it.'
  };
}

module.exports = { buildSeoDeploymentContext };
