-- Migration 012: Add setting (place and way of life) to books.
-- DO NOT run until Pallavi reviews and approves UP/DOWN below.

-- UP
ALTER TABLE books
  ADD COLUMN IF NOT EXISTS setting text;

-- DOWN
ALTER TABLE books
  DROP COLUMN IF EXISTS setting;
