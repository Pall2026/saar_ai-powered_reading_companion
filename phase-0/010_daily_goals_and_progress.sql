-- UP
ALTER TABLE user_books
  ADD COLUMN IF NOT EXISTS stopping_spot text,
  ADD COLUMN IF NOT EXISTS finish_feeling text;

CREATE TABLE IF NOT EXISTS daily_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  book_id UUID NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  goal_day_ist DATE NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Kolkata')::date),
  goal_unit TEXT NOT NULL CHECK (goal_unit IN ('pages', 'minutes', 'chapter')),
  goal_target INT NOT NULL CHECK (goal_target > 0),
  completed BOOLEAN NOT NULL DEFAULT false,
  skipped BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, book_id, goal_day_ist)
);

CREATE INDEX IF NOT EXISTS daily_goals_user_day_idx
  ON daily_goals (user_id, goal_day_ist DESC);

-- DOWN
-- DROP INDEX IF EXISTS daily_goals_user_day_idx;
-- DROP TABLE IF EXISTS daily_goals;
-- ALTER TABLE user_books DROP COLUMN IF EXISTS finish_feeling, DROP COLUMN IF EXISTS stopping_spot;
