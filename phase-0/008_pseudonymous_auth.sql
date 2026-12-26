-- UP
-- Pseudonymous username + password auth (no email, no phone required).
ALTER TABLE users
  ALTER COLUMN email DROP NOT NULL;

ALTER TABLE users
  ALTER COLUMN preferred_lang SET DEFAULT 'en';

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS username text;

CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_uidx
  ON users (lower(username))
  WHERE username IS NOT NULL;

-- DOWN
-- DROP INDEX IF EXISTS users_username_lower_uidx;
-- ALTER TABLE users DROP COLUMN IF EXISTS username;
-- (Re-enabling email NOT NULL requires backfilling/removing rows with email IS NULL.)
