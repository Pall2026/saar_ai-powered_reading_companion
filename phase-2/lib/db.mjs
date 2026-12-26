/**
 * Database query helpers for Neon Postgres.
 * Enforce owner_id isolation on EVERY books query so user-added rows never leak.
 */

export const BOOKS_VISIBLE_TO_USER_SQL = `
  SELECT id, owner_id, isbn10, title, author, language, page_count, format, summary
  FROM books
  WHERE owner_id IS NULL OR owner_id = $1
  ORDER BY title ASC
  LIMIT $2;
`;

export const INSERT_ACTIVITY_EVENT_SQL = `
  INSERT INTO activity_events (user_id, event_type, event_day_ist)
  VALUES ($1, $2, (now() AT TIME ZONE 'Asia/Kolkata')::date)
  RETURNING id, event_day_ist;
`;
