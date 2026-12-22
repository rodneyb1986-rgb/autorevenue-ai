'use strict';
const drafts = new Map([
  ['/flatbed-with-10-drop-12v-hydraulic-truck-unit-with-choice-of-spears', {
    pageTitle: '12V Flatbed Hay Bale Mover with 10" Drop | Hayspear',
    metaDescription: 'Move hay bales with a 12V hydraulic flatbed truck unit. The 10-inch drop positions the spears below bed level. Compare spear options and hitch fit.',
    checks: [/10["”]/, /12\s*volt|12v/i, /flat\s*bed/i, /hydraulic/i]
  }],
  ['/easy-to-use-t-post-puller', {
    pageTitle: 'T-Post Puller for Chain Hooks | 3/8" Steel Plate | Hayspear',
    metaDescription: 'Remove fence T-posts without wrapping a chain around each post. This puller uses a chain hook and measures 6 inches high by 4½ inches wide.',
    checks: [/t[- ]post/i, /chain hook/i, /3\/8/, /4 1\/2/]
  }],
  ['/skid-steer-4-spear-6-wide-frame-your-choice-of-spears', {
    pageTitle: '4-Spear Skid Steer Bale Stacker | 6 ft Frame | Hayspear',
    metaDescription: 'Stack round or square hay bales with a 72-inch skid steer frame and four removable spears. Compare 33, 39 and 48-inch spear options for your setup.',
    checks: [/skid/i, /72/, /33/, /39/, /48/, /round/i, /square/i]
  }]
]);

function pathFor(value) {
  if (!value) return null;
  try {
    const url = new URL(value, 'https://hayspear.com');
    if (url.origin !== 'https://hayspear.com' || url.search || url.hash || url.username || url.password) return null;
    return url.pathname.replace(/\/$/, '') || '/';
  } catch { return null; }
}

function productDraft(product) {
  const draft = drafts.get(pathFor(product.customUrl));
  if (!draft || product.isVisible !== true || !draft.checks.every(re => re.test(product.name + ' ' + product.description))) return null;
  return { pageTitle: draft.pageTitle, metaDescription: draft.metaDescription,
    rationale: 'This draft names the product, its use and a distinguishing specification. Confirm the current options before publishing.',
    evidenceNote: 'Prepared from the product listing without an AI request.' };
}

function summarize(report) {
  if (report.siteUrl !== 'sc-domain:hayspear.com') throw new Error('Unexpected Search Console property');
  const pages = new Map();
  for (const row of report.pageRows || []) {
    const path = pathFor(row.page);
    if (!path || path === '/' || /\.(php|xml)$/i.test(path) || /^\/(cart|checkout|login|account)(\/|$)/.test(path)) continue;
    const { clicks, impressions, position } = row;
    if (![clicks, impressions, position].every(Number.isFinite) || impressions <= 0 || position <= 0 || clicks < 0 || clicks > impressions) continue;
    const prev = pages.get(path) || { clicks: 0, impressions: 0, position: 0 };
    const total = prev.impressions + impressions;
    pages.set(path, { path, clicks: prev.clicks + clicks, impressions: total,
      position: (prev.position * prev.impressions + position * impressions) / total,
      ctr: (prev.clicks + clicks) / total });
  }
  const building = pages.get('/metal-buildings') || null;
  pages.delete('/metal-buildings');
  const opportunities = [...pages.values()].filter(row => row.impressions >= 500 && row.ctr < 0.02 && row.position <= 15)
    .sort((a,b) => b.impressions - a.impressions).slice(0,10);
  return { startDate: report.startDate, endDate: report.endDate, building, opportunities };
}
module.exports = { summarize, productDraft };
