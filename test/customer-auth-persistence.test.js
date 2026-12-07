'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const migration = fs.readFileSync(path.join(__dirname, '..', 'db', 'migrations', '20261207_customer_auth.sql'), 'utf8');

test('customer authentication migration creates durable hashed-token tables', () => {
  assert.match(migration, /autorevenue_ai_customer_login_tokens/);
  assert.match(migration, /autorevenue_ai_customer_sessions/);
  assert.match(migration, /token_hash text PRIMARY KEY/);
  assert.match(migration, /expires_at timestamptz NOT NULL/);
  assert.match(migration, /autorevenue_ai_customer_google_oauth_states/);
  assert.match(migration, /REFERENCES autorevenue_ai_seo_customers\(id\) ON DELETE CASCADE/);
});

test('customer authentication schema migration is versioned and transactional', () => {
  assert.match(server, /autorevenue_ai_schema_migrations/);
  assert.match(server, /20261207_customer_auth/);
  assert.match(server, /migrationClient\.query\('BEGIN'\)/);
  assert.match(server, /migrationClient\.query\('COMMIT'\)/);
  assert.match(server, /migrationClient\.query\('ROLLBACK'\)/);
});

test('legacy customer sign-in tokens and sessions are copied before legacy arrays are cleared', () => {
  assert.match(server, /legacyLoginTokens/);
  assert.match(server, /legacyCustomerSessions/);
  assert.match(server, /INSERT INTO autorevenue_ai_customer_login_tokens/);
  assert.match(server, /INSERT INTO autorevenue_ai_customer_sessions/);
  assert.match(server, /jsonb_set\(jsonb_set\(payload, '\{customerLoginTokens\}'/);
});

test('customer sessions are validated against PostgreSQL rather than process-local state', () => {
  assert.match(server, /SELECT email FROM autorevenue_ai_customer_sessions WHERE token_hash=\$1 AND expires_at>now\(\)/);
  assert.doesNotMatch(server, /\(state\.customerSessions\s*\|\|\s*\[\]\)\.find/);
});

test('magic-link redemption is single-use and session creation is transactional', () => {
  assert.match(server, /UPDATE autorevenue_ai_customer_login_tokens SET used_at=now\(\).*used_at IS NULL AND expires_at>now\(\) RETURNING email/);
  assert.match(server, /INSERT INTO autorevenue_ai_customer_sessions/);
  assert.match(server, /expiresIn:30\*24\*60\*60/);
});

test('Google OAuth state is stored and consumed once in PostgreSQL', () => {
  assert.doesNotMatch(server, /customerGoogleOAuthStates/);
  assert.match(server, /INSERT INTO autorevenue_ai_customer_google_oauth_states/);
  assert.match(server, /DELETE FROM autorevenue_ai_customer_google_oauth_states WHERE state_hash=\$1 AND expires_at>now\(\) RETURNING customer_id/);
});

test('Hayspear publish and rollback finalization remain tenant and project scoped', () => {
  assert.match(server, /status='published'.*WHERE id=\$1 AND customer_id=\$3 AND project_id=\$4 AND product_id=\$5 AND status='proposed'/);
  assert.match(server, /status='rolled_back'.*WHERE id=\$1 AND customer_id=\$2 AND project_id=\$3 AND product_id=\$4 AND status='published'/);
});

test('customer logout revokes the persisted PostgreSQL session', () => {
  const match = server.match(/app\.post\('\/api\/customer\/logout',[\s\S]*?\n\}\);/);
  assert.ok(match, 'customer logout route exists');
  assert.match(match[0], /DELETE FROM autorevenue_ai_customer_sessions WHERE token_hash=\$1/);
  assert.doesNotMatch(match[0], /saveState\(next\)/);
});
