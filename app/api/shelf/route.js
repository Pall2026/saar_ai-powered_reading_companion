import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { queryWithRetry } from "../../../phase-2/lib/pg_pool.mjs";
import { buildCoverUrl, isValidShelfStatus, SESSION_COOKIE_NAME, verifySessionToken } from "../../../phase-2/lib/auth.mjs";
import {
  daysBetween,
  getIstDateString,
  getPreviousSessionFeedback,
  suggestDailyGoal,
} from "../../../phase-2/lib/goals.mjs";
import { filterPii } from "../../../phase-2/pii_filter.mjs";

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

  try {
    const client = { query: queryWithRetry };
    const shelfRes = await client.query(
      `SELECT ub.id AS shelf_id, ub.user_id, ub.book_id, ub.status, ub.current_page,
              ub.stopping_spot, ub.abandon_reason, ub.finish_feeling,
              ub.started_at, ub.completed_at,
              b.title, b.author, b.language, b.page_count, b.summary, b.content_note, b.cover_id,
              b.owner_id, b.source
       FROM user_books ub
       JOIN books b ON b.id = ub.book_id
       WHERE ub.user_id = $1
         AND (b.owner_id IS NULL OR b.owner_id = $1)
       ORDER BY ub.started_at DESC NULLS LAST, b.title ASC`,
      [session.userId]
    );

    const todayIst = getIstDateString();
    const weekRes = await client.query(
      `SELECT count(DISTINCT event_day_ist)::int AS days_this_week,
              bool_or(event_day_ist = (now() AT TIME ZONE 'Asia/Kolkata')::date) AS read_today
       FROM activity_events
       WHERE user_id = $1
         AND event_type = 'read_log'
         AND event_day_ist >= ((now() AT TIME ZONE 'Asia/Kolkata')::date - INTERVAL '6 days')`,
      [session.userId]
    );

    const totalDaysRes = await client.query(
      `SELECT count(DISTINCT event_day_ist)::int AS total_days_read
       FROM activity_events
       WHERE user_id = $1
         AND event_type = 'read_log'`,
      [session.userId]
    );

    const goalsRes = await client.query(
      `SELECT book_id, goal_day_ist::text AS goal_day_ist, goal_unit, goal_target, completed, skipped,
              session_feedback, feedback_recorded_at
       FROM daily_goals
       WHERE user_id = $1
       ORDER BY goal_day_ist DESC`,
      [session.userId]
    );

    const goalsByBook = new Map();
    for (const g of goalsRes.rows) {
      if (!goalsByBook.has(g.book_id)) goalsByBook.set(g.book_id, []);
      goalsByBook.get(g.book_id).push(g);
    }

    const books = shelfRes.rows.map((r) => {
      const history = goalsByBook.get(r.book_id) ?? [];
      const todayGoal = history.find((g) => g.goal_day_ist === todayIst) ?? null;
      const previousGoal = history.find((g) => g.goal_day_ist < todayIst && g.completed) ?? null;
      const previousFeedback = getPreviousSessionFeedback(history, todayIst);
      const latestGoal = history[0] ?? null;
      const completedHistory = history.filter((g) => g.completed);
      const recentCompletedCount = completedHistory.slice(0, 5).length;
      const daysSinceLastCompletion =
        completedHistory.length > 0
          ? Math.max(0, daysBetween(completedHistory[0].goal_day_ist, todayIst) - 1)
          : 0;

      const suggestion = suggestDailyGoal({
        currentUnit: todayGoal?.goal_unit ?? latestGoal?.goal_unit ?? "pages",
        currentTarget: todayGoal?.goal_target ?? latestGoal?.goal_target ?? 2,
        recentCompletedCount,
        daysSinceLastCompletion,
        previousFeedback: previousFeedback.feedback,
      });

      return {
        ...r,
        coverUrl: buildCoverUrl(r.cover_id),
        isPrivate: r.owner_id === session.userId,
        daysTaken: r.completed_at ? daysBetween(r.started_at, r.completed_at) : null,
        todayGoal,
        previousGoal,
        previousFeedback,
        goalSuggestion: suggestion,
      };
    });

    return NextResponse.json({
      books,
      readToday: Boolean(weekRes.rows[0]?.read_today),
      daysReadThisWeek: weekRes.rows[0]?.days_this_week ?? 0,
      totalDaysRead: totalDaysRes.rows[0]?.total_days_read ?? 0,
    });
  } catch (err) {
    console.error("[shelf] GET error:", err?.message);
    return NextResponse.json({ error: "Could not load shelf right now." }, { status: 500 });
  }
}

export async function POST(req) {
  const session = await getSessionUser();
  if (!session?.userId) {
    return NextResponse.json({ error: "Not logged in." }, { status: 401 });
  }

  const {
    bookId,
    status = "want_to_read",
    stoppingSpot = null,
    currentPage = null,
    finishFeeling = null,
    abandonReason = null,
  } = (await req.json()) ?? {};

  if (!bookId || !isValidShelfStatus(status)) {
    return NextResponse.json({ error: "Valid bookId and status are required." }, { status: 400 });
  }

  const cleanSpot = stoppingSpot ? filterPii(stoppingSpot).sanitized.trim() : null;
  const cleanFeeling = finishFeeling ? filterPii(finishFeeling).sanitized.trim() : null;
  const cleanAbandon = abandonReason ? filterPii(abandonReason).sanitized.trim() : null;
  const parsedPage = Number.isInteger(Number(currentPage)) && Number(currentPage) >= 0 ? Number(currentPage) : null;

  try {
    const client = { query: queryWithRetry };
    const visible = await client.query(
      `SELECT id FROM books WHERE id = $1 AND (owner_id IS NULL OR owner_id = $2) LIMIT 1`,
      [bookId, session.userId]
    );
    if (visible.rowCount === 0) {
      return NextResponse.json({ error: "Book not found." }, { status: 404 });
    }

    await client.query(
      `INSERT INTO user_books (user_id, book_id, status, current_page, stopping_spot, finish_feeling, abandon_reason, started_at, completed_at)
       VALUES ($1, $2, $3, COALESCE($4, 0), $5, $6, $7,
               CASE WHEN $3 = 'reading' THEN now() ELSE NULL END,
               CASE WHEN $3 = 'completed' THEN now() ELSE NULL END)
       ON CONFLICT (user_id, book_id)
       DO UPDATE SET
         status = EXCLUDED.status,
         current_page = COALESCE($4, user_books.current_page),
         stopping_spot = COALESCE($5, user_books.stopping_spot),
         finish_feeling = COALESCE($6, user_books.finish_feeling),
         abandon_reason = COALESCE($7, user_books.abandon_reason),
         started_at = COALESCE(user_books.started_at, CASE WHEN EXCLUDED.status = 'reading' THEN now() ELSE NULL END),
         completed_at = CASE WHEN EXCLUDED.status = 'completed' THEN now() ELSE user_books.completed_at END`,
      [session.userId, bookId, status, parsedPage, cleanSpot, cleanFeeling, cleanAbandon]
    );

    await client.query(
      `INSERT INTO activity_events (user_id, event_type, event_day_ist)
       VALUES ($1, 'status_change', (now() AT TIME ZONE 'Asia/Kolkata')::date)`,
      [session.userId]
    );

    return NextResponse.json({ ok: true, bookId, status });
  } catch (err) {
    console.error("[shelf] POST error:", err?.message);
    return NextResponse.json({ error: "Could not save book right now." }, { status: 500 });
  }
}
