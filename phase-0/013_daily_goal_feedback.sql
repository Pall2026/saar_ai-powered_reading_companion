-- Migration 013: Per-session reading feedback on daily_goals.
-- Approved for dev-b1.
-- session_feedback IS NULL => pending (not yet answered)
-- session_feedback = 'skipped' => explicitly skipped (never treated as comfortable)

-- UP
ALTER TABLE daily_goals
  ADD COLUMN IF NOT EXISTS session_feedback TEXT
    CHECK (session_feedback IS NULL OR session_feedback IN (
      'comfortable',
      'little_difficult',
      'overwhelming',
      'concept_difficulty',
      'skipped'
    )),
  ADD COLUMN IF NOT EXISTS feedback_recorded_at TIMESTAMPTZ;

-- DOWN
-- ALTER TABLE daily_goals
--   DROP COLUMN IF EXISTS feedback_recorded_at,
--   DROP COLUMN IF EXISTS session_feedback;
