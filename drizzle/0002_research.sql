CREATE TABLE ideas (
 id text PRIMARY KEY, topic text NOT NULL, format text NOT NULL, source_pack jsonb NOT NULL DEFAULT '[]',
 brief jsonb NOT NULL, concepts jsonb NOT NULL DEFAULT '[]', state text NOT NULL DEFAULT 'concept_review',
 mock boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE budgets (
 id text PRIMARY KEY DEFAULT 'owner', daily_limit_cents integer NOT NULL DEFAULT 0 CHECK(daily_limit_cents>=0),
 monthly_limit_cents integer NOT NULL DEFAULT 0 CHECK(monthly_limit_cents>=0), post_limit_cents integer NOT NULL DEFAULT 0 CHECK(post_limit_cents>=0),
 day date NOT NULL DEFAULT current_date, month text NOT NULL DEFAULT to_char(current_date,'YYYY-MM'),
 daily_used_cents integer NOT NULL DEFAULT 0, monthly_used_cents integer NOT NULL DEFAULT 0
);
INSERT INTO budgets(id) VALUES ('owner');
CREATE TABLE cost_subjects (id text PRIMARY KEY, used_cents integer NOT NULL DEFAULT 0);
CREATE TABLE cost_events (
 id text PRIMARY KEY, subject_id text NOT NULL, provider text NOT NULL, dedupe_key text NOT NULL UNIQUE,
 reserved_cents integer NOT NULL, actual_cents integer, status text NOT NULL DEFAULT 'reserved',
 day date NOT NULL DEFAULT current_date, month text NOT NULL DEFAULT to_char(current_date,'YYYY-MM'),
 created_at timestamptz NOT NULL DEFAULT now()
);
