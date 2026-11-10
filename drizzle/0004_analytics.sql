CREATE TABLE metric_snapshots (
 media_id text NOT NULL REFERENCES published_media(id), checkpoint text NOT NULL,
 metrics jsonb NOT NULL DEFAULT '{}', raw jsonb NOT NULL DEFAULT '{}', unavailable jsonb NOT NULL DEFAULT '{}',
 api_version text NOT NULL, observed_at timestamptz NOT NULL DEFAULT now(), age_hours double precision NOT NULL,
 PRIMARY KEY(media_id,checkpoint)
);
CREATE TABLE learning_evaluations (
 media_id text NOT NULL REFERENCES published_media(id), model_version text NOT NULL,
 checkpoint text NOT NULL, reward double precision, observation jsonb NOT NULL DEFAULT '{}',
 evaluated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(media_id,model_version)
);
CREATE TABLE reports (id text PRIMARY KEY, kind text NOT NULL, body jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
