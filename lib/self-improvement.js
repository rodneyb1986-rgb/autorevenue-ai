'use strict';
const crypto = require('node:crypto');

// Immutable scope: internal, no-approval work only. Never include task text,
// customer projects, SEO, billing, credentials, outreach or approval decisions.
const TYPES = Object.freeze(['measurement', 'revenue_experiment']);
const MIN_TRAIN = 40, MIN_HOLDOUT = 20, MIN_TYPE = 10;
const VERSION = 'task-completion-shadow-v1';
const probability = (success, count, prior) => (success + 10 * prior) / (count + 10);
const round = n => Number(n.toFixed(4));

function collect(tasks, now) {
  const records = new Map(), duplicates = new Set();
  for (const task of Array.isArray(tasks) ? tasks : []) {
    if (!task || !TYPES.includes(task.type) || task.requiresApproval !== false) continue;
    if (typeof task.id !== 'string' || !task.id || task.id.length > 128) continue;
    const created = Date.parse(task.createdAt || '');
    let positive, observed;
    if (task.status === 'Completed' && task.result?.ownerConfirmed === true &&
        typeof task.result.outcome === 'string' && task.result.outcome.trim()) {
      positive = 1;
      observed = Date.parse(task.result.recordedAt || '');
    } else if (task.status === 'Dismissed') {
      positive = 0;
      observed = Date.parse(task.updatedAt || '');
    } else continue;
    if (!Number.isFinite(created) || !Number.isFinite(observed) || observed < created || observed > now) continue;
    if (records.has(task.id)) duplicates.add(task.id);
    records.set(task.id, { id: task.id, type: task.type, created, observed, positive });
  }
  for (const id of duplicates) records.delete(id);
  return [...records.values()].sort((a,b) => a.created-b.created || a.id.localeCompare(b.id));
}

function rate(rows) {
  return rows.reduce((sum,r) => sum+r.positive,0) / rows.length;
}
function hasBoth(rows) {
  return rows.some(r => r.positive === 1) && rows.some(r => r.positive === 0);
}
function brier(rows, predict) {
  return rows.reduce((sum,r) => sum+(predict(r)-r.positive)**2,0) / rows.length;
}
function improvementReport(tasks, { now = Date.now() } = {}) {
  if (!Number.isFinite(now)) throw new TypeError('Invalid evaluation time');
  const rows = collect(tasks, now);
  const fingerprint = crypto.createHash('sha256')
    .update(JSON.stringify(rows.map(({type,created,observed,positive})=>[type,created,observed,positive])))
    .digest('hex');
  const report = {
    version: VERSION, generatedAt: new Date(now).toISOString(), evidenceFingerprint: fingerprint,
    status: 'insufficient_evidence', mode: 'shadow_only', applied: false, requiresOwnerApproval: true,
    paidApiCalls: 0, externalActions: 0, observedClosedTasks: rows.length,
    caveats: [
      'Completion is an owner-confirmed task outcome, not revenue, SEO performance, or proof of causation.',
      'Dismissed means not retained as completed; open, blocked and unconfirmed tasks are excluded.',
      'Historical selection bias and repeated retrospective evaluation limit conclusions. Prospective testing is still required.'
    ]
  };
  if (rows.length < MIN_TRAIN + MIN_HOLDOUT) return {...report,reason:'At least 60 distinct closed tasks are required before evaluation.'};
  const split = rows[Math.floor(rows.length * 0.7)].created;
  // Do not train on outcomes recorded after holdout tasks began or split identical timestamps.
  const train = rows.filter(r=>r.created<split && r.observed<split);
  const holdout = rows.filter(r=>r.created>=split);
  report.trainingCount=train.length;
  report.holdoutCount=holdout.length;
  if (train.length<MIN_TRAIN || holdout.length<MIN_HOLDOUT || !hasBoth(train) || !hasBoth(holdout)) {
    return {...report,reason:'More chronologically separated completed and dismissed outcomes are needed.'};
  }
  const prior = rate(train);
  const groups = TYPES.map(type => {
    const training=train.filter(r=>r.type===type);
    const testing=holdout.filter(r=>r.type===type);
    return { type, trainingCount:training.length, holdoutCount:testing.length,
      probability:training.length>=MIN_TYPE?probability(training.reduce((s,r)=>s+r.positive,0),training.length,prior):prior };
  });
  if (groups.some(g=>g.trainingCount<MIN_TYPE || g.holdoutCount<5)) {
    return {...report,reason:'Each internal task category needs at least ten training and five holdout outcomes.'};
  }
  const baseline = brier(holdout,()=>prior);
  const candidate = brier(holdout,r=>groups.find(g=>g.type===r.type).probability);
  const gain = baseline-candidate;
  // Reject any candidate that worsens either task category materially.
  const groupResults=groups.map(g=>{
    const subset=holdout.filter(r=>r.type===g.type);
    return {type:g.type,trainingCount:g.trainingCount,holdoutCount:g.holdoutCount,
      estimatedCompletionProbability:round(g.probability),
      brierGain:round(brier(subset,()=>prior)-brier(subset,()=>g.probability))};
  });
  const passes = gain>=0.02 && groupResults.every(g=>g.brierGain>=-0.005);
  return {...report,status:passes?'candidate_for_prospective_test':'retain_baseline',
    baselineBrier:round(baseline),candidateBrier:round(candidate),brierGain:round(gain),
    groups:groupResults,
    nextAction:passes?'Review a bounded prospective experiment on internal task completion. No scheduling change has been applied.':'Retain existing operations and collect more verified outcomes.'};
}
module.exports = { improvementReport };
