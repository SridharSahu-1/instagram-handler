ALTER TABLE accounts ADD COLUMN provider text NOT NULL DEFAULT 'instagram' CHECK(provider IN ('instagram','buffer'));
ALTER TABLE published_media ADD COLUMN provider text NOT NULL DEFAULT 'instagram' CHECK(provider IN ('instagram','buffer'));
CREATE TABLE buffer_submissions (
 scheduled_id text PRIMARY KEY REFERENCES scheduled_posts(id),
 channel_id text NOT NULL, post_id text UNIQUE,
 state text NOT NULL CHECK(state IN ('submitting','accepted','sent','failed','unknown')),
 revision_hash text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
