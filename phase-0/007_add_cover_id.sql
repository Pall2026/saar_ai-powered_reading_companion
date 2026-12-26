-- UP
ALTER TABLE books
  ADD COLUMN IF NOT EXISTS cover_id bigint;

-- DOWN
-- ALTER TABLE books DROP COLUMN IF EXISTS cover_id;
