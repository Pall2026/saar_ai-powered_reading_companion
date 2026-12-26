import { NextResponse } from "next/server";
import pg from "pg";
import { cookies } from "next/headers";
import { SESSION_COOKIE_NAME, verifySessionToken } from "../../../phase-2/lib/auth.mjs";
import { filterPii } from "../../../phase-2/pii_filter.mjs";
import { detectDistress } from "../../../phase-2/distress_filter.mjs";
import { callSarvam } from "../../../phase-3/sarvam_client.mjs";
import {
  checkSpendCap,
  hashAnonIdentifier,
  INSERT_AI_USAGE_SQL,
  SELECT_ANON_DAILY_TOKENS_SQL,
  SELECT_GLOBAL_DAILY_TOKENS_SQL,
  SELECT_USER_DAILY_TOKENS_SQL,
} from "../../../phase-3/usage_guard.mjs";

function getClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("Missing DATABASE_URL.");
  return new pg.Client({ connectionString, ssl: { rejectUnauthorized: false } });
}

function getAnonKey(req) {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ua = req.headers.get("user-agent") ?? "";
  return hashAnonIdentifier(`${forwarded || "local"}::${ua}`);
}

/**
 * POST /api/reflections
 * - Strips PII first.
 * - Checks for serious distress (skips Sarvam, returns care message + 112 & Tele-MANAS 14416).
 * - Enforces daily IST spend cap for BOTH anonymous callers and global ceiling.
 */
export async function POST(req) {
  const { userId: bodyUserId = null, bookId, chapterOrPage = null, userText, lang = "en", saveOnly = false } = (await req.json()) ?? {};
  let sessionUserId = bodyUserId;
  try {
    const store = await cookies();
    const session = verifySessionToken(store.get(SESSION_COOKIE_NAME)?.value);
    if (session?.userId) sessionUserId = session.userId;
  } catch {
    // Keep null if unauthenticated
  }
  const userId = sessionUserId;

  if (!bookId || !userText || typeof userText !== "string") {
    return NextResponse.json({ error: "bookId and userText are required." }, { status: 400 });
  }

  const normalizedLang = lang === "hi" ? "hi" : "en";
  const pii = filterPii(userText);

  // Check distress BEFORE any AI call
  const distressCheck = detectDistress(pii.sanitized);
  if (distressCheck.distress) {
    return NextResponse.json({
      accepted: false,
      distress: true,
      emergency: distressCheck.emergency,
      helpline: distressCheck.helpline,
      supportMessage: distressCheck.message[normalizedLang],
      piiRedacted: !pii.safe,
      redactedTypes: pii.found,
      aiFollowup: null,
      capReached: false,
    });
  }

  let aiFollowup = null;
  let capReached = false;
  let capReason = null;

  // Reflection-only path (after "I did it"): save directly to `reflections`, ZERO AI call
  if (saveOnly) {
    if (userId && process.env.DATABASE_URL) {
      const client = getClient();
      try {
        await client.connect();
        await client.query(
          `INSERT INTO reflections (user_id, book_id, chapter_or_page, user_text, ai_followup)
           VALUES ($1, $2, $3, $4, NULL)`,
          [userId, bookId, chapterOrPage, pii.sanitized]
        );
      } catch (err) {
        return NextResponse.json({ error: err?.message || "Could not save reflection." }, { status: 500 });
      } finally {
        await client.end().catch(() => {});
      }
    }
    return NextResponse.json({
      accepted: true,
      saved: Boolean(userId),
      distress: false,
      piiRedacted: !pii.safe,
      redactedTypes: pii.found,
      bookId,
      chapterOrPage,
      sanitizedText: pii.sanitized,
      aiFollowup: null,
      capReached: false,
      capReason: null,
    });
  }

  if (process.env.SARVAM_API_KEY) {
    let client;
    try {
      const isAnonymous = !userId;
      const anonKey = isAnonymous ? getAnonKey(req) : null;
      let callerTokensToday = 0;
      let globalTokensToday = 0;

      if (process.env.DATABASE_URL) {
        client = getClient();
        await client.connect();
        const globalRes = await client.query(SELECT_GLOBAL_DAILY_TOKENS_SQL);
        globalTokensToday = globalRes.rows[0]?.total_tokens ?? 0;

        if (isAnonymous) {
          const anonRes = await client.query(SELECT_ANON_DAILY_TOKENS_SQL, [anonKey]);
          callerTokensToday = anonRes.rows[0]?.total_tokens ?? 0;
        } else {
          const userRes = await client.query(SELECT_USER_DAILY_TOKENS_SQL, [userId]);
          callerTokensToday = userRes.rows[0]?.total_tokens ?? 0;
        }
      }

      const capCheck = checkSpendCap({ isAnonymous, callerTokensToday, globalTokensToday });
      if (!capCheck.allowed) {
        capReached = true;
        capReason = capCheck.reason;
      } else {
        const ai = await callSarvam({ lang: normalizedLang, purpose: "reflection_followup", userMessage: pii.sanitized });
        aiFollowup = ai.reply;
        if (client) {
          await client.query(INSERT_AI_USAGE_SQL, [
            userId,
            anonKey,
            "reflection_followup",
            ai.promptTokens,
            ai.completionTokens,
          ]);
        }
      }
    } catch (err) {
      return NextResponse.json(
        { error: err?.message || "Failed to call Sarvam API." },
        { status: 500 }
      );
    } finally {
      if (client) await client.end().catch(() => {});
    }
  }

  return NextResponse.json({
    accepted: true,
    distress: false,
    piiRedacted: !pii.safe,
    redactedTypes: pii.found,
    bookId,
    chapterOrPage,
    sanitizedText: pii.sanitized,
    aiFollowup,
    capReached,
    capReason,
  });
}
