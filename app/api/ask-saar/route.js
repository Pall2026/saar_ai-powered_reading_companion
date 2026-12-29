import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { queryWithRetry } from "../../../phase-2/lib/pg_pool.mjs";
import { detectBlockedSensitiveContent, filterPii } from "../../../phase-2/pii_filter.mjs";
import { detectDistress, EMERGENCY_NUMBER, TELE_MANAS_NUMBER } from "../../../phase-2/distress_filter.mjs";
import { SESSION_COOKIE_NAME, verifySessionToken } from "../../../phase-2/lib/auth.mjs";
import { routeAskSaarIntent } from "../../../phase-3/ask_saar_router.mjs";
import { explainSentence, validateSentenceInput } from "../../../phase-3/sentence_explainer.mjs";
import { callSarvam } from "../../../phase-3/sarvam_client.mjs";
import { interpretReadingDifficulty } from "../../../phase-3/difficulty_interpreter.mjs";
import { callRestartCoach, normalizePacePreference } from "../../../phase-3/restart_coach.mjs";
import { POST as recommendationsPost } from "../recommendations/route.js";
import { POST as tasteExtractPost } from "../taste-extract/route.js";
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

/**
 * POST /api/ask-saar
 * Lightweight intent-routed entry point for free-text Ask Saar messages.
 * Reuses existing workflow modules in-process without duplicating business logic
 * and without making HTTP requests back to Saar's own API routes.
 * Internal routing rationale is NEVER exposed in the response.
 */
export async function POST(req) {
  let userId = null;
  try {
    const store = await cookies();
    const session = verifySessionToken(store.get(SESSION_COOKIE_NAME)?.value);
    if (session?.userId) userId = session.userId;
  } catch {
    userId = null;
  }

  const body = (await req.json().catch(() => ({}))) ?? {};
  const rawMessage = String(body.message ?? "").trim();
  const lang = body.lang === "hi" ? "hi" : "en";
  const bookContext = body.bookContext && typeof body.bookContext === "object" ? body.bookContext : {};
  const previousTurn =
    body.previousTurn && typeof body.previousTurn === "object" && body.previousTurn.intent === "clarify" && body.previousTurn.userMessage
      ? {
          intent: "clarify",
          userMessage: filterPii(String(body.previousTurn.userMessage)).sanitized.trim().slice(0, 240),
          assistantQuestion: String(body.previousTurn.assistantQuestion || "").trim().slice(0, 200),
        }
      : null;
  const sensitiveCheck = detectBlockedSensitiveContent(rawMessage);
  if (sensitiveCheck.blocked) {
    return NextResponse.json({
      piiBlocked: true,
      intent: "pii_blocked",
      reasons: sensitiveCheck.reasons,
      message: sensitiveCheck.message,
      distress: false,
      piiRedacted: true,
    });
  }

  const pii = filterPii(rawMessage);
  const cleanMessage = pii.sanitized.trim();

  // 1. Distress safety check first
  const distress = detectDistress(cleanMessage);
  if (distress.distress) {
    return NextResponse.json({
      distress: true,
      emergency: EMERGENCY_NUMBER,
      helpline: TELE_MANAS_NUMBER,
      supportMessage: distress.message[lang],
      piiRedacted: !pii.safe,
    });
  }

  // 2. Daily spend cap check
  const isAnonymous = !userId;
  let anonKey = null;
  let dbReady = Boolean(process.env.DATABASE_URL);
  if (dbReady) {
    try {
      anonKey = isAnonymous ? getAnonKey(req) : null;
      const globalRes = await queryWithRetry(SELECT_GLOBAL_DAILY_TOKENS_SQL);
      const callerRes = isAnonymous
        ? await queryWithRetry(SELECT_ANON_DAILY_TOKENS_SQL, [anonKey])
        : await queryWithRetry(SELECT_USER_DAILY_TOKENS_SQL, [userId]);
      const cap = checkSpendCap({
        isAnonymous,
        callerTokensToday: callerRes.rows[0]?.total_tokens ?? 0,
        globalTokensToday: globalRes.rows[0]?.total_tokens ?? 0,
      });
      if (!cap.allowed) {
        return NextResponse.json({ error: "Daily AI limit reached. Please try again tomorrow." }, { status: 429 });
      }
    } catch {
      dbReady = false;
    }
  }

  // 3. Route intent via Sarvam 105B (never logs raw user message)
  const routed = await routeAskSaarIntent({
    message: cleanMessage,
    bookContext,
    previousTurn,
  });
  const combinedProblem = previousTurn
    ? `${previousTurn.userMessage}. Follow-up: ${cleanMessage}`
    : cleanMessage;

  if (dbReady && (routed.promptTokens > 0 || routed.completionTokens > 0)) {
    await queryWithRetry(INSERT_AI_USAGE_SQL, [
      userId,
      anonKey,
      "ask_saar_route",
      routed.promptTokens,
      routed.completionTokens,
    ]).catch(() => {});
  }

  // Public routing metadata omits internal `reason` rationale
  const routingMeta = {
    intent: routed.data.intent,
    confidence: routed.data.confidence,
    needs_clarification: Boolean(routed.data.needs_clarification),
    extracted_target: routed.data.extracted_target,
    fallback: Boolean(routed.fallback),
    elapsedMs: routed.elapsedMs,
    tokensUsed: { prompt: routed.promptTokens, completion: routed.completionTokens },
  };

  // 4. Dispatch in-process to the matching existing workflow
  try {
    if (routed.data.intent === "clarify") {
      return NextResponse.json({
        distress: false,
        piiRedacted: !pii.safe,
        intent: "clarify",
        needs_clarification: true,
        clarification_question: routed.data.clarification_question,
        data: null,
        routing: routingMeta,
      });
    }

    if (routed.data.intent === "explain") {
      const check = validateSentenceInput(cleanMessage);
      if (!check.ok) {
        return NextResponse.json({
          distress: false,
          piiRedacted: !pii.safe,
          intent: "clarify",
          needs_clarification: true,
          clarification_question: "Share the word or short passage (up to 60 words) you'd like me to explain.",
          data: null,
          routing: routingMeta,
        });
      }
      const exp = await explainSentence({ sentence: check.sentence });
      if (dbReady) {
        await queryWithRetry(INSERT_AI_USAGE_SQL, [
          userId,
          anonKey,
          "explain_sentence",
          exp.promptTokens,
          exp.completionTokens,
        ]).catch(() => {});
      }
      if (!exp.valid) {
        return NextResponse.json({ error: "Could not explain that right now." }, { status: 502 });
      }
      return NextResponse.json({
        distress: false,
        piiRedacted: !pii.safe,
        intent: "explain",
        needs_clarification: false,
        clarification_question: null,
        data: exp.data,
        routing: routingMeta,
      });
    }

    if (routed.data.intent === "goal_help") {
      const safeTitle = filterPii(String(bookContext.title ?? "")).sanitized;
      const safeSpot = filterPii(String(bookContext.stoppingSpot ?? "")).sanitized;
      const mins = Number.isFinite(Number(bookContext.timeToday)) && Number(bookContext.timeToday) >= 1
        ? Number(bookContext.timeToday)
        : 15;
      const safePace = normalizePacePreference(bookContext.pacePreference);

      const interp = await interpretReadingDifficulty({
        title: safeTitle,
        stoppingSpot: safeSpot,
        problem: combinedProblem,
      });
      if (dbReady && (interp.promptTokens > 0 || interp.completionTokens > 0)) {
        await queryWithRetry(INSERT_AI_USAGE_SQL, [
          userId,
          anonKey,
          "difficulty_interpret",
          interp.promptTokens,
          interp.completionTokens,
        ]).catch(() => {});
      }
      const coach = await callRestartCoach({
        title: safeTitle,
        stoppingSpot: safeSpot,
        timeToday: mins,
        problem: combinedProblem,
        pacePreference: safePace,
        semanticProfile: interp.data,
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
      return NextResponse.json({
        distress: false,
        piiRedacted: !pii.safe,
        intent: "goal_help",
        needs_clarification: Boolean(interp.data?.needs_clarification),
        clarification_question: interp.data?.needs_clarification ? interp.data?.clarification_question ?? null : null,
        data: {
          ...coach.data,
          source: coach.source,
          prism_approved: Boolean(coach.prism_approved),
        },
        routing: routingMeta,
      });
    }

    if (routed.data.intent === "recommend") {
      // Phase A: enrich media reference in-process via existing taste-extract handler (no duplicate calls)
      let enrichedMeta =
        body.enjoyedMeta && typeof body.enjoyedMeta === "object" && body.enjoyedMeta.title
          ? body.enjoyedMeta
          : null;
      let optionalFollowUp = null;

      if (!enrichedMeta && routed.data.extracted_target) {
        const tasteReq = new Request("http://internal/api/taste-extract", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(req.headers.get("user-agent") ? { "user-agent": req.headers.get("user-agent") } : {}),
            ...(req.headers.get("x-forwarded-for") ? { "x-forwarded-for": req.headers.get("x-forwarded-for") } : {}),
          },
          body: JSON.stringify({ userId, text: routed.data.extracted_target }),
        });
        const tasteRes = await tasteExtractPost(tasteReq).catch(() => null);
        if (tasteRes && tasteRes.ok) {
          const td = await tasteRes.json().catch(() => ({}));
          if (!td.distress && td.title) {
            enrichedMeta = {
              title: td.title,
              type: td.type || "unknown",
              confidence: td.confidence || "low",
              primary_genre: td.primary_genre || "",
              subgenre: td.subgenre || "",
              core_theme: td.core_theme || "",
              narrative_premise: td.narrative_premise || "",
              setting: td.setting || "",
              qualities: Array.isArray(td.qualities) ? td.qualities : [],
              themes: Array.isArray(td.themes) ? td.themes : [],
              emotional_tone: td.emotional_tone || "",
              character_journey: td.character_journey || "",
              storytelling_style: td.storytelling_style || "",
              whatLiked: cleanMessage,
            };
            if (td.needs_follow_up && td.follow_up_question && td.type === "unknown") {
              optionalFollowUp = td.follow_up_question;
            }
          }
        }
        if (!enrichedMeta) {
          enrichedMeta = { title: routed.data.extracted_target, type: "unknown", qualities: [], themes: [], whatLiked: cleanMessage };
        }
      }

      // Reuse the exact existing recommendations handler in-process (no HTTP self-request)
      const recReq = new Request("http://internal/api/recommendations", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(req.headers.get("user-agent") ? { "user-agent": req.headers.get("user-agent") } : {}),
          ...(req.headers.get("x-forwarded-for") ? { "x-forwarded-for": req.headers.get("x-forwarded-for") } : {}),
        },
        body: JSON.stringify({
          userId,
          lang,
          friction: "not_sure",
          feeling: "relax",
          genres: Array.isArray(bookContext.genres) ? bookContext.genres : [],
          dailyMinutes: Number.isFinite(Number(bookContext.timeToday)) ? Number(bookContext.timeToday) : 15,
          excludeIds: Array.isArray(body.excludeIds) ? body.excludeIds : [],
          note: combinedProblem,
          enjoyedMeta: enrichedMeta,
        }),
      });
      const recRes = await recommendationsPost(recReq);
      const recData = await recRes.json().catch(() => ({}));
      return NextResponse.json(
        {
          distress: Boolean(recData.distress),
          ...(recData.distress
            ? { emergency: recData.emergency, helpline: recData.helpline, supportMessage: recData.supportMessage }
            : {}),
          piiRedacted: !pii.safe,
          intent: "recommend",
          needs_clarification: false,
          clarification_question: optionalFollowUp,
          data: recData.distress ? null : recData,
          routing: routingMeta,
        },
        { status: recRes.ok ? 200 : recRes.status }
      );
    }

    // general_reading
    const general = await callSarvam({
      lang,
      purpose: "general_reading",
      userMessage: cleanMessage,
    });
    if (dbReady) {
      await queryWithRetry(INSERT_AI_USAGE_SQL, [
        userId,
        anonKey,
        "general_reading",
        general.promptTokens,
        general.completionTokens,
      ]).catch(() => {});
    }
    return NextResponse.json({
      distress: false,
      piiRedacted: !pii.safe,
      intent: "general_reading",
      needs_clarification: false,
      clarification_question: null,
      data: { reply: general.reply },
      routing: routingMeta,
    });
  } catch (err) {
    console.error("[ask-saar] dispatch error:", err?.message);
    return NextResponse.json({ error: "Could not handle your request right now." }, { status: 500 });
  }
}
