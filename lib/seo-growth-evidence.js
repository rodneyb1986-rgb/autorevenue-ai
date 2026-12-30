'use strict';

function compactGrowthEvidence(input, maxChars = 65000) {
  const evidence = JSON.parse(JSON.stringify(input || {}));
  const originalCounts = {
    pages: evidence.pages?.length || 0,
    findings: evidence.findings?.length || 0,
    queryRows: evidence.integrations?.searchConsole?.queryRows?.length || 0,
    pageRows: evidence.integrations?.searchConsole?.pageRows?.length || 0,
    keywordOpportunities: evidence.integrations?.searchConsole?.keywordOpportunities?.length || 0
  };
  const stringify = () => JSON.stringify(evidence);
  const trimText = (value, max) => typeof value === 'string' ? value.slice(0, max) : value;
  for (const page of evidence.pages || []) {
    page.title = trimText(page.title, 180);
    page.description = trimText(page.description, 300);
    page.canonical = trimText(page.canonical, 300);
    page.robots = trimText(page.robots, 120);
    page.issues = (page.issues || []).slice(0, 5).map(item => ({ severity:item.severity, code:trimText(item.code,80), message:trimText(item.message,240) }));
  }
  evidence.findings = (evidence.findings || []).slice(0, 30).map(item => ({severity:item.severity,code:trimText(item.code,80),message:trimText(item.message,260),url:trimText(item.url,500)}));
  const gsc = evidence.integrations?.searchConsole;
  if (gsc?.available) {
    gsc.queryRows = (gsc.queryRows || []).slice(0, 30);
    gsc.pageRows = (gsc.pageRows || []).slice(0, 30);
    gsc.keywordOpportunities = (gsc.keywordOpportunities || []).slice(0, 20);
    gsc.note = trimText(gsc.note, 300);
  }
  const speed = evidence.integrations?.pageSpeed;
  if (speed?.available) {
    speed.opportunities = (speed.opportunities || []).slice(0, 6).map(x => ({id:trimText(x.id,80),title:trimText(x.title,180),description:trimText(x.description,300),displayValue:trimText(x.displayValue,100)}));
    speed.note = trimText(speed.note, 300);
  }
  const trimArrays = ['findings'];
  // Reserve room for the compaction metadata added after trimming.
  const contentLimit = Math.max(0, maxChars - 500);
  while (stringify().length > contentLimit) {
    const before = stringify().length;
    if (evidence.findings?.length > 8) evidence.findings.splice(-Math.max(1, Math.ceil(evidence.findings.length / 4)));
    else if (evidence.pages?.length > 5) evidence.pages.splice(-Math.max(1, Math.ceil(evidence.pages.length / 4)));
    else if (evidence.integrations?.searchConsole?.queryRows?.length > 8) evidence.integrations.searchConsole.queryRows.splice(-Math.max(1, Math.ceil(evidence.integrations.searchConsole.queryRows.length / 4)));
    else if (evidence.integrations?.searchConsole?.pageRows?.length > 8) evidence.integrations.searchConsole.pageRows.splice(-Math.max(1, Math.ceil(evidence.integrations.searchConsole.pageRows.length / 4)));
    else if (evidence.integrations?.searchConsole?.keywordOpportunities?.length > 5) evidence.integrations.searchConsole.keywordOpportunities.splice(-Math.max(1, Math.ceil(evidence.integrations.searchConsole.keywordOpportunities.length / 4)));
    else if (evidence.pages?.some(p => p.issues?.length)) evidence.pages.forEach(p => { p.issues = (p.issues || []).slice(0, 1); });
    else if (evidence.pages?.some(p => p.description?.length > 80)) evidence.pages.forEach(p => { p.description = trimText(p.description, 80); });
    else if (evidence.findings?.some(x => x.message?.length > 100)) evidence.findings.forEach(x => { x.message = trimText(x.message, 100); });
    else break;
    if (stringify().length >= before) break;
  }
  if (stringify().length > maxChars) throw new Error('SEO audit evidence is too large to safely prepare for AI planning. Reduce the audit scope and retry.');
  evidence.evidenceCompaction = {
    maxChars, serializedChars: stringify().length,
    omitted: {
      pages: originalCounts.pages - (evidence.pages?.length || 0),
      findings: originalCounts.findings - (evidence.findings?.length || 0),
      queryRows: originalCounts.queryRows - (gsc?.queryRows?.length || 0),
      pageRows: originalCounts.pageRows - (gsc?.pageRows?.length || 0),
      keywordOpportunities: originalCounts.keywordOpportunities - (gsc?.keywordOpportunities?.length || 0)
    }
  };
  return evidence;
}

module.exports = { compactGrowthEvidence };
