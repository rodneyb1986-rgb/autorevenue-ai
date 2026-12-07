CREATE TABLE IF NOT EXISTS autorevenue_ai_customer_login_tokens (
  token_hash text PRIMARY KEY CHECK (length(token_hash) = 64),
  email text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  used_at timestamptz
);
CREATE INDEX IF NOT EXISTS autorevenue_ai_customer_login_tokens_expiry_idx
  ON autorevenue_ai_customer_login_tokens (expires_at);

CREATE TABLE IF NOT EXISTS autorevenue_ai_customer_sessions (
  token_hash text PRIMARY KEY CHECK (length(token_hash) = 64),
  email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS autorevenue_ai_customer_sessions_email_expiry_idx
  ON autorevenue_ai_customer_sessions (email, expires_at);

CREATE TABLE IF NOT EXISTS autorevenue_ai_customer_google_oauth_states (
  state_hash text PRIMARY KEY CHECK (length(state_hash) = 64),
  customer_id uuid NOT NULL REFERENCES autorevenue_ai_seo_customers(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS autorevenue_ai_customer_google_oauth_states_expiry_idx
  ON autorevenue_ai_customer_google_oauth_states (expires_at);
