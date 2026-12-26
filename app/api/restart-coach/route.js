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
  fallbackNotice: "AI is unavailable — here is a simple 2-page step.",
  problem_line: "Pick up where you stopped.",
  steps: ["Open your book.", "Read 2 pages.", "Close it when done."],
  step: "Read 2 pages.",
  amount: 2,
  unit: "pages",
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
    timeToday = null,
    problem = "",
    followupReply = "",
    pushbackReply = "",
  } = (await req.json()) ?? {};

  const piiTitle = filterPii(title);
  const piiSpot = filterPii(stoppingSpot);
  const piiProblem = filterPii(problem);
  const piiFollowup = filterPii(followupReply);
  const piiPushback = filterPii(pushbackReply);

  const combined = [
    piiTitle.sanitized,
    piiSpot.sanitized,
    piiProblem.sanitized,
    piiFollowup.sanitized,
    piiPushback.sanitized,
  ].join(" ");

  // Distress check BEFORE time/AI checks so crisis messages always get immediate help
  const localDistress = detectDistress(combined);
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

  // Never assume time today
  const parsedTime = Number(timeToday);
  if (!Number.isFinite(parsedTime) || parsedTime <= 0) {
    return NextResponse.json(
      { error: "Please choose how much time you have today before continuing." },
      { status: 400 }
    );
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
        fallbackNotice: "Daily AI limit reached — here is a simple 2-page step.",
        tokensUsed: { prompt: 0, completion: 0 },
      });
    }

    const coach = await callRestartCoach({
      title: piiTitle.sanitized,
      stoppingSpot: piiSpot.sanitized,
      timeToday: parsedTime,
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
          coach.data.problem_line ||
          `You don't have to face this alone. Please call Tele-MANAS at ${TELE_MANAS_NUMBER} (24×7, toll-free) or emergency services at ${EMERGENCY_NUMBER}.`,
        fallback: false,
        tokensUsed: { prompt: coach.promptTokens, completion: coach.completionTokens },
      });
    }

    return NextResponse.json({
      ...coach.data,
      fallback: false,
      tokensUsed: { prompt: coach.promptTokens, completion: coach.completionTokens },
    });
  } catch {
    return NextResponse.json({ ...FALLBACK_STEP, tokensUsed: { prompt: 0, completion: 0 } });
  } finally {
    if (client) await client.end().catch(() => {});
  }
}
