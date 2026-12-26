import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { queryWithRetry } from "../../../phase-2/lib/pg_pool.mjs";
import { SESSION_COOKIE_NAME, verifySessionToken } from "../../../phase-2/lib/auth.mjs";

export async function POST() {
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

  try {
    await queryWithRetry(
      `INSERT INTO activity_events (user_id, event_type, event_day_ist)
       VALUES ($1, 'read_log', (now() AT TIME ZONE 'Asia/Kolkata')::date)`,
      [session.userId]
    );
    return NextResponse.json({ ok: true, readToday: true });
  } catch (err) {
    console.error("[read-today] error:", err?.message);
    return NextResponse.json({ error: "Could not log reading right now." }, { status: 500 });
  }
}
