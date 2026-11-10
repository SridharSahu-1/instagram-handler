CREATE TABLE accounts (
  id text PRIMARY KEY, username text NOT NULL, mode text NOT NULL CHECK(mode IN ('mock','live')),
  scopes jsonb NOT NULL DEFAULT '[]', capabilities jsonb NOT NULL DEFAULT '{}',
  token_encrypted text, token_issued_at timestamptz, token_expires_at timestamptz,
  state text NOT NULL DEFAULT 'connected', updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE settings (key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE audit_logs (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, action text NOT NULL, detail jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE login_attempts (key text PRIMARY KEY, attempts integer NOT NULL DEFAULT 0, reset_at timestamptz NOT NULL);
CREATE TABLE oauth_states (state_hash text PRIMARY KEY, expires_at timestamptz NOT NULL);
