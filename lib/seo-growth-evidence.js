'use strict';

function trimText(value, max) {
  return typeof value === 'string' ? value.slice(0, max) : value;
}

function buildGrowthPlanMessages(system, instructions, source, maxInputChars) {
  if (!Number.isSafeInteger(maxInputChars) || maxInputChars < 1) {
    throw new Error('AI_MAX_INPUT_CHARS must be a positive whole number.');
  }
  const evidence = JSON.parse(JSON.stringify(source));
  for (const key of ['coverageNote', 'projectName']) {
    if (key in evidence) evidence[key] = trimText(evidence[key], 300);
  }
  for (const page of evidence.pages) {
    if ('title' in page) page.title = trimText(page.title, 180);
    if ('description' in page) page.description = trimText(page.description, 300);
    if ('robots' in page) page.robots = trimText(page.robots, 120);
    if (Array.isArray(page.h1)) page.h1 = page.h1.slice(0, 3).map(heading => trimText(heading, 180));
    page.issues = (page.issues || []).slice(0, 5).map(issue => ({
      severity: issue.severity, code: trimText(issue.code, 80), message: trimText(issue.message, 240)
    }));
  }
  evidence.findings = evidence.findings.map(issue => ({
    severity: issue.severity, code: trimText(issue.code, 80), message: trimText(issue.message, 260), url: issue.url
  }));
  const gsc = evidence.integrations.searchConsole;
  const speed = evidence.integrations.pageSpeed;
  for (const integration of [gsc, speed]) {
    for (const key of ['note', 'reason']) {
      if (key in integration) integration[key] = trimText(integration[key], 300);
    }
  }
  if (speed.available) {
    speed.opportunities = (speed.opportunities || []).map(item => ({
      id: trimText(item.id, 80), title: trimText(item.title, 180),
      description: trimText(item.description, 300), displayValue: trimText(item.displayValue, 100)
    }));
  }

  const sections = [
    ['pages', evidence.pages, 15],
    ['findings', evidence.findings, 30],
    ['queryRows', gsc.queryRows, 30],
    ['pageRows', gsc.pageRows, 30],
    ['keywordOpportunities', gsc.keywordOpportunities, 20],
    ['performanceOpportunities', speed.opportunities, 6]
  ].filter(([, items]) => Array.isArray(items)).map(([name, items, max]) => ({
    name, items, max, originalCount: items.length
  }));
  for (const { items, max } of sections) items.splice(max);
  const omitted = {};
  evidence.evidenceCompaction = { omitted };
  const messages = [{ role: 'system', content: system }, { role: 'user', content: '' }];
  const limit = Math.min(maxInputChars, 65000);

  // Match the budget guard's measurement, including escaped evidence and both messages.
  // Reduce lists proportionally to keep crawl and search evidence represented where possible.
  for (;;) {
    for (const { name, items, originalCount } of sections) omitted[name] = originalCount - items.length;
    messages[1].content = instructions + '\n' + JSON.stringify(evidence);
    if (JSON.stringify(messages).length <= limit) return messages;
    const largest = sections.reduce((selected, section) => {
      if (!section.items.length) return selected;
      if (!selected || section.items.length / section.max > selected.items.length / selected.max) return section;
      return selected;
    }, null);
    if (!largest) {
      throw new Error('SEO growth plan context exceeds AI_MAX_INPUT_CHARS even without evidence samples.');
    }
    largest.items.splice(-Math.ceil(largest.items.length / 4));
  }
}

module.exports = { buildGrowthPlanMessages };
