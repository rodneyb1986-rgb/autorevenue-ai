'use strict';

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_DAILY_LIMIT = 20;
const MAX_DAILY_LIMIT = 1000;

function parseDailyLimit(value) {
  if (value === undefined || value === null || value === '') return DEFAULT_DAILY_LIMIT;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) return DEFAULT_DAILY_LIMIT;
  return Math.min(parsed, MAX_DAILY_LIMIT);
}

function positiveRate(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function readDollarBudget(config = {}) {
  const dailyLimitUsd = positiveRate(config.dailyLimitUsd);
  const inputUsdPer1M = positiveRate(config.inputUsdPer1M);
  const outputUsdPer1M = positiveRate(config.outputUsdPer1M);
  const maxInputChars = Number(config.maxInputChars ?? 30000);
  const maxOutputTokens = Number(config.maxOutputTokens ?? 5000);
  if (!dailyLimitUsd || !inputUsdPer1M || !outputUsdPer1M ||
      !Number.isSafeInteger(maxInputChars) || maxInputChars < 1 ||
      !Number.isSafeInteger(maxOutputTokens) || maxOutputTokens < 1) {
    throw new Error('AI dollar budget is not safely configured. Set AI_DAILY_BUDGET_USD, OPENAI_INPUT_USD_PER_1M, OPENAI_OUTPUT_USD_PER_1M, and valid AI_MAX_INPUT_CHARS / AI_MAX_OUTPUT_TOKENS.');
  }
  return { dailyLimitUsd, inputUsdPer1M, outputUsdPer1M, maxInputChars, maxOutputTokens };
}

// Treat every input character as a token for a conservative upper bound.
// Output is bounded by the explicit max_completion_tokens sent to the provider.
function calculateMaximumCost(args, config) {
  const cfg = readDollarBudget(config);
  if (!args || !Array.isArray(args.messages)) throw new Error('AI request must contain a messages array.');
  if (!Number.isSafeInteger(args.max_completion_tokens) || args.max_completion_tokens < 1 ||
      args.max_completion_tokens > cfg.maxOutputTokens) {
    throw new Error('AI request output-token limit is missing or exceeds AI_MAX_OUTPUT_TOKENS.');
  }
  const inputChars = JSON.stringify(args.messages).length;
  if (inputChars > cfg.maxInputChars) throw new Error('AI request exceeds AI_MAX_INPUT_CHARS.');
  const maxCostUsd = (inputChars * cfg.inputUsdPer1M + args.max_completion_tokens * cfg.outputUsdPer1M) / 1_000_000;
  return { inputChars, maxCostUsd: Number(maxCostUsd.toFixed(8)), config: cfg };
}

async function reserveDailyBudget(pool, amountUsd, dailyLimitUsd) {
  if (!pool || typeof pool.query !== 'function') throw new Error('Persistent PostgreSQL storage is required for AI dollar-budget enforcement.');
  const amount = Number(amountUsd.toFixed(8));
  const dayResult = await pool.query(
    `INSERT INTO autorevenue_ai_ai_budget_daily (utc_day, spent_usd, reserved_usd)
     VALUES ((now() AT TIME ZONE 'UTC')::date, 0, 0)
     ON CONFLICT (utc_day) DO UPDATE SET updated_at = autorevenue_ai_ai_budget_daily.updated_at
     RETURNING utc_day`
  );
  const day = dayResult.rows?.[0]?.utc_day;
  if (!day) throw new Error('Could not establish the UTC AI budget day.');
  const reserved = await pool.query(
    `UPDATE autorevenue_ai_ai_budget_daily
       SET reserved_usd = reserved_usd + $1, updated_at = now()
     WHERE utc_day = $3
       AND spent_usd + reserved_usd + $1 <= $2
     RETURNING reserved_usd`,
    [amount, dailyLimitUsd, day]
  );
  return reserved.rowCount === 1 ? { day, amount } : null;
}

async function settleDailyBudget(pool, reservedUsd, actualUsd, day) {
  const actual = Number(actualUsd.toFixed(8));
  await pool.query(
    `UPDATE autorevenue_ai_ai_budget_daily
       SET reserved_usd = GREATEST(0, reserved_usd - $1),
           spent_usd = spent_usd + $2,
           updated_at = now()
     WHERE utc_day = $3`,
    [Number(reservedUsd.toFixed(8)), actual, day]
  );
}

function createBudgetedCompletion({ getPool, getConfig, onUsage }) {
  if (typeof getPool !== 'function' || typeof getConfig !== 'function') {
    throw new TypeError('Budgeted completion requires pool and config providers.');
  }
  return async function budgetedCompletion(client, args, purpose = 'AI request') {
    const pool = getPool();
    const estimate = calculateMaximumCost(args, getConfig());
    const reservation = await reserveDailyBudget(pool, estimate.maxCostUsd, estimate.config.dailyLimitUsd);
    if (!reservation) {
      const error = new Error('Daily AI dollar budget reached. AI requests are paused until the UTC day resets or the owner raises the approved budget.');
      error.code = 'AI_DAILY_BUDGET_EXCEEDED';
      throw error;
    }
    let settled = false;
    try {
      const completion = await client.chat.completions.create(args);
      const usage = completion?.usage || {};
      const actualUsd = ((Math.max(0, Number(usage.prompt_tokens) || 0) * estimate.config.inputUsdPer1M) +
        (Math.max(0, Number(usage.completion_tokens) || 0) * estimate.config.outputUsdPer1M)) / 1_000_000;
      await settleDailyBudget(pool, reservation.amount, actualUsd, reservation.day);
      settled = true;
      if (typeof onUsage === 'function') await onUsage(completion, purpose, actualUsd);
      return completion;
    } finally {
      if (!settled) {
        // Release a reservation on provider failure. If settlement itself fails, leaving
        // the reservation in place is intentionally conservative and fails closed.
        await settleDailyBudget(pool, reservation.amount, 0, reservation.day).catch(() => {});
      }
    }
  };
}

function createDailyBudgetGuard({ getPool, getLimiter, getLimit }) {
  if (typeof getPool !== 'function' || typeof getLimiter !== 'function') {
    throw new TypeError('Daily AI budget guard requires pool and limiter providers.');
  }
  return function aiDailyBudget(req, res, next) {
    if (!getPool()) {
      return res.status(503).json({
        error: 'AI requests are paused because persistent PostgreSQL storage is unavailable. Configure DATABASE_URL to enable the daily AI usage limit safely.'
      });
    }
    const maxRequests = parseDailyLimit(typeof getLimit === 'function' ? getLimit() : undefined);
    return getLimiter('ai-daily-budget', maxRequests, DAY_MS, { shared: true })(req, res, next);
  };
}

module.exports = {
  DAY_MS, DEFAULT_DAILY_LIMIT, MAX_DAILY_LIMIT, parseDailyLimit,
  createDailyBudgetGuard, readDollarBudget, calculateMaximumCost,
  reserveDailyBudget, settleDailyBudget, createBudgetedCompletion
};
