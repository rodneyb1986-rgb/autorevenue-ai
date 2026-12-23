'use strict';

const MANAGER_HOST = 'hayspear-seo-manager.onrender.com';
const SITE_ORIGIN = 'https://hayspear.com';

function managerConfig(env = process.env) {
  const raw = String(env.HAYSPEAR_SEO_MANAGER_URL || 'https://' + MANAGER_HOST).trim();
  let url;
  try { url = new URL(raw); } catch { throw new Error('Hayspear SEO Manager URL is invalid.'); }
  if (url.protocol !== 'https:' || url.hostname !== MANAGER_HOST || url.username || url.password || url.port || url.pathname !== '/' && url.pathname !== '' || url.search || url.hash) {
    throw new Error('Hayspear SEO Manager must use the approved production HTTPS endpoint.');
  }
  const adminKey = String(env.HAYSPEAR_SEO_MANAGER_ADMIN_KEY || '');
  if (adminKey.length < 32) throw new Error('Hayspear SEO Manager admin credential is not configured.');
  return { baseUrl: url.origin, adminKey };
}

async function managerRequest(path, { method = 'GET', body } = {}, env = process.env) {
  const config = managerConfig(env);
  const response = await fetch(config.baseUrl + path, {
    method,
    headers: {
      'x-admin-key': config.adminKey,
      accept: 'application/json',
      'content-type': 'application/json'
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(25000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(String(data.error || data.message || 'Hayspear SEO Manager request failed.').slice(0, 300));
    error.status = response.status;
    throw error;
  }
  return data;
}

function catalogDraft(product) {
  const name = cleanSeoText(product.name, 'Product name', 160);
  const sku = String(product.sku || '').trim();
  const pageTitle = /\bhayspear(?:\.com)?$/i.test(name) ? name : name + ' | Hayspear';
  const details = [name];
  if (sku && !/[<>]/.test(sku) && !name.toLowerCase().includes(sku.toLowerCase())) {
    details.push('SKU ' + sku);
  }
  const candidates = [
    details.join(' · ') + '. Check product details and contact Washburn Company with questions before ordering.',
    details.join(' · ') + '. View product details at Hayspear.',
    details.join(' · '), name
  ];
  return {
    pageTitle: cleanSeoText(pageTitle, 'Page title', 255),
    metaDescription: cleanSeoText(candidates.find(value => value.length <= 160), 'Meta description', 160),
    rationale: 'Catalog draft using the saved product name and SKU when space allows. Review both fields before publishing.',
    evidenceNote: 'No AI request was made. No search demand or fitment is inferred.'
  };
}

function parseSeoProposal(completion) {
  const choice = completion?.choices?.[0];
  const fail = reason => {
    const error = new Error('SEO draft unavailable: ' + reason + '. No catalog changes were made. Try the catalog draft.');
    error.status = 502;
    throw error;
  };
  if (choice?.message?.refusal || choice?.finish_reason === 'content_filter') fail('the model declined the request');
  if (choice?.finish_reason === 'length') fail('the response reached its token limit');
  if (choice?.finish_reason && choice.finish_reason !== 'stop') fail('the model did not finish');
  const raw = choice?.message?.content;
  if (typeof raw !== 'string' || !raw.trim()) fail('the model returned no text');
  let draft;
  try {
    draft = JSON.parse(raw.trim().replace(/^\x60{3}(?:json)?\s*/i, '').replace(/\s*\x60{3}$/, ''));
  } catch {
    fail('the model returned incomplete or invalid JSON');
  }
  if (!draft || typeof draft !== 'object' || Array.isArray(draft)) fail('invalid draft format');
  return {
    ...draft,
    pageTitle: cleanSeoText(draft.pageTitle, 'Page title', 255),
    metaDescription: cleanSeoText(draft.metaDescription, 'Meta description', 160)
  };
}

function cleanSeoText(value, field, maxLength) {
  if (typeof value !== 'string') throw new Error(field + ' must be text.');
  const text = value.replace(/\s+/g, ' ').trim();
  if (!text || text.length > maxLength || /[<>]/.test(text)) {
    throw new Error(field + ' must be plain text between 1 and ' + maxLength + ' characters.');
  }
  return text;
}

function normalizedUrl(value) {
  try {
    const url = new URL(value, SITE_ORIGIN);
    if (url.origin !== SITE_ORIGIN) return null;
    url.hash = '';
    return url.href.replace(/\/$/, '');
  } catch { return null; }
}

function matchingSearchConsoleReport(state) {
  const reports = Array.isArray(state?.seoSearchConsoleReports) ? state.seoSearchConsoleReports : [];
  return reports.find(report => {
    const value = String(report.siteUrl || '').trim();
    if (value === 'sc-domain:hayspear.com' || value === 'sc-domain:www.hayspear.com') return true;
    try {
      const host = new URL(value).hostname.toLowerCase();
      return host === 'hayspear.com' || host === 'www.hayspear.com';
    } catch { return false; }
  }) || null;
}

function registerHayspearAdminRoutes(app, dependencies) {
  const { requireAuth, aiDailyBudget, createBudgetedOpenAI, recordAIUsage, getState } = dependencies;

  app.get('/api/hayspear/status', requireAuth, async (_req, res) => {
    try {
      const status = await managerRequest('/api/status');
      const connection = await managerRequest('/api/bigcommerce/connection-test');
      res.set('Cache-Control', 'no-store').json({
        ok: true,
        managerOnline: status.service === 'hayspear-seo-manager',
        bigCommerceConnected: connection.authenticated === true,
        sampleCount: Number(connection.sampleCount || 0),
        writesEnabled: status.writesEnabled === true,
        approvalSecretConfigured: status.approvalSecretConfigured === true,
        access: connection.access || 'BigCommerce access not verified'
      });
    } catch (error) {
      console.error('Hayspear SEO connection check failed:', error.message);
      res.status(error.status || 503).json({ ok: false, error: error.message });
    }
  });

  app.get('/api/hayspear/products', requireAuth, async (req, res) => {
    const page = Math.max(1, Math.min(100000, Number.parseInt(req.query.page, 10) || 1));
    const limit = Math.max(1, Math.min(100, Number.parseInt(req.query.limit, 10) || 50));
    try {
      const result = await managerRequest('/api/bigcommerce/products?page=' + page + '&limit=' + limit);
      res.set('Cache-Control', 'no-store').json(result);
    } catch (error) {
      console.error('Hayspear product catalog request failed:', error.message);
      res.status(error.status || 503).json({ ok: false, error: error.message });
    }
  });

  app.get('/api/hayspear/categories', requireAuth, async (req, res) => {
    const page = Math.max(1, Math.min(100000, Number.parseInt(req.query.page, 10) || 1));
    const limit = Math.max(1, Math.min(100, Number.parseInt(req.query.limit, 10) || 50));
    try {
      const result = await managerRequest('/api/bigcommerce/categories?page=' + page + '&limit=' + limit);
      res.set('Cache-Control', 'no-store').json(result);
    } catch (error) {
      console.error('Hayspear category catalog request failed:', error.message);
      res.status(error.status || 503).json({ ok: false, error: error.message });
    }
  });

  app.post('/api/hayspear/products/:id/proposal', requireAuth, (req, res, next) =>
    req.body?.mode === 'catalog' ? next() : aiDailyBudget(req, res, next), async (req, res) => {
    if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ ok: false, error: 'Invalid product ID.' });
    const catalogOnly = req.body?.mode === 'catalog';
    if (!catalogOnly && (!process.env.OPENAI_API_KEY || !process.env.OPENAI_MODEL)) {
      return res.status(503).json({ ok: false, error: 'AI configuration is incomplete. Check OPENAI_API_KEY and OPENAI_MODEL.' });
    }
    try {
      const fetched = await managerRequest('/api/bigcommerce/products/' + encodeURIComponent(req.params.id));
      const product = fetched.product;
      if (!product || Number(product.id) !== Number(req.params.id)) throw new Error('The requested Hayspear product was not returned.');
      const currentUrl = normalizedUrl(product.customUrl);
      const report = matchingSearchConsoleReport(getState());
      let pageEvidence = null;
      if (currentUrl && report && Array.isArray(report.pageRows)) {
        pageEvidence = report.pageRows.find(row => normalizedUrl(row.page) === currentUrl) || null;
      }
      const evidence = {
        site: 'Hayspear.com',
        product: {
          name: product.name,
          sku: product.sku,
          brand: product.brand,
          description: product.description,
          categories: product.categories,
          currentPageTitle: product.pageTitle,
          currentMetaDescription: product.metaDescription,
          productUrl: currentUrl,
          visible: product.isVisible
        },
        searchConsole: pageEvidence ? {
          property: report.siteUrl,
          startDate: report.startDate,
          endDate: report.endDate,
          clicks: pageEvidence.clicks,
          impressions: pageEvidence.impressions,
          ctr: pageEvidence.ctr,
          averagePosition: pageEvidence.position
        } : {
          available: false,
          note: 'No exact product-URL Search Console page row was found. Do not infer query demand or rankings.'
        }
      };
      let generated;
      if (catalogOnly) {
        generated = require('./hayspear-search').productDraft(product) || catalogDraft(product);
      } else {
        const OpenAI = require('openai');
        const client = createBudgetedOpenAI(OpenAI, { apiKey: process.env.OPENAI_API_KEY, timeout: 45000, maxRetries: 0 });
        const completion = await client.chat.completions.create({
          model: process.env.OPENAI_MODEL,
          messages: [
            {
              role: 'system',
              content: 'You are a senior ecommerce SEO specialist for a manufacturer of skid steer and loader attachments. Use only the supplied product facts and exact Search Console evidence. Never invent fitment, dimensions, compatibility, materials, load ratings, warranties, shipping, search volume, rankings, or customer claims. Preserve technical accuracy. Create concise, distinct metadata. Meta descriptions should normally be 140–160 characters when the verified facts support that length; never pad with filler. Avoid generic openings such as “Explore”. Return valid JSON only.'
            },
            {
              role: 'user',
              content: 'Prepare an SEO metadata recommendation for this exact BigCommerce product. Page title must be plain text and no more than 255 characters. Meta description must be plain text and no more than 160 characters; aim for 140–160 characters when supported by verified facts. Use the product name and supplied category/brand context naturally. Do not add unverified machine fitment or product specifications. If Search Console evidence is unavailable, say nothing about measured demand. Return exactly {"pageTitle":"...","metaDescription":"...","rationale":"...","evidenceNote":"..."}. Evidence: ' + JSON.stringify(evidence)
            }
          ],
          response_format: { type: 'json_object' },
          max_completion_tokens: 650
        });
        await recordAIUsage(completion, 'Hayspear product SEO proposal');
        generated = parseSeoProposal(completion);
      }
      const { pageTitle, metaDescription } = generated;
      const proposal = await managerRequest('/api/bigcommerce/products/' + encodeURIComponent(req.params.id) + '/seo-proposals', {
        method: 'POST',
        body: { pageTitle, metaDescription }
      });
      res.set('Cache-Control', 'no-store').status(201).json({
        ok: true,
        product: { id: product.id, name: product.name, sku: product.sku, url: currentUrl },
        before: proposal.proposal?.before || { page_title: product.pageTitle, meta_description: product.metaDescription },
        proposed: proposal.proposal?.proposed || { page_title: pageTitle, meta_description: metaDescription },
        rationale: String(generated.rationale || '').slice(0, 1200),
        evidenceNote: String(generated.evidenceNote || '').slice(0, 800),
        searchConsole: evidence.searchConsole,
        approvalToken: proposal.approvalToken,
        expiresAt: proposal.proposal?.expiresAt || null,
        publishingEnabled: false
      });
    } catch (error) {
      console.error('Hayspear SEO proposal failed:', error.message);
      res.status(error.status || 400).json({ ok: false, error: error.message });
    }
  });

  app.post('/api/hayspear/products/:id/publish', requireAuth, async (req, res) => {
    if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ ok: false, error: 'Invalid product ID.' });
    if (req.body?.approved !== true || typeof req.body?.approvalToken !== 'string') {
      return res.status(400).json({ ok: false, error: 'Explicit owner approval and a valid proposal token are required.' });
    }
    try {
      const result = await managerRequest('/api/bigcommerce/products/' + encodeURIComponent(req.params.id) + '/seo-publish', {
        method: 'POST',
        body: { approved: true, approvalToken: req.body.approvalToken }
      });
      res.set('Cache-Control', 'no-store').json(result);
    } catch (error) {
      res.status(error.status || 503).json({ ok: false, error: error.message });
    }
  });

  app.post('/api/hayspear/products/:id/rollback', requireAuth, async (req, res) => {
    if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ ok: false, error: 'Invalid product ID.' });
    if (typeof req.body?.rollbackToken !== 'string') return res.status(400).json({ ok: false, error: 'A valid rollback token is required.' });
    try {
      const result = await managerRequest('/api/bigcommerce/products/' + encodeURIComponent(req.params.id) + '/seo-rollback', {
        method: 'POST',
        body: { rollbackToken: req.body.rollbackToken }
      });
      res.set('Cache-Control', 'no-store').json(result);
    } catch (error) {
      res.status(error.status || 503).json({ ok: false, error: error.message });
    }
  });
}

module.exports = {
  catalogDraft,
  parseSeoProposal,
  MANAGER_HOST,
  managerConfig,
  cleanSeoText,
  normalizedUrl,
  matchingSearchConsoleReport,
  registerHayspearAdminRoutes
};
