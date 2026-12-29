import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { queryWithRetry } from "../../../phase-2/lib/pg_pool.mjs";
import { detectBlockedSensitiveContent, filterPii } from "../../../phase-2/pii_filter.mjs";
import { detectDistress, EMERGENCY_NUMBER, TELE_MANAS_NUMBER } from "../../../phase-2/distress_filter.mjs";
import { SESSION_COOKIE_NAME, verifySessionToken } from "../../../phase-2/lib/auth.mjs";
import { explainSentence, validateSentenceInput } from "../../../phase-3/sentence_explainer.mjs";
import {
  checkSpendCap,
  hashAnonIdentifier,
  INSERT_AI_USAGE_SQL,
  SELECT_ANON_DAILY_TOKENS_SQL,
  SELECT_GLOBAL_DAILY_TOKENS_SQL,
  SELECT_USER_DAILY_TOKENS_SQL,
} from "../../../phase-3/usage_guard.mjs";

function getAnonKey(req) {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ua = req.headers.get("user-agent") ?? "";
  return hashAnonIdentifier(`${forwarded || "local"}::${ua}`);
}

export async function POST(req) {
  let userId = null;
  try {
    const store = await cookies();
    const session = verifySessionToken(store.get(SESSION_COOKIE_NAME)?.value);
    if (session?.userId) userId = session.userId;
  } catch {
    userId = null;
  }

  const { sentence = "" } = (await req.json()) ?? {};
  const sensitiveCheck = detectBlockedSensitiveContent(sentence);
  if (sensitiveCheck.blocked) {
    return NextResponse.json(
      { piiBlocked: true, error: sensitiveCheck.message, reasons: sensitiveCheck.reasons },
      { status: 400 }
    );
  }
  const pii = filterPii(sentence);

  const distress = detectDistress(pii.sanitized);
  if (distress.distress) {
    return NextResponse.json({
      distress: true,
      emergency: EMERGENCY_NUMBER,
      helpline: TELE_MANAS_NUMBER,
      supportMessage: distress.message.en,
    });
  }

  const check = validateSentenceInput(pii.sanitized);
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: 400 });
  }

  if (!process.env.SARVAM_API_KEY) {
    return NextResponse.json({ error: "AI explainer is not configured." }, { status: 503 });
  }

  try {
    const isAnonymous = !userId;
    const anonKey = isAnonymous ? getAnonKey(req) : null;
    let callerTokensToday = 0;
    let globalTokensToday = 0;

    if (process.env.DATABASE_URL) {
      const globalRes = await queryWithRetry(SELECT_GLOBAL_DAILY_TOKENS_SQL);
      globalTokensToday = globalRes.rows[0]?.total_tokens ?? 0;
      const callerRes = isAnonymous
        ? await queryWithRetry(SELECT_ANON_DAILY_TOKENS_SQL, [anonKey])
        : await queryWithRetry(SELECT_USER_DAILY_TOKENS_SQL, [userId]);
      callerTokensToday = callerRes.rows[0]?.total_tokens ?? 0;
    }

    const cap = checkSpendCap({ isAnonymous, callerTokensToday, globalTokensToday });
    if (!cap.allowed) {
      return NextResponse.json({ error: "Daily AI limit reached. Please try again tomorrow." }, { status: 429 });
    }

    const res = await explainSentence({ sentence: check.sentence });
    if (process.env.DATABASE_URL) {
      await queryWithRetry(INSERT_AI_USAGE_SQL, [
        userId,
        anonKey,
        "explain_sentence",
        res.promptTokens,
        res.completionTokens,
      ]);
    }
    if (!res.valid) {
      return NextResponse.json({ error: "Could not explain that sentence right now." }, { status: 502 });
    }

    return NextResponse.json({
      distress: false,
      piiRedacted: !pii.safe,
      ...res.data,
      tokensUsed: { prompt: res.promptTokens, completion: res.completionTokens },
    });
  } catch (err) {
    console.error("[explain-sentence] error:", err?.message);
    return NextResponse.json({ error: "Could not explain that sentence right now." }, { status: 500 });
  }
}
