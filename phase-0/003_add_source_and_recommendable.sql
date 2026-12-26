-- UP
ALTER TABLE books
  ADD COLUMN source text,
  ADD COLUMN is_recommendable boolean NOT NULL DEFAULT false;

-- DOWN
-- ALTER TABLE books DROP COLUMN is_recommendable, DROP COLUMN source;
