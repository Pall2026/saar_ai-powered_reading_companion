-- UP
ALTER TABLE ai_usage
  ALTER COLUMN user_id DROP NOT NULL;

ALTER TABLE ai_usage
  ADD COLUMN anon_key text;

CREATE INDEX IF NOT EXISTS ai_usage_anon_day_idx
  ON ai_usage (anon_key, usage_day_ist);

CREATE INDEX IF NOT EXISTS ai_usage_day_idx
  ON ai_usage (usage_day_ist);

-- DOWN
-- NOTE: Setting user_id back to NOT NULL FAILS if anonymous rows (user_id IS NULL) exist.
-- Archive or export those rows first if you need to keep spend history, then run:
-- DELETE FROM ai_usage WHERE user_id IS NULL;
-- DROP INDEX IF EXISTS ai_usage_day_idx;
-- DROP INDEX IF EXISTS ai_usage_anon_day_idx;
-- ALTER TABLE ai_usage DROP COLUMN IF EXISTS anon_key;
-- ALTER TABLE ai_usage ALTER COLUMN user_id SET NOT NULL;
