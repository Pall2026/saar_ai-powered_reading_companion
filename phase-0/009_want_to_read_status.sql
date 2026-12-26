-- UP
ALTER TABLE user_books
  DROP CONSTRAINT IF EXISTS user_books_status_check;

ALTER TABLE user_books
  ADD CONSTRAINT user_books_status_check
  CHECK (status IN ('want_to_read', 'reading', 'paused', 'completed', 'abandoned'));

-- DOWN
-- DELETE FROM user_books WHERE status = 'want_to_read';
-- ALTER TABLE user_books DROP CONSTRAINT IF EXISTS user_books_status_check;
-- ALTER TABLE user_books ADD CONSTRAINT user_books_status_check
--   CHECK (status IN ('reading', 'paused', 'completed', 'abandoned'));
