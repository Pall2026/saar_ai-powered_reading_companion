-- UP
ALTER TABLE books
  ADD COLUMN IF NOT EXISTS genres TEXT[] NOT NULL DEFAULT '{}';

CREATE INDEX IF NOT EXISTS books_genres_idx ON books USING gin (genres);

-- DOWN
-- DROP INDEX IF EXISTS books_genres_idx;
-- ALTER TABLE books DROP COLUMN IF EXISTS genres;
