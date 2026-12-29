import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { queryWithRetry } from "../../../phase-2/lib/pg_pool.mjs";
import { SESSION_COOKIE_NAME, verifySessionToken } from "../../../phase-2/lib/auth.mjs";
import { isValidSessionFeedback } from "../../../phase-2/lib/goals.mjs";

const ALLOWED_UNITS = ["pages", "minutes", "chapter"];
const IST_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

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

  const {
    action = "upsert",
    bookId,
    goalUnit = "pages",
    goalTarget = 2,
    currentPage = null,
    sessionFeedback = null,
    goalDayIst = null,
  } = (await req.json()) ?? {};

  if (!bookId) {
    return NextResponse.json({ error: "Valid bookId is required." }, { status: 400 });
  }

  if (action === "feedback") {
    if (!isValidSessionFeedback(sessionFeedback)) {
      return NextResponse.json({ error: "Valid sessionFeedback is required." }, { status: 400 });
    }
    const targetDay = typeof goalDayIst === "string" && IST_DATE_RE.test(goalDayIst) ? goalDayIst : null;
    try {
      const client = { query: queryWithRetry };
      const visible = await client.query(
        `SELECT id FROM books WHERE id = $1 AND (owner_id IS NULL OR owner_id = $2) LIMIT 1`,
        [bookId, session.userId]
      );
      if (visible.rowCount === 0) {
        return NextResponse.json({ error: "Book not found." }, { status: 404 });
      }
      const res = await client.query(
        `UPDATE daily_goals
         SET session_feedback = $3,
             feedback_recorded_at = now()
         WHERE user_id = $1
           AND book_id = $2
           AND goal_day_ist = COALESCE($4::date, (now() AT TIME ZONE 'Asia/Kolkata')::date)
         RETURNING id, book_id, goal_day_ist::text AS goal_day_ist, goal_unit, goal_target, completed, skipped, session_feedback, feedback_recorded_at`,
        [session.userId, bookId, sessionFeedback, targetDay]
      );
      if (res.rowCount === 0) {
        return NextResponse.json({ error: "Reading session not found for that day." }, { status: 404 });
      }
      return NextResponse.json({ ok: true, goal: res.rows[0] });
    } catch (err) {
      console.error("[goals] feedback error:", err?.message);
      return NextResponse.json({ error: "Could not save reading feedback right now." }, { status: 500 });
    }
  }

  if (!ALLOWED_UNITS.includes(goalUnit)) {
    return NextResponse.json({ error: "Valid bookId and goalUnit are required." }, { status: 400 });
  }
  const safeTarget = Math.max(1, Math.min(200, Math.round(Number(goalTarget) || 2)));

  try {
    const client = { query: queryWithRetry };
    const visible = await client.query(
      `SELECT id FROM books WHERE id = $1 AND (owner_id IS NULL OR owner_id = $2) LIMIT 1`,
      [bookId, session.userId]
    );
    if (visible.rowCount === 0) {
      return NextResponse.json({ error: "Book not found." }, { status: 404 });
    }

    const completed = action === "complete";
    const skipped = action === "skip";

    const existing = await client.query(
      `SELECT completed FROM daily_goals
       WHERE user_id = $1 AND book_id = $2 AND goal_day_ist = (now() AT TIME ZONE 'Asia/Kolkata')::date
       LIMIT 1`,
      [session.userId, bookId]
    );
    const alreadyCompleted = Boolean(existing.rows[0]?.completed);

    const res = await client.query(
      `INSERT INTO daily_goals (user_id, book_id, goal_day_ist, goal_unit, goal_target, completed, skipped)
       VALUES ($1, $2, (now() AT TIME ZONE 'Asia/Kolkata')::date, $3, $4, $5, $6)
       ON CONFLICT (user_id, book_id, goal_day_ist)
       DO UPDATE SET
         goal_unit = EXCLUDED.goal_unit,
         goal_target = EXCLUDED.goal_target,
         completed = CASE WHEN EXCLUDED.completed THEN true ELSE daily_goals.completed END,
         skipped = EXCLUDED.skipped
       RETURNING id, book_id, goal_day_ist::text AS goal_day_ist, goal_unit, goal_target, completed, skipped, session_feedback, feedback_recorded_at`,
      [session.userId, bookId, goalUnit, safeTarget, completed, skipped]
    );

    if (completed && !alreadyCompleted) {
      await client.query(
        `INSERT INTO activity_events (user_id, event_type, event_day_ist)
         VALUES ($1, 'read_log', (now() AT TIME ZONE 'Asia/Kolkata')::date)`,
        [session.userId]
      );
    }
    if (completed && Number.isInteger(Number(currentPage)) && Number(currentPage) >= 0) {
      await client.query(
        `UPDATE user_books SET current_page = $1 WHERE user_id = $2 AND book_id = $3`,
        [Number(currentPage), session.userId, bookId]
      );
    }

    return NextResponse.json({ ok: true, goal: res.rows[0] });
  } catch (err) {
    console.error("[goals] error:", err?.message);
    return NextResponse.json({ error: "Could not update goal right now." }, { status: 500 });
  }
}
