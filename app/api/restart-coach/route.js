import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { queryWithRetry } from "../../../phase-2/lib/pg_pool.mjs";
import { filterPii } from "../../../phase-2/pii_filter.mjs";
import { detectDistress, EMERGENCY_NUMBER, TELE_MANAS_NUMBER } from "../../../phase-2/distress_filter.mjs";
import { SESSION_COOKIE_NAME, verifySessionToken } from "../../../phase-2/lib/auth.mjs";
import {
  callRestartCoach,
  classifyReadingProfile,
  computeIndependentGoalTarget,
  makeWarmLeisureFallback,
  normalizePacePreference,
} from "../../../phase-3/restart_coach.mjs";
import {
  buildEmergencyRegexFallback,
  interpretReadingDifficulty,
} from "../../../phase-3/difficulty_interpreter.mjs";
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

function makeFallback(title, stoppingSpot, timeToday, problem = "", pacePreference = "comfortable", defaultRate = null, readerHistory = null) {
  const profile = classifyReadingProfile(problem);
  const calibrated = computeIndependentGoalTarget({
    timeToday,
    category: profile.primary,
    readerHistory,
    stoppingSpot,
    pacePreference,
    defaultRate,
  });
  return {
    source: "deterministic_fallback",
    prism_approved: false,
    is_semantic: false,
    fallback: true,
    fallbackNotice: "AI is unavailable right now — here is a simple step instead.",
    interpretation: {
      ...buildEmergencyRegexFallback(problem, "route_fallback"),
      source: "emergency_regex_fallback",
      is_semantic: false,
    },
    needs_clarification: false,
    clarification_question: null,
    ...makeWarmLeisureFallback({
      title,
      stoppingSpot,
      timeToday,
      category: profile.primary,
      targetPages: calibrated.targetPages,
      secondary: profile.secondary,
      pattern: profile.pattern,
    }),
  };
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

  const {
    title = "",
    stoppingSpot = "",
    timeToday = null,
    problem = "",
    readerHistory = null,
    pacePreference = "comfortable",
    defaultRate = null,
    previousFeedback = null,
  } = (await req.json()) ?? {};
  const allowedFeedback = new Set(["comfortable", "little_difficult", "overwhelming", "concept_difficulty"]);
  const safePrevFeedback =
    typeof previousFeedback === "string" && allowedFeedback.has(previousFeedback)
      ? previousFeedback
      : null;
  const safePace = normalizePacePreference(pacePreference);
  const parsedDefaultRate = Number(defaultRate);
  const safeDefaultRate =
    Number.isFinite(parsedDefaultRate) && parsedDefaultRate > 0.05 && parsedDefaultRate <= 3
      ? parsedDefaultRate
      : null;
  const safeHistory = readerHistory && typeof readerHistory === "object" ? readerHistory : null;

  const piiTitle = filterPii(title);
  const piiSpot = filterPii(stoppingSpot);
  const piiProblem = filterPii(problem);

  const localDistress = detectDistress(`${piiTitle.sanitized} ${piiSpot.sanitized} ${piiProblem.sanitized}`);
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

  const parsedTime = Number(timeToday);
  if (!Number.isFinite(parsedTime) || parsedTime <= 0) {
    return NextResponse.json(
      { error: "Please choose how much time you have today before continuing." },
      { status: 400 }
    );
  }

  if (!process.env.SARVAM_API_KEY) {
    return NextResponse.json({
      ...makeFallback(piiTitle.sanitized, piiSpot.sanitized, parsedTime, piiProblem.sanitized, safePace, safeDefaultRate, safeHistory),
      tokensUsed: { prompt: 0, completion: 0 },
    });
  }

  let dbReady = false;
  let isAnonymous = !userId;
  let anonKey = null;
  try {
    if (process.env.DATABASE_URL && process.env.SESSION_SECRET) {
      anonKey = isAnonymous ? getAnonKey(req) : null;
      const globalRes = await queryWithRetry(SELECT_GLOBAL_DAILY_TOKENS_SQL);
      dbReady = true;
      const globalTokensToday = globalRes.rows[0]?.total_tokens ?? 0;
      const callerRes = isAnonymous
        ? await queryWithRetry(SELECT_ANON_DAILY_TOKENS_SQL, [anonKey])
        : await queryWithRetry(SELECT_USER_DAILY_TOKENS_SQL, [userId]);
      const callerTokensToday = callerRes.rows[0]?.total_tokens ?? 0;

      const capCheck = checkSpendCap({ isAnonymous, callerTokensToday, globalTokensToday });
      if (!capCheck.allowed) {
        console.warn("[restart-coach] reason=cap_reached", { scope: capCheck.reason, callerTokensToday, globalTokensToday });
        return NextResponse.json({
          ...makeFallback(piiTitle.sanitized, piiSpot.sanitized, parsedTime, piiProblem.sanitized, safePace, safeDefaultRate, safeHistory),
          fallbackNotice: "Daily AI limit reached — here is a simple step instead.",
          tokensUsed: { prompt: 0, completion: 0 },
        });
      }
    }
  } catch (dbErr) {
    console.error("[restart-coach] DB cap check skipped:", dbErr?.message);
    dbReady = false;
  }

  try {
    // Stage A: semantic understanding (primary source of difficulty interpretation)
    const interpResult = await interpretReadingDifficulty({
      title: piiTitle.sanitized,
      stoppingSpot: piiSpot.sanitized,
      problem: piiProblem.sanitized,
    });
    const semanticProfile = interpResult.data;

    if (dbReady && (interpResult.promptTokens > 0 || interpResult.completionTokens > 0)) {
      await queryWithRetry(INSERT_AI_USAGE_SQL, [
        userId,
        anonKey,
        "difficulty_interpret",
        interpResult.promptTokens,
        interpResult.completionTokens,
      ]).catch(() => {});
    }

    if (!semanticProfile?.is_semantic && semanticProfile?.source === "emergency_regex_fallback") {
      console.warn("[restart-coach] stage_a_fallback", { reason: semanticProfile.fallback_reason || "unknown" });
    }

    // Stage B + C: goal generation + deterministic checks + Prism evaluation
    const coach = await callRestartCoach({
      title: piiTitle.sanitized,
      stoppingSpot: piiSpot.sanitized,
      timeToday: parsedTime,
      problem: piiProblem.sanitized,
      readerHistory: safeHistory,
      pacePreference: safePace,
      defaultRate: safeDefaultRate,
      semanticProfile,
      previousFeedback: safePrevFeedback,
    });

    if (dbReady) {
      await queryWithRetry(INSERT_AI_USAGE_SQL, [
        userId,
        anonKey,
        "restart_coach",
        coach.promptTokens,
        coach.completionTokens,
      ]).catch(() => {});
      if (coach.prismInputTokens > 0) {
        await queryWithRetry(INSERT_AI_USAGE_SQL, [
          userId,
          anonKey,
          "goal_prism_eval",
          coach.prismInputTokens,
          0,
        ]).catch(() => {});
      }
    }

    if (coach.prism && !coach.prism.available && !coach.prism.skipped && coach.prism.error) {
      console.warn("[restart-coach] prism_unavailable", { error: coach.prism.error });
    } else if (coach.fallback) {
      console.warn("[restart-coach] safe_fallback_used", { reason: coach.fallbackReason || "unknown" });
    }

    const publicInterpretation = semanticProfile
      ? {
          input_kind: semanticProfile.input_kind,
          primary_barrier: semanticProfile.primary_barrier,
          underlying_trigger: semanticProfile.underlying_trigger,
          secondary_barriers: semanticProfile.secondary_barriers,
          causal_sequence: semanticProfile.causal_sequence,
          emotional_context: semanticProfile.emotional_context,
          confidence: semanticProfile.confidence,
          needs_clarification: Boolean(semanticProfile.needs_clarification),
          source: semanticProfile.source,
          is_semantic: Boolean(semanticProfile.is_semantic),
        }
      : null;

    if (!coach.valid) {
      console.warn("[restart-coach] reason=invalid_reply", { error: coach.error, retried: coach.retried });
      return NextResponse.json({
        ...makeFallback(piiTitle.sanitized, piiSpot.sanitized, parsedTime, piiProblem.sanitized, safePace, safeDefaultRate, safeHistory),
        interpretation: publicInterpretation,
        tokensUsed: {
          prompt: coach.promptTokens + (interpResult.promptTokens || 0),
          completion: coach.completionTokens + (interpResult.completionTokens || 0),
        },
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
        tokensUsed: {
          prompt: coach.promptTokens + (interpResult.promptTokens || 0),
          completion: coach.completionTokens + (interpResult.completionTokens || 0),
        },
      });
    }

    return NextResponse.json({
      ...coach.data,
      source: coach.source || (coach.fallback ? "deterministic_fallback" : "generated_prism_unavailable"),
      prism_approved: Boolean(coach.prism_approved) && !coach.fallback,
      is_semantic: Boolean(semanticProfile?.is_semantic),
      interpretation: publicInterpretation,
      needs_clarification: Boolean(semanticProfile?.needs_clarification),
      clarification_question: semanticProfile?.needs_clarification
        ? semanticProfile.clarification_question
        : null,
      fallback: Boolean(coach.fallback),
      ...(coach.fallbackReason ? { fallbackReason: coach.fallbackReason } : {}),
      retried: coach.retried,
      prismAttempts: Array.isArray(coach.prismAttempts) ? coach.prismAttempts : [],
      tokensUsed: {
        prompt: coach.promptTokens + (interpResult.promptTokens || 0) + (coach.prismInputTokens || 0),
        completion: coach.completionTokens + (interpResult.completionTokens || 0),
      },
    });
  } catch (aiErr) {
    const reason = aiErr?.name === "AbortError" ? "timeout" : "sarvam_error";
    console.error("[restart-coach] reason=" + reason, { status: aiErr?.message?.match(/HTTP (\d+)/)?.[1] ?? null });
    return NextResponse.json({
      ...makeFallback(piiTitle.sanitized, piiSpot.sanitized, parsedTime, piiProblem.sanitized, safePace, safeDefaultRate, safeHistory),
      tokensUsed: { prompt: 0, completion: 0 },
    });
  }
}
