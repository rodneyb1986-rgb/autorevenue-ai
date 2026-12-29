'use strict';

// Static HTML evidence only. This is not a merchant-feed, rich-result, or AI ranking validator.
const CRAWLERS = ['Googlebot', 'Bingbot', 'OAI-SearchBot', 'PerplexityBot'];
const CHECKS = Object.freeze({
  structuredData: { label: 'Product structured data', priority: 'High', recommendation: 'Add or correct Product JSON-LD and attach applicable Offer data; reconcile it with the visible product page.' },
  specifications: { label: 'Product specifications', priority: 'Medium', recommendation: 'Expose a descriptive name, description, SKU/model or other identifier, and factual dimensions, material, capacity or compatibility where applicable.' },
  pricing: { label: 'Price and currency', priority: 'High', recommendation: 'Expose the accurate purchasable price or price range and ISO currency in the corresponding offer. For quote-only items, explain how pricing is obtained; do not invent a price.' },
  availability: { label: 'Availability', priority: 'High', recommendation: 'Publish the actual in-stock, out-of-stock, preorder, or other applicable availability on each offer and keep it synchronized.' },
  shipping: { label: 'Shipping information', priority: 'Medium', recommendation: 'Expose applicable shipping destination, rate or calculation method, and timing or pickup/ freight information. For calculated freight, explain the ZIP/address-dependent quote; do not invent rates.' },
  crawlerAccess: { label: 'Crawler accessibility', priority: 'High', recommendation: 'Review robots.txt, indexing directives and crawl access against your intended policies. Do not change crawler permissions without approval.' }
});
const list = v => Array.isArray(v) ? v : v == null ? [] : [v];
const text = v => typeof v === 'string' ? v.trim() : '';
const has = v => (typeof v === 'number' && Number.isFinite(v)) || Boolean(text(v));
const typeName = v => text(v).split(/[\/#:]/).pop();
const typed = (v, type) => list(v?.['@type']).some(x => typeName(x) === type);
const clip = (v, n = 180) => String(v ?? '').slice(0, n);
const declaredPrice = n => (typeof n === 'number' || (typeof n === 'string' && /^\d+(?:\.\d+)?$/.test(n.trim()))) && Number.isFinite(Number(n)) && Number(n) >= 0;
const currency = v => /^[A-Z]{3}$/.test(text(v));
const availability = v => {
  const value = typeof v === 'object' && v ? v['@id'] : v;
  return /^(?:InStock|OutOfStock|PreOrder|PreSale|BackOrder|Discontinued|InStoreOnly|OnlineOnly|LimitedAvailability|SoldOut|Reserved)$/.test(typeName(value));
};
function attr(tag, key) {
  const m = String(tag).match(new RegExp('(?:^|\\s)' + key + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i'));
  return m ? (m[1] ?? m[2] ?? m[3] ?? '') : '';
}
function evaluateProductPage(html, page) {
  if (page.status < 200 || page.status >= 300) return null;
  const nodes = [], indexed = new Map();
  let invalidJsonLd = 0, truncated = false;
  function visit(value, depth = 0) {
    if (!value || typeof value !== 'object') return;
    if (depth > 35 || nodes.length >= 4000) { truncated = true; return; }
    if (Array.isArray(value)) { for (const item of value) { if (truncated) break; visit(item, depth + 1); } return; }
    nodes.push(value);
    if (text(value['@id']) && Object.keys(value).length > 1) {
      const id = value['@id'];
      indexed.set(id, { ...(indexed.get(id) || {}), ...value });
    }
    for (const child of Object.values(value)) { if (truncated) break; visit(child, depth + 1); }
  }
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (attr(m[1], 'type').toLowerCase().trim() !== 'application/ld+json') continue;
    try { visit(JSON.parse(m[2])); } catch { invalidJsonLd++; }
  }
  const resolve = value => value && typeof value === 'object' && indexed.has(value['@id']) ? { ...indexed.get(value['@id']), ...value } : value;
  const products = [];
  const seen = new Set();
  for (const node of nodes) {
    const v = resolve(node);
    if (!typed(v, 'Product')) continue;
    const key = text(v['@id']) || node;
    if (!seen.has(key)) { seen.add(key); products.push(v); }
  }
  const metaProduct = [...html.matchAll(/<meta\b[^>]*>/gi)].some(([tag])=>{
    const key=(attr(tag,'property')||attr(tag,'name')).toLowerCase();
    return key==='product:price:amount' || (key==='og:type' && /^(?:product|og:product)$/i.test(attr(tag,'content')));
  });
  const hint = metaProduct || /itemtype\s*=\s*["'][^"']*schema\.org\/Product\b/i.test(html) || nodes.some(n => typed(n, 'ProductGroup')) || /<form\b[^>]*(?:action\s*=\s*["'][^"']*\/cart(?:\.php|\/add)|data-product-id)/i.test(html);
  if (!products.length && !hint) return null;
  const sample = products.slice(0, 50);
  const checks = {};
  const set = (key, status, evidence) => { checks[key] = { status, evidence: clip(evidence, 300) }; };
  const full = sample.length > 0 && products.length <= sample.length && !truncated;
  const fieldCoverage = (key, count, description) => set(key, full && count === sample.length ? 'present' : count ? 'partial' : 'not_observed', `${count}/${sample.length} sampled Product entities ${description}` + (!full ? '; entity coverage incomplete' : ''));
  if (sample.length) {
    set('structuredData', invalidJsonLd || !full || sample.some(p => !text(p.name)) ? 'partial' : 'present', `${products.length} Product JSON-LD entities; ${invalidJsonLd} invalid JSON-LD blocks; ${sample.filter(p=>text(p.name)).length}/${sample.length} with a name.`);
    let specs = 0, pricing = 0, stock = 0, shipping = 0;
    const priceExamples = [], availabilityExamples = [], specificationExamples = [];
    const ownOffers = p => list(p.offers).map(resolve).filter(o => o && typeof o === 'object');
    function offersOf(p) {
      const out = [];
      for (const offer of ownOffers(p)) {
        const children = list(offer.offers).map(resolve).filter(o=>o && typeof o === 'object');
        out.push(...(children.length ? children : [offer]));
      }
      return out;
    }
    for (const product of sample) {
      const identifier = ['sku','mpn','gtin','gtin8','gtin12','gtin13','gtin14','model','productID'].some(k=>has(product[k]) || has(product[k]?.name));
      const physical = ['size','weight','width','height','depth','material','color'].some(k=>has(product[k]) || has(product[k]?.value) || has(product[k]?.name));
      const additional = list(product.additionalProperty).map(resolve).some(p=>text(p?.name) && has(p?.value));
      if (text(product.name) && text(product.description) && (identifier || physical || additional)) {
        specs++;
        if(specificationExamples.length<3) specificationExamples.push(clip([product.name, product.sku ? 'SKU '+product.sku : product.mpn ? 'MPN '+product.mpn : product.model?.name || text(product.model)].filter(Boolean).join(' · '),100));
      }
      const offers = offersOf(product);
      if (offers.length && offers.every(offer => {
        const ps = list(offer.priceSpecification).map(resolve).filter(Boolean);
        const valid = currency(offer.priceCurrency) && (declaredPrice(offer.price) || (typed(offer,'AggregateOffer') && declaredPrice(offer.lowPrice) && (!has(offer.highPrice) || (declaredPrice(offer.highPrice) && Number(offer.highPrice)>=Number(offer.lowPrice))))) || ps.some(p=>currency(p.priceCurrency || offer.priceCurrency) && declaredPrice(p.price));
        if (valid && priceExamples.length < 5) priceExamples.push(clip([offer.priceCurrency||ps[0]?.priceCurrency, offer.price??offer.lowPrice??ps[0]?.price].filter(v=>v!=null).join(' ')));
        return valid;
      })) pricing++;
      if (offers.length && offers.every(offer=>{
        const ok=availability(offer.availability);
        if(ok && availabilityExamples.length<5) availabilityExamples.push(typeName(typeof offer.availability==='object' ? offer.availability['@id']:offer.availability));
        return ok;
      })) stock++;
      if (offers.length && offers.every(offer=>list(offer.shippingDetails).map(resolve).some(d=>d && typeof d==='object' && (d.shippingDestination || d.doesNotShip===true) && (d.shippingRate != null || d.deliveryTime || d.doesNotShip===true)))) shipping++;
    }
    fieldCoverage('specifications', specs, 'have a name, description and an identifier or explicit specification');
    fieldCoverage('pricing', pricing, 'declare price and currency for their sampled offers');
    fieldCoverage('availability', stock, 'declare recognized availability for all sampled offers');
    fieldCoverage('shipping', shipping, 'declare destination and rate/timing or an explicit shipping exclusion');
    if (specificationExamples.length) checks.specifications.evidence=clip(checks.specifications.evidence + '; examples: ' + specificationExamples.join(', '),300);
    if (priceExamples.length) checks.pricing.evidence=clip(checks.pricing.evidence + '; examples: ' + [...new Set(priceExamples)].join(', '),300);
    if (availabilityExamples.length) checks.availability.evidence=clip(checks.availability.evidence + '; examples: ' + [...new Set(availabilityExamples)].join(', '),300);
  } else {
    set('structuredData','not_observed',`Product-page signal detected; no parseable Product JSON-LD observed (${invalidJsonLd} invalid blocks).`);
    for (const key of ['specifications','pricing','availability','shipping']) set(key,'unknown','No parseable Product JSON-LD to associate this evidence with an individual item.');
  }
  // A link suggests policy information exists, not that shipping terms are accurate or complete.
  const shippingLink = [...html.matchAll(/<a\b([^>]*)>/gi)].some(m=>/\b(?:shipping|delivery|freight|pickup)\b/i.test(attr(m[1],'href')));
  if (shippingLink && checks.shipping.status !== 'present') {
    checks.shipping.status = 'partial';
    checks.shipping.evidence = clip(checks.shipping.evidence + '; possible shipping/delivery/pickup policy link observed (not validated).',300);
  }
  return { kind: sample.length ? 'product_schema' : 'possible_product_page', products: products.length, checks };
}
function summarizeReadiness(pages, { origin, robotsState, robotsText, parseRobotsRules, robotsAllows }) {
  const candidates = pages.filter(p=>p.ecommerceAi);
  const categories = Object.entries(CHECKS).map(([key, def])=>({ key, ...def, present:0, partial:0, not_observed:0, unknown:0 }));
  const examples = [];
  const crawlerPolicies = CRAWLERS.map(agent=>({agent,allowed:0,blocked:0,unknown:0,rules:robotsState==='available'?parseRobotsRules(robotsText,agent):[]}));
  for (const page of candidates) {
    const evidence = page.ecommerceAi;
    const normalizedUrl = new URL(page.url);
    const path = normalizedUrl.pathname + normalizedUrl.search;
    const comparable = normalizedUrl.origin === origin;
    const noindex = page.issues?.some(i=>i.code==='noindex');
    const blocked = [], unknown = [];
    for (const policy of crawlerPolicies) {
      if (!comparable || !['available','not_found'].includes(robotsState)) { policy.unknown++; unknown.push(policy.agent); }
      else if (robotsAllows(path,policy.rules)) policy.allowed++;
      else { policy.blocked++; blocked.push(policy.agent); }
    }
    evidence.checks.crawlerAccess = {status:blocked.length||noindex?'partial':unknown.length?'unknown':'present',evidence:clip([noindex?'Noindex directive observed.':'No general noindex detected.',blocked.length?'Robots rules disallow '+blocked.join(', ')+'.':'',unknown.length?'Robots policy unverified for '+unknown.join(', ')+'.':'',!blocked.length&&!unknown.length?'No disallow observed for sampled crawler policies.':''].filter(Boolean).join(' '),300)};
    for (const category of categories) {
      const check = evidence.checks[category.key];
      category[check?.status || 'unknown']++;
      if (check?.status !== 'present') examples.push({url:clip(page.url,2048),category:category.key,priority:category.priority,status:check?.status||'unknown',evidence:check?.evidence||'No evidence observed.',recommendation:category.recommendation});
    }
  }
  examples.sort((a,b)=>(a.status==='unknown')-(b.status==='unknown') || (a.priority==='High'?-1:1)-(b.priority==='High'?-1:1));
  return {version:1,pagesAssessed:pages.filter(p=>p.status>=200&&p.status<300).length,productPages:candidates.length,confirmedProductSchemaPages:candidates.filter(p=>p.ecommerceAi.kind==='product_schema').length,possibleProductPages:candidates.filter(p=>p.ecommerceAi.kind==='possible_product_page').length,productEntities:candidates.reduce((n,p)=>n+p.ecommerceAi.products,0),robotsState,crawlerPolicies:crawlerPolicies.map(({rules,...p})=>p),categories,findingsCount:examples.length,findings:examples.slice(0,40),methodology:'Evidence of static HTML and JSON-LD on successfully crawled pages only. Product entities can appear on category pages or as variants. Missing evidence does not prove missing visible content. Robots results are declared policies, not requests made as those bots; they do not establish live access, indexing, AI visibility or shopping-agent recommendations. Verify schema claims against visible prices, stock, specifications and freight terms. Dynamic content, merchant feeds, checkout-derived prices, and actual AI citations are not tested.'};
}
module.exports={evaluateProductPage,summarizeReadiness,CHECKS,CRAWLERS};
