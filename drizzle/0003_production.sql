ALTER TABLE assets ADD COLUMN cache_key text UNIQUE;
ALTER TABLE drafts ADD COLUMN idea_id text UNIQUE REFERENCES ideas(id);
CREATE TABLE telegram_actions (
 id text PRIMARY KEY, draft_id text NOT NULL REFERENCES drafts(id), revision integer NOT NULL,
 hash text NOT NULL, action text NOT NULL, used boolean NOT NULL DEFAULT false,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '7 days'
);
