import { NextResponse } from "next/server";
import { queryWithRetry } from "../../../phase-2/lib/pg_pool.mjs";
import { filterPii } from "../../../phase-2/pii_filter.mjs";
import { detectDistress } from "../../../phase-2/distress_filter.mjs";
import { extractTasteWithSarvam } from "../../../phase-3/taste_extractor.mjs";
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

function makeFallback(title) {
  return {
    title,
    type: "unknown",
    confidence: "low",
    qualities: [],
    distress: false,
    fallback: true,
  };
}

/**
 * POST /api/taste-extract
 * Screen 4: classifies what the reader enjoyed lately into structured JSON:
 * { title, type, confidence, qualities (max 4) }.
 * - PII & distress checks run first.
 * - Spend cap enforced & tokens logged to ai_usage.
 * - On AI failure, returns graceful fallback with the typed text.
 */
export async function POST(req) {
  const body = (await req.json().catch(() => ({}))) ?? {};
  const userId = body.userId || null;
  const rawText = String(body.text ?? "").trim();

  if (!rawText) {
    return NextResponse.json({
      title: "",
      type: "unknown",
      confidence: "low",
      qualities: [],
      distress: false,
      fallback: false,
      piiRedacted: false,
      tokensUsed: { prompt: 0, completion: 0 },
    });
  }

  // 1. PII filter first
  const pii = filterPii(rawText);
  const cleanText = pii.sanitized.trim();

  // 2. Distress check next
  const distressCheck = detectDistress(cleanText);
  if (distressCheck.distress) {
    return NextResponse.json({
      distress: true,
      emergency: distressCheck.emergency,
      helpline: distressCheck.helpline,
      supportMessage: distressCheck.message.en,
      piiRedacted: !pii.safe,
      tokensUsed: { prompt: 0, completion: 0 },
    });
  }

  if (!process.env.SARVAM_API_KEY) {
    console.warn("[taste-extract] reason=missing_api_key");
    return NextResponse.json({
      ...makeFallback(cleanText),
      piiRedacted: !pii.safe,
      tokensUsed: { prompt: 0, completion: 0 },
    });
  }

  // 3. Spend cap check (isolated so DB issues don't hide the real error)
  const isAnonymous = !userId;
  let anonKey = null;
  if (process.env.DATABASE_URL) {
    try {
      anonKey = isAnonymous ? getAnonKey(req) : null;
      const globalRes = await queryWithRetry(SELECT_GLOBAL_DAILY_TOKENS_SQL);
      const callerRes = isAnonymous
        ? await queryWithRetry(SELECT_ANON_DAILY_TOKENS_SQL, [anonKey])
        : await queryWithRetry(SELECT_USER_DAILY_TOKENS_SQL, [userId]);

      const capCheck = checkSpendCap({
        isAnonymous,
        callerTokensToday: callerRes.rows[0]?.total_tokens ?? 0,
        globalTokensToday: globalRes.rows[0]?.total_tokens ?? 0,
      });

      if (!capCheck.allowed) {
        console.warn("[taste-extract] reason=cap_reached", { scope: capCheck.reason });
        return NextResponse.json({
          ...makeFallback(cleanText),
          piiRedacted: !pii.safe,
          tokensUsed: { prompt: 0, completion: 0 },
        });
      }
    } catch (dbErr) {
      console.warn("[taste-extract] cap check skipped:", dbErr?.code || dbErr?.message);
    }
  }

  // 4. Call Sarvam
  try {
    const result = await extractTasteWithSarvam({ text: cleanText });

    if (process.env.DATABASE_URL) {
      try {
        await queryWithRetry(INSERT_AI_USAGE_SQL, [
          userId,
          anonKey,
          "taste_extract",
          result.promptTokens,
          result.completionTokens,
        ]);
      } catch (logErr) {
        console.warn("[taste-extract] usage log skipped:", logErr?.code || logErr?.message);
      }
    }

    if (!result.valid) {
      console.warn("[taste-extract] reason=invalid_reply", { error: result.error, retried: result.retried });
      return NextResponse.json({
        ...makeFallback(cleanText),
        piiRedacted: !pii.safe,
        retried: result.retried,
        tokensUsed: { prompt: result.promptTokens, completion: result.completionTokens },
      });
    }

    return NextResponse.json({
      ...result.data,
      distress: false,
      fallback: false,
      piiRedacted: !pii.safe,
      retried: result.retried,
      tokensUsed: { prompt: result.promptTokens, completion: result.completionTokens },
    });
  } catch (aiErr) {
    const reason = aiErr?.name === "AbortError" ? "timeout" : "sarvam_error";
    console.error("[taste-extract] reason=" + reason, {
      status: aiErr?.message?.match(/HTTP (\d+)/)?.[1] ?? null,
    });
    return NextResponse.json({
      ...makeFallback(cleanText),
      piiRedacted: !pii.safe,
      tokensUsed: { prompt: 0, completion: 0 },
    });
  }
}
