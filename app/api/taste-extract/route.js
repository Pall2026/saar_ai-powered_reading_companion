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

const IMAGE_UA =
  process.env.OPEN_LIBRARY_USER_AGENT ||
  "SaarReadingCompanion/0.1 (single-title-lookup; contact: team@saar.local)";

async function fetchWithTimeout(url, opts = {}, ms = 2500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...opts, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTasteImageUrl(title, type) {
  const cleanTitle = String(title ?? "").trim();
  if (!cleanTitle || type === "unknown") return null;

  try {
    if (type === "book") {
      const res = await fetchWithTimeout(
        `https://openlibrary.org/search.json?title=${encodeURIComponent(cleanTitle)}&limit=1&fields=cover_i`,
        { headers: { "User-Agent": IMAGE_UA } }
      );
      if (res.ok) {
        const data = await res.json();
        const coverId = data?.docs?.[0]?.cover_i;
        if (Number.isInteger(coverId) && coverId > 0) {
          return `https://covers.openlibrary.org/b/id/${coverId}-M.jpg?default=false`;
        }
      }
    }

    if (type === "series") {
      const res = await fetchWithTimeout(
        `https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(cleanTitle)}`,
        { headers: { "User-Agent": IMAGE_UA } }
      );
      if (res.ok) {
        const show = await res.json();
        const img = show?.image?.medium || show?.image?.original;
        if (typeof img === "string" && img.startsWith("http")) {
          return img.replace(/^http:\/\//i, "https://");
        }
      }
    }

    // Fallback for films, videos/channels, or when primary source misses
    const wikiRes = await fetchWithTimeout(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(cleanTitle.replace(/\s+/g, "_"))}`,
      { headers: { "User-Agent": IMAGE_UA } }
    );
    if (wikiRes.ok) {
      const wiki = await wikiRes.json();
      const thumb = wiki?.thumbnail?.source;
      if (typeof thumb === "string" && thumb.startsWith("https://")) {
        return thumb;
      }
    }
  } catch {
    return null;
  }
  return null;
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

    const imageUrl = await fetchTasteImageUrl(result.data.title, result.data.type);

    return NextResponse.json({
      ...result.data,
      imageUrl,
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
