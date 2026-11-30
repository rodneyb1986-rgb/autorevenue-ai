'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DAY_MS, DEFAULT_DAILY_LIMIT, MAX_DAILY_LIMIT, parseDailyLimit,
  createDailyBudgetGuard, readDollarBudget, calculateMaximumCost,
  createBudgetedCompletion
} = require('../lib/ai-budget');

const config = {
  dailyLimitUsd: '2.00',
  inputUsdPer1M: '2',
  outputUsdPer1M: '8',
  maxInputChars: 10000,
  maxOutputTokens: 3000
};

test('daily AI limit defaults to a conservative 20 requests', () => {
  assert.equal(parseDailyLimit(undefined), DEFAULT_DAILY_LIMIT);
  assert.equal(parseDailyLimit(''), DEFAULT_DAILY_LIMIT);
});

test('daily AI limit accepts positive integers and caps excessive values', () => {
  assert.equal(parseDailyLimit('7'), 7);
  assert.equal(parseDailyLimit('5000'), MAX_DAILY_LIMIT);
});

test('invalid daily AI limits fall back to the safe default', () => {
  for (const value of ['0', '-1', '1.5', 'not-a-number']) assert.equal(parseDailyLimit(value), DEFAULT_DAILY_LIMIT);
});

test('daily AI guard fails closed when PostgreSQL is unavailable', () => {
  let nextCalled = false;
  const middleware = createDailyBudgetGuard({
    getPool: () => null,
    getLimiter: () => { throw new Error('limiter must not run without persistent storage'); },
    getLimit: () => '10'
  });
  const res = { status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  middleware({}, res, () => { nextCalled = true; });
  assert.equal(res.statusCode, 503);
  assert.match(res.body.error, /DATABASE_URL/);
  assert.equal(nextCalled, false);
});

test('daily AI guard applies one shared persistent 24-hour bucket', () => {
  let captured;
  const middleware = createDailyBudgetGuard({
    getPool: () => ({}),
    getLimiter: (...args) => { captured = args; return (_req, _res, next) => next(); },
    getLimit: () => '12'
  });
  let nextCalled = false;
  middleware({}, {}, () => { nextCalled = true; });
  assert.deepEqual(captured, ['ai-daily-budget', 12, DAY_MS, { shared: true }]);
  assert.equal(nextCalled, true);
});

test('dollar budget configuration fails closed when rates or ceiling are missing', () => {
  assert.throws(() => readDollarBudget({ ...config, dailyLimitUsd: '' }), /not safely configured/);
  assert.throws(() => readDollarBudget({ ...config, inputUsdPer1M: 0 }), /not safely configured/);
});

test('maximum cost reserves a conservative input-character and output-token ceiling', () => {
  const estimate = calculateMaximumCost({
    messages: [{ role: 'user', content: 'hello' }],
    max_completion_tokens: 100
  }, config);
  assert.equal(estimate.inputChars, JSON.stringify([{ role: 'user', content: 'hello' }]).length);
  assert.ok(estimate.maxCostUsd > 0);
});

test('requests exceeding configured input or output bounds are rejected before provider call', () => {
  assert.throws(() => calculateMaximumCost({ messages: [{ content: 'x'.repeat(10001) }], max_completion_tokens: 10 }, config), /AI_MAX_INPUT_CHARS/);
  assert.throws(() => calculateMaximumCost({ messages: [{ content: 'ok' }], max_completion_tokens: 3001 }, config), /AI_MAX_OUTPUT_TOKENS/);
});

test('budgeted completion does not call provider if PostgreSQL is unavailable', async () => {
  let providerCalled = false;
  const budgeted = createBudgetedCompletion({ getPool: () => null, getConfig: () => config });
  await assert.rejects(() => budgeted({ chat: { completions: { create: async () => { providerCalled = true; } } } }, {
    messages: [{ role: 'user', content: 'hi' }], max_completion_tokens: 20
  }), /Persistent PostgreSQL/);
  assert.equal(providerCalled, false);
});

test('budgeted completion refuses a daily reservation when atomic ledger says over budget', async () => {
  const pool = { async query(sql) {
    if (String(sql).includes('INSERT INTO')) return { rowCount: 1, rows: [{ utc_day: '2026-11-29' }] };
    return { rowCount: 0 };
  } };
  let providerCalled = false;
  const budgeted = createBudgetedCompletion({ getPool: () => pool, getConfig: () => config });
  await assert.rejects(() => budgeted({ chat: { completions: { create: async () => { providerCalled = true; } } } }, {
    messages: [{ role: 'user', content: 'hi' }], max_completion_tokens: 20
  }), error => error.code === 'AI_DAILY_BUDGET_EXCEEDED');
  assert.equal(providerCalled, false);
});

test('budgeted completion reserves, settles actual usage, and releases unused headroom', async () => {
  const calls = [];
  const pool = { async query(sql, params) {
    calls.push({ sql: String(sql), params });
    if (String(sql).includes('INSERT INTO')) return { rowCount: 1, rows: [{ utc_day: '2026-11-29' }] };
    return { rowCount: 1, rows: [] };
  } };
  const budgeted = createBudgetedCompletion({ getPool: () => pool, getConfig: () => config });
  const completion = { choices: [{ message: { content: 'ok' } }], usage: { prompt_tokens: 10, completion_tokens: 5 } };
  const client = { chat: { completions: { create: async () => completion } } };
  const result = await budgeted(client, { messages: [{ role: 'user', content: 'hello' }], max_completion_tokens: 100 });
  assert.equal(result, completion);
  assert.equal(calls.length, 3);
  assert.match(calls[1].sql, /reserved_usd = reserved_usd \+ \$1/);
  assert.match(calls[2].sql, /spent_usd = spent_usd \+ \$2/);
  assert.equal(calls[2].params[2], '2026-11-29');
});

test('provider failures release the original daily reservation', async () => {
  const calls = [];
  const pool = { async query(sql, params) {
    calls.push({ sql: String(sql), params });
    if (String(sql).includes('INSERT INTO')) return { rowCount: 1, rows: [{ utc_day: '2026-11-29' }] };
    return { rowCount: 1, rows: [] };
  } };
  const budgeted = createBudgetedCompletion({ getPool: () => pool, getConfig: () => config });
  const client = { chat: { completions: { create: async () => { throw new Error('provider unavailable'); } } } };
  await assert.rejects(() => budgeted(client, { messages: [{ role: 'user', content: 'hello' }], max_completion_tokens: 100 }), /provider unavailable/);
  assert.equal(calls.length, 3);
  assert.equal(calls[2].params[1], 0);
  assert.equal(calls[2].params[2], '2026-11-29');
});
