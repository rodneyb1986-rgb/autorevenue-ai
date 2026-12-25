'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { app, useTestDatabase } = require('../server');
const { scheduledContentReview } = require('../lib/content-studio');

test('Content Studio saves, reviews and deletes records when the workspace exceeds the request limit', async t => {
  const sessions = new Set();
  let persisted;
  let causeWriteFailure = false;
  useTestDatabase({
    async query(sql, parameters = []) {
      if (sql.startsWith('INSERT INTO autorevenue_ai_rate_limits')) return { rows: [{ hit_count: 1 }] };
      if (sql.startsWith('INSERT INTO autorevenue_ai_sessions')) {
        sessions.add(parameters[0]);
        return { rows: [] };
      }
      if (sql.startsWith('SELECT 1 FROM autorevenue_ai_sessions')) {
        return { rowCount: sessions.has(parameters[0]) ? 1 : 0 };
      }
      if (sql.startsWith('SELECT updated_at FROM autorevenue_ai_state')) return { rows: [] };
      if (sql.startsWith('INSERT INTO autorevenue_ai_state')) {
        if (causeWriteFailure) throw new Error('Fixture storage failure');
        persisted = structuredClone(parameters[0]);
        return { rows: [] };
      }
      if (sql.startsWith('INSERT INTO autorevenue_ai_system_logs')) return { rows: [] };
      assert.fail('Unexpected local database query');
    }
  });
  process.env.ADMIN_PASSWORD = 'local-content-studio-test';
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');

  const origin = 'http://127.0.0.1:' + server.address().port;
  const request = (path, method, body, token) => fetch(origin + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const route = '/api/admin/content/actions';
  assert.equal((await request(route, 'POST', { action: 'save-draft' })).status, 401);
  const login = await request('/api/login', 'POST', { password: process.env.ADMIN_PASSWORD });
  assert.equal(login.status, 200);
  const { token } = await login.json();

  const longDraft = { title: 'Fixture', type: 'Blog article', body: 'a'.repeat(10000), status: 'Draft' };
  const legacy = { title: 'Legacy draft without an ID', body: 'Old body', status: 'Draft' };
  const fixtures = Array.from({ length: 95 }, (_, i) => ({ ...longDraft, id: i + 1 }));
  const initial = await request('/api/state', 'PUT', {
    content: [legacy, ...fixtures], campaigns: [{ id: 'campaign-1', name: 'Unrelated campaign' }]
  }, token);
  assert.equal(initial.status, 200);

  const draftAction = draft => ({ action: 'save-draft', requestId: randomUUID(), draft });
  const save = async (action, status = 200) => {
    const response = await request(route, 'POST', action, token);
    const result = await response.json();
    assert.equal(response.status, status, JSON.stringify(result));
    return result;
  };
  await Promise.all(Array.from({ length: 12 }, () => save(draftAction(longDraft))));
  const oversized = await (await request('/api/state', 'GET', undefined, token)).json();
  assert.ok(Buffer.byteLength(JSON.stringify(oversized)) > 1024 * 1024);
  const rejected = await request('/api/state', 'PUT', oversized, token);
  assert.equal(rejected.status, 413);
  assert.match((await rejected.json()).error, /too large/);

  const command = draftAction({ title: 'Mobile edit', type: 'Blog article', body: 'New copy.' });
  causeWriteFailure = true;
  await save(command, 500);
  causeWriteFailure = false;
  assert.ok(persisted.content.every(item => item.id !== command.requestId));
  const [created, retry] = await Promise.all([save(command), save(command)]);
  assert.equal(created.record.id, retry.record.id);
  const requested = await save({ action: 'request-approval', requestId: randomUUID(), target: { id: created.record.id } });
  assert.equal(requested.record.details, 'New copy.');
  assert.equal(requested.record.status, 'Pending');
  const decided = await save({ action: 'approve', target: { id: requested.record.id } });
  assert.equal(decided.record.status, 'Approved');
  await save({ action: 'reject', target: { id: requested.record.id } }, 409);
  await save({ action: 'delete-draft', target: { legacy } });
  await save({ action: 'delete-draft', target: { id: 2 } });
  await save({ action: 'delete-draft', target: { id: 2 } }, 409);

  const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  const oldCampaigns = oversized.campaigns;
  const campaignChange = { changes: { campaigns: {
    expected: digest(oldCampaigns),
    rows: [...oldCampaigns, { id: 'campaign-2', name: 'Small workspace change' }]
  } } };
  assert.equal((await request('/api/state', 'PATCH', campaignChange, token)).status, 200);
  assert.equal((await request('/api/state', 'PATCH', campaignChange, token)).status, 409);
  assert.equal((await request('/api/state', 'PATCH', { changes: { seoAudits: { expected: digest([]), rows: [] } } }, token)).status, 400);
  const reviewQueue = await (await request('/api/admin/content/reviews', 'GET', undefined, token)).json();
  assert.equal(reviewQueue.approvals[0].id, requested.record.id);

  const saved = await (await request('/api/state', 'GET', undefined, token)).json();
  assert.equal(saved.content.length, 107);
  assert.equal(saved.content.filter(item => item.id === created.record.id).length, 1);
  assert.ok(saved.content.some(item => item.id === 1));
  assert.ok(saved.content.every(item => item.id !== 2 && item.title !== legacy.title));
  assert.equal(saved.approvals.find(item => item.id === decided.record.id).status, 'Approved');
  assert.deepEqual(saved.campaigns, [...oldCampaigns, { id: 'campaign-2', name: 'Small workspace change' }]);
  assert.deepEqual(saved, persisted);
});


test('a scheduled Content Creator run prepares an internal approval for its saved drafts', () => {
  const run = {
    id: 'run-123', department: 'content', trigger: 'scheduled', createdAt: '2026-12-25T17:49:00Z',
    output: { title: 'Landing page', summary: 'A first draft for review.', deliverables: [{ title: 'Landing page copy' }] }
  };
  const review = scheduledContentReview(run);
  assert.equal(review.status, 'Pending');
  assert.equal(review.sourceAgentRunId, run.id);
  assert.match(review.details, /Landing page copy/);
  assert.equal(scheduledContentReview({ ...run, trigger: 'manual' }), null);
  assert.equal(scheduledContentReview({ ...run, department: 'revenue' }), null);
  assert.equal(scheduledContentReview(run).id, review.id);
});

test('the durable Content Creator worker saves a review and reuses its result when retried', async t => {
  const env = {
    OPENAI_API_KEY: 'fixture', OPENAI_MODEL: 'fixture', AI_DAILY_BUDGET_USD: '1',
    OPENAI_INPUT_USD_PER_1M: '1', OPENAI_OUTPUT_USD_PER_1M: '1'
  };
  for (const [key, value] of Object.entries(env)) {
    const prior = process.env[key];
    process.env[key] = value;
    t.after(() => { if (prior === undefined) delete process.env[key]; else process.env[key] = prior; });
  }

  let modelCalls = 0;
  let pending = true;
  let saved;
  const original = require('openai');
  const module = require.cache[require.resolve('openai')];
  module.exports = class {
    chat = { completions: { create: async () => {
      modelCalls++;
      return { choices: [{ message: { content: JSON.stringify({
        title: 'Scheduled package', summary: 'Internal work for owner review.',
        deliverables: [{ title: 'Scheduled draft', body: 'Copy to review.' }],
        nextActions: [{ action: 'Review draft', reason: 'Check the evidence.', successMetric: 'Review complete.' }]
      }) } }] };
    } } };
  };
  t.after(() => { module.exports = original; });
  useTestDatabase({
    async query(sql, parameters = []) {
      if (sql.includes('WITH candidate AS')) {
        if (!pending) return { rows: [] };
        pending = false;
        return { rows: [{ id: 'fixture-content-job', job_type: 'department.run',
          payload: { department: 'content', goal: 'Prepare an internal review' }, locked_by: parameters[0] }] };
      }
      if (sql.startsWith('INSERT INTO autorevenue_ai_rate_limits')) return { rows: [{ hit_count: 1 }] };
      if (sql.startsWith('INSERT INTO autorevenue_ai_ai_budget_daily')) return { rows: [{ utc_day: '2026-12-25' }] };
      if (sql.startsWith('UPDATE autorevenue_ai_ai_budget_daily') || sql.includes("SET status='completed'")) return { rowCount: 1 };
      if (sql.startsWith('SELECT updated_at FROM autorevenue_ai_state')) return { rows: [] };
      if (sql.startsWith('INSERT INTO autorevenue_ai_state')) { saved = parameters[0]; return { rows: [] }; }
      assert.fail('Unexpected worker database query');
    }
  });
  const { processDurableJobQueue } = require('../server');
  assert.deepEqual(await processDurableJobQueue(), { processed: 1 });
  const run = saved.agentRuns.find(item => item.jobId === 'fixture-content-job');
  assert.equal(saved.content.find(item => item.sourceAgentRunId === run.id).title, 'Scheduled draft');
  assert.equal(saved.approvals.filter(item => item.sourceAgentRunId === run.id).length, 1);
  assert.equal(saved.approvals.find(item => item.sourceAgentRunId === run.id).status, 'Pending');
  pending = true;
  assert.deepEqual(await processDurableJobQueue(), { processed: 1 });
  assert.equal(modelCalls, 1);
});
