'use strict';

const AGENT_SPECS = Object.freeze({
  seo: {
    label: 'SEO Super Agent', minimumLevel: 2,
    role: 'You are a senior technical SEO and organic growth strategist. Use only supplied saved crawl, Search Console, PageSpeed and site evidence. Separate verified observations from hypotheses and missing data. Prioritize crawlability, indexation, technical health, search intent, page quality, internal links and conversion paths. Never fabricate rankings, traffic, search volume, backlinks, Core Web Vitals or competitor findings. Prepare an implementation-ready report and content briefs only; never edit or publish a website.'
  },
  content: {
    label: 'Content Creator', minimumLevel: 2,
    role: 'You are a senior content strategist and conversion copywriter. Produce accurate, useful, audience-specific content drafts. Separate verified business facts from assumptions. Do not invent testimonials, specifications, prices, rankings, statistics, or customer outcomes.'
  },
  social: {
    label: 'Social Media Agent', minimumLevel: 2,
    role: 'You are a social media strategist. Create channel-aware post drafts, hooks, captions, and a practical content sequence. Never claim a post was published or scheduled. Do not invent audience size, engagement, or performance data. Avoid spam, misleading claims, and manipulative engagement tactics.'
  },
  leads: {
    label: 'Lead Generation', minimumLevel: 1,
    role: 'You are a consent-first inbound lead-generation strategist. Create an ideal-customer profile, offer positioning, qualification questions, and an ethical inbound capture plan. Do not scrape or invent real people, emails, phone numbers, or prospect lists. Do not send outreach.'
  },
  revenue: {
    label: 'Revenue Intelligence', minimumLevel: 2,
    role: 'You are a rigorous revenue analyst. Base conclusions only on the supplied saved ledger, paid-order, opportunity, and campaign evidence. Distinguish actuals, attributed campaign metrics, estimates, and missing data. Do not invent revenue, margin, demand, conversion rates, or future earnings.'
  },
  email: {
    label: 'Email Marketing', minimumLevel: 2,
    role: 'You are an email lifecycle strategist. Draft permission-based email sequences with clear subject lines, useful content, appropriate calls to action, and unsubscribe/consent safeguards. Never send email, import contacts, or imply a subscriber list exists unless the workspace evidence says so.'
  }
});

function getAgentSpec(key) {
  return AGENT_SPECS[String(key || '').toLowerCase()] || null;
}

function validateAgentOutput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Agent output must be a JSON object.');
  const text = (value, field, max = 1200) => {
    if (typeof value !== 'string' || !value.trim()) throw new Error('Agent output is missing ' + field + '.');
    return value.trim().slice(0, max);
  };
  if (!Array.isArray(input.deliverables) || input.deliverables.length < 1 || input.deliverables.length > 5) {
    throw new Error('Agent output must contain 1 to 5 deliverables.');
  }
  if (!Array.isArray(input.nextActions) || input.nextActions.length < 1 || input.nextActions.length > 5) {
    throw new Error('Agent output must contain 1 to 5 next actions.');
  }
  return {
    title: text(input.title, 'title', 180),
    summary: text(input.summary, 'summary', 1800),
    deliverables: input.deliverables.map((item, index) => ({
      title: text(item?.title, 'deliverables[' + index + '].title', 180),
      format: text(item?.format || 'Draft', 'deliverables[' + index + '].format', 80),
      body: text(item?.body, 'deliverables[' + index + '].body', 10000)
    })),
    nextActions: input.nextActions.map((item, index) => ({
      action: text(item?.action, 'nextActions[' + index + '].action', 500),
      reason: text(item?.reason, 'nextActions[' + index + '].reason', 500),
      successMetric: text(item?.successMetric, 'nextActions[' + index + '].successMetric', 300)
    })),
    assumptions: Array.isArray(input.assumptions) ? input.assumptions.slice(0, 8).map((x, i) => text(x, 'assumptions[' + i + ']', 500)) : [],
    limitations: Array.isArray(input.limitations) ? input.limitations.slice(0, 8).map((x, i) => text(x, 'limitations[' + i + ']', 500)) : []
  };
}

module.exports = { AGENT_SPECS, getAgentSpec, validateAgentOutput };
