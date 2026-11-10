-- Repair JSON text double-encoded by the external Postgres adapter. Preserve
-- valid documents, malformed strings and intentionally textual settings.
CREATE FUNCTION pg_temp.unwrap_studio_json(input jsonb) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE decoded jsonb := input; next_value jsonb; i integer;
BEGIN
  FOR i IN 1..4 LOOP
    EXIT WHEN jsonb_typeof(decoded) <> 'string';
    BEGIN
      next_value := (decoded #>> '{}')::jsonb;
    EXCEPTION WHEN invalid_text_representation THEN
      RETURN input;
    END;
    decoded := next_value;
  END LOOP;
  RETURN decoded;
END;
$$;

DO $$
DECLARE item record;
BEGIN
  FOR item IN
    SELECT table_name, column_name FROM information_schema.columns
    WHERE table_schema='public' AND udt_name='jsonb'
      AND table_name IN ('accounts','audit_logs','jobs','drafts','content_revisions',
        'assets','publish_attempts','ideas','metric_snapshots','learning_evaluations','reports')
  LOOP
    EXECUTE format('UPDATE %I SET %I=pg_temp.unwrap_studio_json(%I)
      WHERE jsonb_typeof(%I)=''string''
        AND jsonb_typeof(pg_temp.unwrap_studio_json(%I)) IN (''object'',''array'')',
      item.table_name,item.column_name,item.column_name,item.column_name,item.column_name);
  END LOOP;
END;
$$;

UPDATE settings SET value=pg_temp.unwrap_studio_json(value),updated_at=now()
WHERE key IN ('brand','automation') AND jsonb_typeof(value)='string'
  AND jsonb_typeof(pg_temp.unwrap_studio_json(value))='object';
UPDATE settings SET value=pg_temp.unwrap_studio_json(value),updated_at=now()
WHERE key='paused' AND jsonb_typeof(value)='string'
  AND jsonb_typeof(pg_temp.unwrap_studio_json(value))='boolean';
