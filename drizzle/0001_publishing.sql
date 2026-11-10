CREATE TABLE jobs (
 id text PRIMARY KEY, type text NOT NULL, payload jsonb NOT NULL DEFAULT '{}', dedupe_key text NOT NULL UNIQUE,
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','completed','failed','canceled')),
 due_at timestamptz NOT NULL DEFAULT now(), lease_token text, lease_until timestamptz,
 attempts integer NOT NULL DEFAULT 0, max_attempts integer NOT NULL DEFAULT 3,
 error text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX jobs_due_idx ON jobs(status,due_at);
CREATE TABLE drafts (
 id text PRIMARY KEY, topic text NOT NULL, format text NOT NULL CHECK(format IN ('image','carousel','reel')),
 account_id text REFERENCES accounts(id) ON DELETE SET NULL,
 state text NOT NULL DEFAULT 'final_review', revision integer NOT NULL DEFAULT 1,
 caption text NOT NULL DEFAULT '', manifest jsonb NOT NULL DEFAULT '[]', revision_hash text NOT NULL,
 source_pack jsonb NOT NULL DEFAULT '[]', brief jsonb NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE content_revisions (
 draft_id text NOT NULL REFERENCES drafts(id), revision integer NOT NULL, hash text NOT NULL, caption text NOT NULL,
 manifest jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(draft_id,revision)
);
CREATE TABLE assets (
 id text PRIMARY KEY, object_key text NOT NULL UNIQUE, mime text NOT NULL, bytes bigint NOT NULL,
 checksum text NOT NULL, origin text NOT NULL DEFAULT 'owner_upload', metadata jsonb NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE approvals (
 draft_id text NOT NULL REFERENCES drafts(id), revision integer NOT NULL, revision_hash text NOT NULL,
 actor text NOT NULL DEFAULT 'owner', created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(draft_id,revision)
);
CREATE TABLE scheduled_posts (
 id text PRIMARY KEY, draft_id text NOT NULL REFERENCES drafts(id), revision integer NOT NULL, revision_hash text NOT NULL,
 scheduled_at timestamptz NOT NULL, timezone text NOT NULL DEFAULT 'UTC', allowed_lateness_seconds integer NOT NULL DEFAULT 900,
 status text NOT NULL DEFAULT 'scheduled', updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(draft_id,revision)
);
CREATE TABLE publish_attempts (
 id text PRIMARY KEY, scheduled_id text NOT NULL UNIQUE REFERENCES scheduled_posts(id), state text NOT NULL,
 container_ids jsonb NOT NULL DEFAULT '[]', remote_id text, error text, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE published_media (
 id text PRIMARY KEY, scheduled_id text NOT NULL UNIQUE REFERENCES scheduled_posts(id), draft_id text NOT NULL REFERENCES drafts(id),
 remote_id text, permalink text, simulated boolean NOT NULL DEFAULT false, published_at timestamptz NOT NULL DEFAULT now()
);
