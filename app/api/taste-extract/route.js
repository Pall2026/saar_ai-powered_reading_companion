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

function stripHtml(html = "") {
  return String(html || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeTitle(s = "") {
  return String(s || "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/^(the|a|an)\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
  }
  return dp[a.length][b.length];
}

/**
 * Checks whether a candidate title genuinely matches the user's query
 * (allows minor typos like "Murderers" vs "Murders", rejects partial mismatches
 * like "The English" for "English Vinglish").
 */
function titlesMatch(query, candidate) {
  const q = normalizeTitle(query);
  const c = normalizeTitle(candidate);
  if (!q || !c) return false;
  if (q === c) return true;
  const maxLen = Math.max(q.length, c.length);
  const sim = 1 - levenshtein(q, c) / maxLen;
  return sim >= 0.78;
}

/**
 * Fetches verified media metadata (poster + synopsis + genres) for ANY movie, series, or book.
 * Never hardcodes any title. Validates candidate titles so wrong-title results never poison Sarvam.
 */
async function fetchMediaMetadata(title, type = "unknown") {
  const rawTitle = String(title ?? "").trim();
  const typeHint = /\b(movie|film)\b/i.test(rawTitle)
    ? "film"
    : /\b(web\s*series|tv\s*show|series|show)\b/i.test(rawTitle)
      ? "series"
      : /\b(book|novel)\b/i.test(rawTitle)
        ? "book"
        : type;
  const cleanTitle = rawTitle
    .replace(/\b(movie|film|web\s*series|tv\s*show|series|show|book|novel)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleanTitle) return { imageUrl: null, synopsis: "", genres: [], source: "none" };
  const effectiveType = typeHint || type;

  let imageUrl = null;
  let synopsis = "";
  let genres = [];
  let source = "none";

  try {
    if (effectiveType === "series" || effectiveType === "unknown") {
      const res = await fetchWithTimeout(
        `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(cleanTitle)}`,
        { headers: { "User-Agent": IMAGE_UA } }
      );
      if (res.ok) {
        const list = await res.json();
        const match = Array.isArray(list)
          ? list.find((item) => item?.show?.name && titlesMatch(cleanTitle, item.show.name))
          : null;
        const show = match?.show ?? null;
        if (show?.name) {
          const img = show?.image?.medium || show?.image?.original;
          if (typeof img === "string" && img.startsWith("http")) {
            imageUrl = img.replace(/^http:\/\//i, "https://");
          }
          if (show.summary) {
            synopsis = stripHtml(show.summary).slice(0, 700);
            source = "tvmaze";
          }
          if (Array.isArray(show.genres)) {
            genres = show.genres.slice(0, 5);
          }
        }
      }
    }

    if (type === "book") {
      const res = await fetchWithTimeout(
        `https://openlibrary.org/search.json?title=${encodeURIComponent(cleanTitle)}&limit=3&fields=title,cover_i,subject`,
        { headers: { "User-Agent": IMAGE_UA } }
      );
      if (res.ok) {
        const data = await res.json();
        const docs = Array.isArray(data?.docs) ? data.docs : [];
        const doc = docs.find((d) => d?.title && titlesMatch(cleanTitle, d.title)) || docs[0];
        if (doc && titlesMatch(cleanTitle, doc.title || cleanTitle)) {
          if (Number.isInteger(doc?.cover_i) && doc.cover_i > 0) {
            imageUrl = `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg?default=false`;
          }
          if (Array.isArray(doc?.subject)) {
            genres = doc.subject.slice(0, 5);
          }
          source = "openlibrary";
        }
      }
    }

    if (!synopsis || !imageUrl) {
      const wikiRes = await fetchWithTimeout(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(cleanTitle.replace(/\s+/g, "_"))}`,
        { headers: { "User-Agent": IMAGE_UA } }
      );
      if (wikiRes.ok) {
        const wiki = await wikiRes.json();
        if (wiki?.type !== "disambiguation") {
          if (!imageUrl && typeof wiki?.thumbnail?.source === "string" && wiki.thumbnail.source.startsWith("https://")) {
            imageUrl = wiki.thumbnail.source;
          }
          if (!synopsis && typeof wiki?.extract === "string" && wiki.extract.trim()) {
            synopsis = wiki.extract.trim().slice(0, 700);
            source = "wikipedia";
          }
        }
      }
    }

    if (!synopsis || !imageUrl) {
      const searchHint =
        effectiveType === "film"
          ? `${cleanTitle} film`
          : effectiveType === "series"
            ? `${cleanTitle} TV series`
            : effectiveType === "book"
              ? `${cleanTitle} novel book`
              : cleanTitle;
      const wikiSearch = await fetchWithTimeout(
        `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(searchHint)}&gsrlimit=5&prop=pageimages|extracts&exintro=1&explaintext=1&exchars=650&piprop=thumbnail&pithumbsize=300&format=json`,
        { headers: { "User-Agent": IMAGE_UA } }
      );
      if (wikiSearch.ok) {
        const ws = await wikiSearch.json();
        const pages = ws?.query?.pages ? Object.values(ws.query.pages) : [];
        const stripParen = (t = "") => String(t).replace(/\s*\([^)]*\)\s*/g, " ").trim();
        const page = pages.find((p) => p?.title && titlesMatch(cleanTitle, stripParen(p.title)));
        if (page) {
          if (!imageUrl && typeof page?.thumbnail?.source === "string" && page.thumbnail.source.startsWith("https://")) {
            imageUrl = page.thumbnail.source;
          }
          if (!synopsis && typeof page?.extract === "string" && page.extract.trim()) {
            synopsis = page.extract.trim().slice(0, 700);
            source = "wikipedia";
          }
        }
      }
    }
  } catch {
    return { imageUrl, synopsis, genres, source };
  }

  return { imageUrl, synopsis, genres, source };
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

  // 4. Fetch verified metadata FIRST so Sarvam extracts themes/tone/character arc from real synopsis
  try {
    const preMeta = await fetchMediaMetadata(cleanText, "unknown");
    const result = await extractTasteWithSarvam({
      text: cleanText,
      mediaContext: preMeta.synopsis ? preMeta : null,
    });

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

    let imageUrl = preMeta.imageUrl;
    let metadataSource = preMeta.source;
    if (!imageUrl && result.data.type !== "unknown") {
      const postMeta = await fetchMediaMetadata(result.data.title, result.data.type);
      imageUrl = postMeta.imageUrl;
      if (metadataSource === "none") metadataSource = postMeta.source;
    }

    return NextResponse.json({
      ...result.data,
      imageUrl,
      metadataSource,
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
