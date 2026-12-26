-- Migration 011: Per-user editable total_pages for the 8-piece cookie progress.
-- DO NOT run until Pallavi reviews and approves UP/DOWN below.
-- Cookie jar count is derived from existing user_books rows where status = 'completed'.
-- Once-a-day challenge state uses existing daily_goals (user_id, book_id, goal_day_ist).

-- UP
ALTER TABLE user_books
  ADD COLUMN IF NOT EXISTS total_pages integer
  CHECK (total_pages IS NULL OR total_pages > 0);

-- DOWN
ALTER TABLE user_books
  DROP COLUMN IF EXISTS total_pages;
