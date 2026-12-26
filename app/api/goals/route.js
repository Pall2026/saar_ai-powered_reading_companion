import { NextResponse } from "next/server";
import pg from "pg";
import { cookies } from "next/headers";
import { SESSION_COOKIE_NAME, verifySessionToken } from "../../../phase-2/lib/auth.mjs";

const ALLOWED_UNITS = ["pages", "minutes", "chapter"];

export async function POST(req) {
  let session = null;
  try {
    const store = await cookies();
    session = verifySessionToken(store.get(SESSION_COOKIE_NAME)?.value);
  } catch {
    session = null;
  }
  if (!session?.userId) {
    return NextResponse.json({ error: "Not logged in." }, { status: 401 });
  }

  const { action = "upsert", bookId, goalUnit = "pages", goalTarget = 2, currentPage = null } =
    (await req.json()) ?? {};

  if (!bookId || !ALLOWED_UNITS.includes(goalUnit)) {
    return NextResponse.json({ error: "Valid bookId and goalUnit are required." }, { status: 400 });
  }
  const safeTarget = Math.max(1, Math.min(200, Math.round(Number(goalTarget) || 2)));

  const client = new pg.Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  });
  try {
    await client.connect();
    const visible = await client.query(
      `SELECT id FROM books WHERE id = $1 AND (owner_id IS NULL OR owner_id = $2) LIMIT 1`,
      [bookId, session.userId]
    );
    if (visible.rowCount === 0) {
      return NextResponse.json({ error: "Book not found." }, { status: 404 });
    }

    const completed = action === "complete";
    const skipped = action === "skip";

    const res = await client.query(
      `INSERT INTO daily_goals (user_id, book_id, goal_day_ist, goal_unit, goal_target, completed, skipped)
       VALUES ($1, $2, (now() AT TIME ZONE 'Asia/Kolkata')::date, $3, $4, $5, $6)
       ON CONFLICT (user_id, book_id, goal_day_ist)
       DO UPDATE SET
         goal_unit = EXCLUDED.goal_unit,
         goal_target = EXCLUDED.goal_target,
         completed = CASE WHEN EXCLUDED.completed THEN true ELSE daily_goals.completed END,
         skipped = EXCLUDED.skipped
       RETURNING id, book_id, goal_day_ist, goal_unit, goal_target, completed, skipped`,
      [session.userId, bookId, goalUnit, safeTarget, completed, skipped]
    );

    if (completed) {
      await client.query(
        `INSERT INTO activity_events (user_id, event_type, event_day_ist)
         VALUES ($1, 'read_log', (now() AT TIME ZONE 'Asia/Kolkata')::date)`,
        [session.userId]
      );
      if (Number.isInteger(Number(currentPage)) && Number(currentPage) >= 0) {
        await client.query(
          `UPDATE user_books SET current_page = $1 WHERE user_id = $2 AND book_id = $3`,
          [Number(currentPage), session.userId, bookId]
        );
      }
    }

    return NextResponse.json({ ok: true, goal: res.rows[0] });
  } catch (err) {
    return NextResponse.json({ error: err?.message || "Could not update goal." }, { status: 500 });
  } finally {
    await client.end().catch(() => {});
  }
}
