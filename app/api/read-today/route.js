import { NextResponse } from "next/server";
import pg from "pg";
import { cookies } from "next/headers";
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

  const client = new pg.Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  });
  try {
    await client.connect();
    await client.query(
      `INSERT INTO activity_events (user_id, event_type, event_day_ist)
       VALUES ($1, 'read_log', (now() AT TIME ZONE 'Asia/Kolkata')::date)`,
      [session.userId]
    );
    return NextResponse.json({ ok: true, readToday: true });
  } catch (err) {
    return NextResponse.json({ error: err?.message || "Could not log reading." }, { status: 500 });
  } finally {
    await client.end().catch(() => {});
  }
}
