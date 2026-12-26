import { NextResponse } from "next/server";
import pg from "pg";
import { cookies } from "next/headers";
import { filterPii } from "../../../phase-2/pii_filter.mjs";
import { detectDistress, EMERGENCY_NUMBER, TELE_MANAS_NUMBER } from "../../../phase-2/distress_filter.mjs";
import { SESSION_COOKIE_NAME, verifySessionToken } from "../../../phase-2/lib/auth.mjs";
import { callRestartCoach } from "../../../phase-3/restart_coach.mjs";
import {
  checkSpendCap,
  hashAnonIdentifier,
  INSERT_AI_USAGE_SQL,
  SELECT_ANON_DAILY_TOKENS_SQL,
  SELECT_GLOBAL_DAILY_TOKENS_SQL,
  SELECT_USER_DAILY_TOKENS_SQL,
} from "../../../phase-3/usage_guard.mjs";

function getClient() {
  return new pg.Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  });
}

function getAnonKey(req) {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ua = req.headers.get("user-agent") ?? "";
  return hashAnonIdentifier(`${forwarded || "local"}::${ua}`);
}

const FALLBACK_STEP = {
  fallback: true,
  fallbackNotice: "AI coach is unavailable right now — here is a simple 2-page step instead.",
  what_i_understood: "You want a gentle way back into your book.",
  step: "Open your book where you left off and read just 2 pages today.",
  amount: 2,
  unit: "pages",
  why_it_helps: "Two pages is small enough to feel doable without pressure.",
  follow_up_question: null,
  distress: false,
};

export async function POST(req) {
  let userId = null;
  try {
    const store = await cookies();
    const session = verifySessionToken(store.get(SESSION_COOKIE_NAME)?.value);
    if (session?.userId) userId = session.userId;
  } catch {
    userId = null;
  }

  const {
    title = "",
    stoppingSpot = "",
    dailyMinutes = 10,
    problem = "",
    followupReply = "",
    pushbackReply = "",
  } = (await req.json()) ?? {};

  const piiTitle = filterPii(title);
  const piiSpot = filterPii(stoppingSpot);
  const piiProblem = filterPii(problem);
  const piiFollowup = filterPii(followupReply);
  const piiPushback = filterPii(pushbackReply);

  const combinedForDistress = [
    piiTitle.sanitized,
    piiSpot.sanitized,
    piiProblem.sanitized,
    piiFollowup.sanitized,
    piiPushback.sanitized,
  ].join(" ");

  const localDistress = detectDistress(combinedForDistress);
  if (localDistress.distress) {
    return NextResponse.json({
      distress: true,
      emergency: EMERGENCY_NUMBER,
      helpline: TELE_MANAS_NUMBER,
      supportMessage: localDistress.message.en,
      fallback: false,
      tokensUsed: { prompt: 0, completion: 0 },
    });
  }

  if (!process.env.SARVAM_API_KEY) {
    return NextResponse.json({ ...FALLBACK_STEP, tokensUsed: { prompt: 0, completion: 0 } });
  }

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
      const callerRes = isAnonymous
        ? await client.query(SELECT_ANON_DAILY_TOKENS_SQL, [anonKey])
        : await client.query(SELECT_USER_DAILY_TOKENS_SQL, [userId]);
      callerTokensToday = callerRes.rows[0]?.total_tokens ?? 0;
    }

    const capCheck = checkSpendCap({ isAnonymous, callerTokensToday, globalTokensToday });
    if (!capCheck.allowed) {
      return NextResponse.json({
        ...FALLBACK_STEP,
        fallbackNotice: "Daily AI limit reached — here is a simple 2-page step instead.",
        tokensUsed: { prompt: 0, completion: 0 },
      });
    }

    const coach = await callRestartCoach({
      title: piiTitle.sanitized,
      stoppingSpot: piiSpot.sanitized,
      dailyMinutes,
      problem: piiProblem.sanitized,
      followupReply: piiFollowup.sanitized,
      pushbackReply: piiPushback.sanitized,
    });

    if (client) {
      await client.query(INSERT_AI_USAGE_SQL, [
        userId,
        anonKey,
        "restart_coach",
        coach.promptTokens,
        coach.completionTokens,
      ]);
    }

    if (!coach.valid) {
      return NextResponse.json({
        ...FALLBACK_STEP,
        tokensUsed: { prompt: coach.promptTokens, completion: coach.completionTokens },
      });
    }

    if (coach.data.distress) {
      return NextResponse.json({
        distress: true,
        emergency: EMERGENCY_NUMBER,
        helpline: TELE_MANAS_NUMBER,
        supportMessage:
          coach.data.what_i_understood ||
          `You don't have to face this alone. Please call Tele-MANAS at ${TELE_MANAS_NUMBER} (24×7, toll-free) or emergency services at ${EMERGENCY_NUMBER}.`,
        fallback: false,
        tokensUsed: { prompt: coach.promptTokens, completion: coach.completionTokens },
      });
    }

    return NextResponse.json({
      ...coach.data,
      fallback: false,
      piiRedacted: !(piiTitle.safe && piiSpot.safe && piiProblem.safe && piiFollowup.safe && piiPushback.safe),
      tokensUsed: { prompt: coach.promptTokens, completion: coach.completionTokens },
    });
  } catch {
    return NextResponse.json({ ...FALLBACK_STEP, tokensUsed: { prompt: 0, completion: 0 } });
  } finally {
    if (client) await client.end().catch(() => {});
  }
}
