import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { queryWithRetry } from "../../../phase-2/lib/pg_pool.mjs";
import {
  hashPassword,
  isAdultConfirmed,
  isRateLimited,
  isValidPassword,
  isValidUsername,
  LOGIN_WINDOW_MINUTES,
  normalizeUsername,
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from "../../../phase-2/lib/auth.mjs";
import { hashAnonIdentifier } from "../../../phase-3/usage_guard.mjs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isHindiPilotUser(userId) {
  if (!userId || typeof userId !== "string") return false;
  const normalized = userId.trim().toLowerCase();
  if (!UUID_RE.test(normalized)) return false;
  const raw = process.env.HINDI_PILOT_USER_IDS;
  if (!raw || typeof raw !== "string") return false;
  for (const entry of raw.split(",")) {
    const trimmed = entry.trim().toLowerCase();
    if (UUID_RE.test(trimmed) && trimmed === normalized) return true;
  }
  return false;
}

function getIdentifierHash(req, username) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  return hashAnonIdentifier(`login::${normalizeUsername(username)}::${ip}`);
}

function setSessionCookie(response, user) {
  const token = signSessionToken({ userId: user.id, username: user.username });
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return response;
}

export async function GET() {
  try {
    const store = await cookies();
    const token = store.get(SESSION_COOKIE_NAME)?.value;
    const session = verifySessionToken(token);
    if (!session?.userId) return NextResponse.json({ user: null, hindiPilotEligible: false });
    return NextResponse.json({
      user: { id: session.userId, username: session.username },
      hindiPilotEligible: isHindiPilotUser(session.userId),
    });
  } catch {
    return NextResponse.json({ user: null, hindiPilotEligible: false });
  }
}

export async function POST(req) {
  const { action, username: rawUsername, password, isAdult } = (await req.json()) ?? {};

  if (action === "logout") {
    const res = NextResponse.json({ ok: true, user: null, hindiPilotEligible: false });
    res.cookies.set(SESSION_COOKIE_NAME, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
    return res;
  }

  const username = normalizeUsername(rawUsername);
  if (!isValidUsername(username)) {
    return NextResponse.json(
      { error: "Username must be 3–24 characters (letters, numbers, _, -, .). No email or phone." },
      { status: 400 }
    );
  }
  if (!isValidPassword(password)) {
    return NextResponse.json({ error: "Password must be at least 6 characters." }, { status: 400 });
  }

  try {
    const client = { query: queryWithRetry };
    const identifierHash = getIdentifierHash(req, username);

    // Rate-limit failed attempts per username+IP HMAC in last 15 minutes
    const failedRes = await client.query(
      `SELECT count(*)::int AS failed
       FROM login_attempts
       WHERE identifier_hash = $1
         AND succeeded = false
         AND attempted_at > now() - ($2 || ' minutes')::interval`,
      [identifierHash, String(LOGIN_WINDOW_MINUTES)]
    );
    if (isRateLimited(failedRes.rows[0]?.failed ?? 0)) {
      return NextResponse.json(
        { error: "Too many failed attempts. Please wait 15 minutes and try again." },
        { status: 429 }
      );
    }

    if (action === "signup") {
      if (!isAdultConfirmed(isAdult)) {
        return NextResponse.json(
          { error: "Please confirm that you are 18 or older to create a shelf." },
          { status: 400 }
        );
      }
      const existing = await client.query(
        `SELECT id FROM users WHERE lower(username) = $1 LIMIT 1`,
        [username]
      );
      if (existing.rowCount > 0) {
        return NextResponse.json({ error: "That username is already taken. Try logging in." }, { status: 409 });
      }
      const passwordHash = hashPassword(password);
      const inserted = await client.query(
        `INSERT INTO users (username, email, password_hash, preferred_lang)
         VALUES ($1, NULL, $2, 'en')
         RETURNING id, username`,
        [username, passwordHash]
      );
      await client.query(
        `INSERT INTO login_attempts (identifier_hash, succeeded) VALUES ($1, true)`,
        [identifierHash]
      );
      return setSessionCookie(
        NextResponse.json({
          user: inserted.rows[0],
          hindiPilotEligible: isHindiPilotUser(inserted.rows[0]?.id),
        }),
        inserted.rows[0]
      );
    }

    if (action === "login") {
      const userRes = await client.query(
        `SELECT id, username, password_hash FROM users WHERE lower(username) = $1 LIMIT 1`,
        [username]
      );
      const user = userRes.rows[0];
      const ok = user && verifyPassword(password, user.password_hash);
      await client.query(
        `INSERT INTO login_attempts (identifier_hash, succeeded) VALUES ($1, $2)`,
        [identifierHash, Boolean(ok)]
      );
      if (!ok) {
        return NextResponse.json({ error: "Invalid username or password." }, { status: 401 });
      }
      return setSessionCookie(
        NextResponse.json({
          user: { id: user.id, username: user.username },
          hindiPilotEligible: isHindiPilotUser(user.id),
        }),
        user
      );
    }

    return NextResponse.json({ error: "Unknown auth action." }, { status: 400 });
  } catch (err) {
    console.error("[auth] DB error:", err?.message);
    return NextResponse.json({ error: "Could not reach the database right now. Please try again." }, { status: 500 });
  }
}
