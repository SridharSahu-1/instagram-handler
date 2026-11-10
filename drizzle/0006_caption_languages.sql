UPDATE settings SET value=value||'{"captionLanguage":"Mixed","subtitleLanguage":"Mixed"}'::jsonb,updated_at=now()
WHERE key='brand';
