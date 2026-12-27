import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { queryWithRetry } from "../../../phase-2/lib/pg_pool.mjs";
import { filterPii } from "../../../phase-2/pii_filter.mjs";
import { detectDistress } from "../../../phase-2/distress_filter.mjs";
import { embedTexts, formatQueryForEmbedding, toPgVectorLiteral } from "../../../phase-3/embeddings.mjs";
import { getCachedRec, rerankWithSarvam, setCachedRec } from "../../../phase-3/rec_reranker.mjs";
import { buildCoverUrl } from "../../../phase-2/lib/auth.mjs";
import {
  checkSpendCap,
  hashAnonIdentifier,
  INSERT_AI_USAGE_SQL,
  SELECT_ANON_DAILY_TOKENS_SQL,
  SELECT_GLOBAL_DAILY_TOKENS_SQL,
  SELECT_USER_DAILY_TOKENS_SQL,
} from "../../../phase-3/usage_guard.mjs";
export { selectRecommendableBooks } from "../../../phase-2/lib/recommendations.mjs";

function computeDailyGoal({ friction, dailyMinutes }) {
  const mins = Number(dailyMinutes) || 10;

  if (mins <= 5 || ["before_begin", "first_pages", "slow_hard", "find_time", "distracted"].includes(friction)) {
    return {
      dailyGoalPages: 2,
      goalReason: "Tiny start (2 pages) — small enough to get past the hardest first lines.",
    };
  }
  if (["after_break", "not_sure", "routine", "pick_book"].includes(friction) || mins <= 10) {
    return {
      dailyGoalPages: 3,
      goalReason: "Light start (3 pages) — easy to finish even when your day changes.",
    };
  }
  if (mins <= 15 || ["halfway", "lose_interest"].includes(friction)) {
    return {
      dailyGoalPages: 5,
      goalReason: "Steady pace (5 pages) — enough to move the story forward in 15 minutes.",
    };
  }
  return {
    dailyGoalPages: 10,
    goalReason: "Daily pace (10 pages) — fitted to your 30-minute reading time.",
  };
}

function getAnonKey(req) {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ua = req.headers.get("user-agent") ?? "";
  return hashAnonIdentifier(`${forwarded || "local"}::${ua}`);
}

function attachCover(book, reason = "", matchType = "close") {
  return {
    ...book,
    reason,
    matchType,
    coverUrl: buildCoverUrl(book.cover_id),
  };
}

/**
 * POST /api/recommendations (Phase C)
 * - PII filter -> Distress check (returns 112 + Tele-MANAS 14416, skips recs)
 * - Genre is a SOFT preference when free text (`note`) is present (hard filter only when note is empty)
 * - Excludes books whose `content_note` matches any `avoid` tag
 * - Ranks top 10 via pgvector cosine similarity -> Sarvam picks up to 3 (fewer if weak match)
 */
export async function POST(req) {
  const {
    userId = null,
    lang = "en",
    lastRead = "six_months",
    feeling = "comfort",
    friction = "focus",
    dailyMinutes = 10,
    genres = [],
    avoid = [],
    excludeIds = [],
    note = "",
    enjoyedMeta = null,
  } = (await req.json()) ?? {};

  const normalizedLang = lang === "hi" ? "hi" : "en";
  const rawEnjoyedTitle = enjoyedMeta?.title ? String(enjoyedMeta.title).trim() : "";
  const rawEnjoyedSetting = enjoyedMeta?.setting ? String(enjoyedMeta.setting).trim() : "";
  const rawWhatLiked = enjoyedMeta?.whatLiked ? String(enjoyedMeta.whatLiked).trim() : "";
  const rawQualities = Array.isArray(enjoyedMeta?.qualities)
    ? enjoyedMeta.qualities.map((q) => String(q ?? "").trim()).filter(Boolean).slice(0, 4)
    : [];
  const pii = filterPii([note, rawEnjoyedTitle, rawEnjoyedSetting, rawWhatLiked].filter(Boolean).join(". "));
  const cleanNote = pii.sanitized.trim();
  const cleanEnjoyed = rawEnjoyedTitle
    ? {
        title: filterPii(rawEnjoyedTitle).sanitized.trim(),
        type: String(enjoyedMeta?.type ?? "unknown").trim(),
        setting: rawEnjoyedSetting ? filterPii(rawEnjoyedSetting).sanitized.trim() : "",
        qualities: rawQualities.map((q) => filterPii(q).sanitized.trim()).filter(Boolean),
        whatLiked: rawWhatLiked ? filterPii(rawWhatLiked).sanitized.trim() : "",
      }
    : null;
  const semanticParts = [
    cleanEnjoyed?.setting ? `setting: ${cleanEnjoyed.setting}` : "",
    ...(cleanEnjoyed?.qualities ?? []),
    cleanEnjoyed?.whatLiked ?? "",
    cleanNote,
  ].filter(Boolean);
  const semanticQuery = semanticParts.join(". ");

  const distressCheck = detectDistress(cleanNote);
  if (distressCheck.distress) {
    return NextResponse.json({
      distress: true,
      emergency: distressCheck.emergency,
      helpline: distressCheck.helpline,
      supportMessage: distressCheck.message[normalizedLang],
      piiRedacted: !pii.safe,
      picks: [],
      tokensUsed: { prompt: 0, completion: 0 },
    });
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    return NextResponse.json({ error: "Missing DATABASE_URL." }, { status: 500 });
  }

  const cleanGenres = Array.isArray(genres) ? genres.filter(Boolean).sort() : [];
  const cleanAvoid = Array.isArray(avoid) ? avoid.filter(Boolean).map((a) => String(a).toLowerCase()) : [];
  const cleanExclude = Array.isArray(excludeIds) ? excludeIds.filter(Boolean) : [];
  const preferShort = dailyMinutes <= 10 || ["sleepy", "focus", "guilt"].includes(friction);
  const { dailyGoalPages, goalReason } = computeDailyGoal({ lastRead, feeling, friction, dailyMinutes });
  const profile = { lastRead, feeling, friction, dailyMinutes, genres: cleanGenres, avoid: cleanAvoid };

  try {
    const client = { query: queryWithRetry };

    const params = [normalizedLang];
    const where = [
      "owner_id IS NULL",
      "is_recommendable = true",
      "language = $1",
      "page_count IS NOT NULL AND page_count > 0",
      "summary IS NOT NULL AND btrim(summary) <> ''",
      "array_length(genres, 1) > 0",
    ];

    // Genre is a HARD filter ONLY when there is NO free-text note.
    // When free text exists, genre is a SOFT preference so great semantic matches are never missed.
    if (cleanGenres.length > 0 && !cleanNote) {
      params.push(cleanGenres);
      where.push(`genres && $${params.length}::text[]`);
    }

    if (cleanExclude.length > 0) {
      params.push(cleanExclude);
      where.push(`NOT (id = ANY($${params.length}::uuid[]))`);
    }

    // Filter out books matching any user-selected "things to avoid" content note
    for (const term of cleanAvoid) {
      params.push(`%${term}%`);
      where.push(`COALESCE(lower(content_note), '') NOT LIKE $${params.length}`);
    }

    let queryVectorLiteral = null;
    let embedTokens = 0;

    if (cleanNote && process.env.SARVAM_API_KEY) {
      try {
        const isAnonymous = !userId;
        const anonKey = isAnonymous ? getAnonKey(req) : null;
        const globalRes = await client.query(SELECT_GLOBAL_DAILY_TOKENS_SQL);
        const callerRes = isAnonymous
          ? await client.query(SELECT_ANON_DAILY_TOKENS_SQL, [anonKey])
          : await client.query(SELECT_USER_DAILY_TOKENS_SQL, [userId]);
        const capCheck = checkSpendCap({
          isAnonymous,
          callerTokensToday: callerRes.rows[0]?.total_tokens ?? 0,
          globalTokensToday: globalRes.rows[0]?.total_tokens ?? 0,
        });
        if (capCheck.allowed) {
          const emb = await embedTexts([formatQueryForEmbedding(semanticQuery || cleanNote)]);
          queryVectorLiteral = toPgVectorLiteral(emb.vectors[0]);
          embedTokens = emb.promptTokens;
          await client.query(INSERT_AI_USAGE_SQL, [userId, anonKey, "rec_query_embed", embedTokens, 0]);
        }
      } catch {
        queryVectorLiteral = null;
      }
    }

    let candidatesRes;
    if (queryVectorLiteral) {
      params.push(queryVectorLiteral);
      const vecIdx = params.length;
      candidatesRes = await client.query(
        `SELECT id, isbn10, cover_id, title, author, language, page_count, format, summary, genres, source, content_note
         FROM books
         WHERE ${where.join(" AND ")}
         ORDER BY (embedding IS NULL) ASC, embedding <=> $${vecIdx}::vector ASC
         LIMIT 30`,
        params
      );
    } else {
      const orderBy = preferShort ? "page_count ASC, title ASC" : "title ASC";
      candidatesRes = await client.query(
        `SELECT id, isbn10, cover_id, title, author, language, page_count, format, summary, genres, source, content_note
         FROM books
         WHERE ${where.join(" AND ")}
         ORDER BY ${orderBy}
         LIMIT 30`,
        params
      );
    }

    const candidates = candidatesRes.rows;
    if (candidates.length === 0) {
      return NextResponse.json({
        distress: false,
        picks: [],
        preferShort,
        dailyGoalPages,
        goalReason,
        piiRedacted: !pii.safe,
        cached: false,
        fallback: false,
        tokensUsed: { prompt: embedTokens, completion: 0 },
      });
    }

    const cacheKey = crypto
      .createHash("sha256")
      .update(JSON.stringify({ lang: normalizedLang, profile, cleanNote, cleanEnjoyed, ids: candidates.map((c) => c.id) }))
      .digest("hex");

    const cached = getCachedRec(cacheKey);
    if (cached) {
      return NextResponse.json({
        ...cached,
        piiRedacted: !pii.safe,
        cached: true,
        tokensUsed: { prompt: 0, completion: 0 },
      });
    }

    let picks = candidates.slice(0, Math.min(3, candidates.length)).map((b) => attachCover(b, "", "close"));
    let noCloseMatch = false;
    let fallback = true;
    let promptTokens = embedTokens;
    let completionTokens = 0;

    if (process.env.SARVAM_API_KEY) {
      try {
        const isAnonymous = !userId;
        const anonKey = isAnonymous ? getAnonKey(req) : null;
        const globalRes = await client.query(SELECT_GLOBAL_DAILY_TOKENS_SQL);
        const callerRes = isAnonymous
          ? await client.query(SELECT_ANON_DAILY_TOKENS_SQL, [anonKey])
          : await client.query(SELECT_USER_DAILY_TOKENS_SQL, [userId]);
        const capCheck = checkSpendCap({
          isAnonymous,
          callerTokensToday: callerRes.rows[0]?.total_tokens ?? 0,
          globalTokensToday: globalRes.rows[0]?.total_tokens ?? 0,
        });
        if (capCheck.allowed) {
          const reranked = await rerankWithSarvam({
            lang: normalizedLang,
            profile,
            note: cleanNote,
            enjoyed: cleanEnjoyed,
            candidates,
          });
          promptTokens += reranked.promptTokens;
          completionTokens += reranked.completionTokens;
          await client.query(INSERT_AI_USAGE_SQL, [
            userId,
            anonKey,
            "rec_reason",
            reranked.promptTokens,
            reranked.completionTokens,
          ]);
          if (reranked.valid) {
            picks = reranked.picks.map(({ book, reason, matchType }) => attachCover(book, reason, matchType));
            noCloseMatch = Boolean(reranked.noCloseMatch);
            fallback = false;
          }
        }
      } catch {
        fallback = true;
      }
    }

    const payload = { distress: false, noCloseMatch, picks, preferShort, dailyGoalPages, goalReason, fallback };
    if (!fallback) setCachedRec(cacheKey, payload);

    return NextResponse.json({
      ...payload,
      piiRedacted: !pii.safe,
      cached: false,
      tokensUsed: { prompt: promptTokens, completion: completionTokens },
    });
  } catch (err) {
    console.error("[recommendations] DB/API error:", err?.message);
    return NextResponse.json(
      { error: "Could not reach our book library just now. Please tap Retry." },
      { status: 500 }
    );
  }
}
