import { NextResponse } from "next/server";
import pg from "pg";
import { cookies } from "next/headers";
import { buildCoverUrl, SESSION_COOKIE_NAME, verifySessionToken } from "../../../phase-2/lib/auth.mjs";

const ALLOWED_STATUSES = ["reading", "paused", "completed", "abandoned"];

function getClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("Missing DATABASE_URL.");
  return new pg.Client({ connectionString, ssl: { rejectUnauthorized: false } });
}

async function getSessionUser() {
  try {
    const store = await cookies();
    const token = store.get(SESSION_COOKIE_NAME)?.value;
    return verifySessionToken(token);
  } catch {
    return null;
  }
}

export async function GET() {
  const session = await getSessionUser();
  if (!session?.userId) {
    return NextResponse.json({ error: "Not logged in." }, { status: 401 });
  }

  const client = getClient();
  try {
    await client.connect();
    const shelfRes = await client.query(
      `SELECT ub.id AS shelf_id, ub.user_id, ub.book_id, ub.status, ub.current_page,
              ub.started_at, ub.completed_at,
              b.title, b.author, b.language, b.page_count, b.summary, b.content_note, b.cover_id
       FROM user_books ub
       JOIN books b ON b.id = ub.book_id
       WHERE ub.user_id = $1
         AND (b.owner_id IS NULL OR b.owner_id = $1)
       ORDER BY ub.started_at DESC NULLS LAST, b.title ASC`,
      [session.userId]
    );

    const readTodayRes = await client.query(
      `SELECT count(*)::int AS count_today
       FROM activity_events
       WHERE user_id = $1
         AND event_type = 'read_log'
         AND event_day_ist = (now() AT TIME ZONE 'Asia/Kolkata')::date`,
      [session.userId]
    );

    const books = shelfRes.rows.map((r) => ({
      ...r,
      coverUrl: buildCoverUrl(r.cover_id),
    }));

    return NextResponse.json({
      books,
      readToday: (readTodayRes.rows[0]?.count_today ?? 0) > 0,
    });
  } catch (err) {
    return NextResponse.json({ error: err?.message || "Could not load shelf." }, { status: 500 });
  } finally {
    await client.end().catch(() => {});
  }
}

export async function POST(req) {
  const session = await getSessionUser();
  if (!session?.userId) {
    return NextResponse.json({ error: "Not logged in." }, { status: 401 });
  }

  const { bookId, status = "reading" } = (await req.json()) ?? {};
  if (!bookId || !ALLOWED_STATUSES.includes(status)) {
    return NextResponse.json({ error: "Valid bookId and status are required." }, { status: 400 });
  }

  const client = getClient();
  try {
    await client.connect();
    // Ensure book is visible to this user (public or owned by them)
    const visible = await client.query(
      `SELECT id FROM books WHERE id = $1 AND (owner_id IS NULL OR owner_id = $2) LIMIT 1`,
      [bookId, session.userId]
    );
    if (visible.rowCount === 0) {
      return NextResponse.json({ error: "Book not found." }, { status: 404 });
    }

    await client.query(
      `INSERT INTO user_books (user_id, book_id, status, started_at, completed_at)
       VALUES ($1, $2, $3, CASE WHEN $3 = 'reading' THEN now() ELSE NULL END, CASE WHEN $3 = 'completed' THEN now() ELSE NULL END)
       ON CONFLICT (user_id, book_id)
       DO UPDATE SET
         status = EXCLUDED.status,
         started_at = COALESCE(user_books.started_at, EXCLUDED.started_at),
         completed_at = CASE WHEN EXCLUDED.status = 'completed' THEN now() ELSE user_books.completed_at END`,
      [session.userId, bookId, status]
    );

    await client.query(
      `INSERT INTO activity_events (user_id, event_type, event_day_ist)
       VALUES ($1, 'status_change', (now() AT TIME ZONE 'Asia/Kolkata')::date)`,
      [session.userId]
    );

    return NextResponse.json({ ok: true, bookId, status });
  } catch (err) {
    return NextResponse.json({ error: err?.message || "Could not save book." }, { status: 500 });
  } finally {
    await client.end().catch(() => {});
  }
}
