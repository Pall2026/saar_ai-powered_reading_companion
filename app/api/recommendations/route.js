import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { queryWithRetry } from "../../../phase-2/lib/pg_pool.mjs";
import { filterPii } from "../../../phase-2/pii_filter.mjs";
import { detectDistress } from "../../../phase-2/distress_filter.mjs";
import { embedTexts, formatQueryForEmbedding, toPgVectorLiteral } from "../../../phase-3/embeddings.mjs";
import {
  buildSafeFactualReason,
  finalizeRecommendationPicks,
  getCachedRec,
  rerankWithSarvam,
  setCachedRec,
} from "../../../phase-3/rec_reranker.mjs";
import {
  buildRecommendationEmbeddingQuery,
  evaluatePerRecommendationWithPrism,
  evaluateRecommendationsWithPrism,
  isReasonDuplicateOfSummary,
} from "../../../phase-3/rec_prism_evaluator.mjs";
import { buildCoverUrl, SESSION_COOKIE_NAME, verifySessionToken } from "../../../phase-2/lib/auth.mjs";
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
  const mins = Number(dailyMinutes) || 15;
  const estPages = Math.max(1, Math.round(mins * 0.33));

  if (mins <= 5 || ["before_begin", "first_pages", "slow_hard", "find_time", "distracted"].includes(friction)) {
    const pages = Math.min(estPages, 2);
    return {
      dailyMinutes: mins,
      dailyGoalPages: pages,
      goalReason: `Around ${pages} ${pages === 1 ? "page" : "pages"} in ${mins} minutes — small enough to start calmly.`,
    };
  }
  if (mins <= 10 || ["after_break", "not_sure", "routine", "pick_book"].includes(friction)) {
    return {
      dailyMinutes: mins,
      dailyGoalPages: Math.max(2, Math.min(estPages, 3)),
      goalReason: `Around ${Math.max(2, Math.min(estPages, 3))} pages in ${mins} minutes — easy to fit into your day.`,
    };
  }
  if (mins <= 15) {
    return {
      dailyMinutes: 15,
      dailyGoalPages: 5,
      goalReason: "Read at your own pace. You don't have to reach exactly 5 pages to make progress.",
    };
  }
  if (mins <= 30) {
    return {
      dailyMinutes: 30,
      dailyGoalPages: 10,
      goalReason: "Read at your own pace. You don't have to reach exactly 10 pages to make progress.",
    };
  }
  return {
    dailyMinutes: mins,
    dailyGoalPages: estPages,
    goalReason: `Read at your own pace. You don't have to reach exactly ${estPages} pages to make progress.`,
  };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const FICTION_GENRES = new Set([
  "light_fiction",
  "thriller",
  "short_stories",
  "mythology_epic",
  "historical_fiction",
  "fantasy_scifi",
  "romance",
  "dystopian",
  "horror",
  "action_adventure",
  "magical_realism",
  "literary_fiction",
  "poetry_drama",
  "graphic_novels_manga",
  "political_satire",
  "hindi_classics",
]);

const NON_FICTION_GENRES = new Set([
  "self_growth",
  "biography",
  "business",
  "history_science",
  "food_travel_arts",
]);

function isBroadGenreBoundary(cleanGenres) {
  if (!Array.isArray(cleanGenres) || cleanGenres.length === 0) return false;
  const allFiction = cleanGenres.every((g) => FICTION_GENRES.has(g));
  const allNonFiction = cleanGenres.every((g) => NON_FICTION_GENRES.has(g));
  return allFiction || allNonFiction;
}

function parseHindiPilotAllowlist(raw = process.env.HINDI_PILOT_USER_IDS) {
  if (!raw || typeof raw !== "string") return new Set();
  const ids = new Set();
  for (const entry of raw.split(",")) {
    const trimmed = entry.trim().toLowerCase();
    if (UUID_RE.test(trimmed)) ids.add(trimmed);
  }
  return ids;
}

async function getSessionUser() {
  try {
    const store = await cookies();
    const token = store.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return null;
    const session = verifySessionToken(token);
    if (!session?.userId || typeof session.userId !== "string") return null;
    const normalizedId = session.userId.trim().toLowerCase();
    if (!UUID_RE.test(normalizedId)) return null;
    return { ...session, userId: normalizedId };
  } catch {
    return null;
  }
}

function getAnonKey(req) {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ua = req.headers.get("user-agent") ?? "";
  return hashAnonIdentifier(`${forwarded || "local"}::${ua}`);
}

function attachCover(book, reason = "", matchType = "closely_related", extra = {}) {
  return {
    ...book,
    reason,
    matchType,
    ...extra,
    coverUrl: buildCoverUrl(book.cover_id),
  };
}

/**
 * POST /api/recommendations (Phase C)
 * - PII filter -> Distress check (returns 112 + Tele-MANAS 14416, skips recs)
 * - Genre is a SOFT preference when free text (`note`) is present (hard filter only when note is empty)
 * - Ignores any legacy `avoid` choices; keeps `content_note` visible on recommendation cards
 * - Ranks top 30 via pgvector cosine similarity -> Sarvam picks up to 3 (fewer if weak match)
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
    excludeIds = [],
    note = "",
    enjoyedMeta = null,
  } = (await req.json()) ?? {};

  const normalizedLang = lang === "hi" ? "hi" : "en";
  const session = await getSessionUser();
  const hindiPilotAllowlist = parseHindiPilotAllowlist();
  const isHindiPilot =
    normalizedLang === "hi" &&
    Boolean(session?.userId) &&
    hindiPilotAllowlist.has(session.userId);
  const rawEnjoyedTitle = enjoyedMeta?.title ? String(enjoyedMeta.title).trim() : "";
  const rawEnjoyedSetting = enjoyedMeta?.setting ? String(enjoyedMeta.setting).trim() : "";
  const rawWhatLiked = enjoyedMeta?.whatLiked ? String(enjoyedMeta.whatLiked).trim() : "";
  const rawQualities = Array.isArray(enjoyedMeta?.qualities)
    ? enjoyedMeta.qualities.map((q) => String(q ?? "").trim()).filter(Boolean).slice(0, 4)
    : [];
  const rawThemes = Array.isArray(enjoyedMeta?.themes)
    ? enjoyedMeta.themes.map((q) => String(q ?? "").trim()).filter(Boolean).slice(0, 4)
    : [];
  const rawEmotionalTone = enjoyedMeta?.emotional_tone ? String(enjoyedMeta.emotional_tone).trim() : "";
  const rawCharJourney = enjoyedMeta?.character_journey ? String(enjoyedMeta.character_journey).trim() : "";
  const rawStyle = enjoyedMeta?.storytelling_style ? String(enjoyedMeta.storytelling_style).trim() : "";
  const rawSubgenre = enjoyedMeta?.subgenre ? String(enjoyedMeta.subgenre).trim() : "";
  const rawPrimaryGenre = enjoyedMeta?.primary_genre ? String(enjoyedMeta.primary_genre).trim() : "";
  const rawCoreTheme = enjoyedMeta?.core_theme ? String(enjoyedMeta.core_theme).trim() : "";
  const rawPremise = enjoyedMeta?.narrative_premise ? String(enjoyedMeta.narrative_premise).trim() : "";
  const pii = filterPii([note, rawEnjoyedTitle, rawEnjoyedSetting, rawWhatLiked].filter(Boolean).join(". "));
  const cleanNote = pii.sanitized.trim();
  const cleanEnjoyed = rawEnjoyedTitle
    ? {
        title: filterPii(rawEnjoyedTitle).sanitized.trim(),
        type: String(enjoyedMeta?.type ?? "unknown").trim(),
        primary_genre: rawPrimaryGenre ? filterPii(rawPrimaryGenre).sanitized.trim() : "",
        subgenre: rawSubgenre ? filterPii(rawSubgenre).sanitized.trim() : "",
        core_theme: rawCoreTheme ? filterPii(rawCoreTheme).sanitized.trim() : "",
        narrative_premise: rawPremise ? filterPii(rawPremise).sanitized.trim() : "",
        setting: rawEnjoyedSetting ? filterPii(rawEnjoyedSetting).sanitized.trim() : "",
        qualities: rawQualities.map((q) => filterPii(q).sanitized.trim()).filter(Boolean),
        themes: rawThemes.map((q) => filterPii(q).sanitized.trim()).filter(Boolean),
        emotional_tone: rawEmotionalTone ? filterPii(rawEmotionalTone).sanitized.trim() : "",
        character_journey: rawCharJourney ? filterPii(rawCharJourney).sanitized.trim() : "",
        storytelling_style: rawStyle ? filterPii(rawStyle).sanitized.trim() : "",
        whatLiked: rawWhatLiked ? filterPii(rawWhatLiked).sanitized.trim() : "",
        ...(typeof enjoyedMeta?.preference_sufficient === "boolean"
          ? { preference_sufficient: enjoyedMeta.preference_sufficient }
          : {}),
        ...(typeof enjoyedMeta?.metadata_sufficient === "boolean"
          ? { metadata_sufficient: enjoyedMeta.metadata_sufficient }
          : {}),
      }
    : null;
  // Lead the embedding query with story substance (themes, protagonist arc, tone, style, genres)
  // rather than country/setting so vector retrieval matches the heart of the story across settings.
  const userMentionedPlace = /\b(india|indian|mumbai|delhi|kolkata|village|town|tokyo|london|paris|new york|setting|place|country|set in)\b/i.test(
    `${rawWhatLiked} ${cleanNote}`
  );
  // Strip raw movie/show title from the embedding query when we already have extracted story themes,
  // so vector retrieval matches the heart of the story rather than title/country tokens.
  const hasRichTaste =
    (cleanEnjoyed?.themes?.length ?? 0) > 0 ||
    Boolean(cleanEnjoyed?.core_theme) ||
    Boolean(cleanEnjoyed?.character_journey) ||
    Boolean(cleanEnjoyed?.narrative_premise) ||
    (cleanEnjoyed?.qualities?.length ?? 0) > 0;
  const noteForEmbedding =
    hasRichTaste && cleanEnjoyed?.title
      ? cleanNote.replace(new RegExp(cleanEnjoyed.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "ig"), "").replace(/\s+/g, " ").trim()
      : cleanNote;
  // Config C explicit-preference-first retrieval: explicit selected topics and whatLiked dominate;
  // non-generic qualities support the query; auto-extracted metadata is fallback for bare titles.
  const semanticQuery = buildRecommendationEmbeddingQuery({
    cleanEnjoyed,
    noteForEmbedding,
    userMentionedPlace,
  });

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
  const cleanExclude = Array.isArray(excludeIds) ? excludeIds.filter(Boolean) : [];
  const preferShort = dailyMinutes <= 10 || ["sleepy", "focus", "guilt"].includes(friction);
  const { dailyGoalPages, goalReason } = computeDailyGoal({ lastRead, feeling, friction, dailyMinutes });
  const profile = { lastRead, feeling, friction, dailyMinutes, genres: cleanGenres };

  try {
    const client = { query: queryWithRetry };

    const eligibilityClause = isHindiPilot
      ? "(is_recommendable = true OR (language = 'hi' AND source = 'hindi_wave1_verified'))"
      : "is_recommendable = true";

    const params = [normalizedLang];
    const where = [
      "owner_id IS NULL",
      eligibilityClause,
      "language = $1",
      "page_count IS NOT NULL AND page_count > 0",
      "summary IS NOT NULL AND btrim(summary) <> ''",
      "array_length(genres, 1) > 0",
    ];

    // Fiction / Non-fiction boundary is ALWAYS a hard filter, even when free-text note exists,
    // so choosing Fiction never returns biographies/non-fiction (and vice versa).
    // Also explicitly exclude the opposite broad category to block any future dual-tagged rows.
    const allFiction = cleanGenres.length > 0 && cleanGenres.every((g) => FICTION_GENRES.has(g));
    const allNonFiction = cleanGenres.length > 0 && cleanGenres.every((g) => NON_FICTION_GENRES.has(g));
    const excludedGenres = allFiction
      ? Array.from(NON_FICTION_GENRES)
      : allNonFiction
        ? Array.from(FICTION_GENRES)
        : [];
    const allowedGenres = isBroadGenreBoundary(cleanGenres) ? cleanGenres : [];

    const enforceGenreFilter = cleanGenres.length > 0 && (!cleanNote || isBroadGenreBoundary(cleanGenres));
    if (enforceGenreFilter) {
      params.push(cleanGenres);
      where.push(`genres && $${params.length}::text[]`);
    }
    if (excludedGenres.length > 0) {
      params.push(excludedGenres);
      where.push(`NOT (genres && $${params.length}::text[])`);
    }

    if (cleanExclude.length > 0) {
      params.push(cleanExclude);
      where.push(`NOT (id = ANY($${params.length}::uuid[]))`);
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
        `SELECT id, isbn10, cover_id, title, author, language, page_count, format, summary, genres, source, content_note,
                round((1 - (embedding <=> $${vecIdx}::vector))::numeric, 4) AS cosine_sim
         FROM books
         WHERE ${where.join(" AND ")}
         ORDER BY (embedding IS NULL) ASC, embedding <=> $${vecIdx}::vector ASC
         LIMIT 20`,
        params
      );
    } else {
      const orderBy = preferShort ? "page_count ASC, title ASC" : "title ASC";
      candidatesRes = await client.query(
        `SELECT id, isbn10, cover_id, title, author, language, page_count, format, summary, genres, source, content_note
         FROM books
         WHERE ${where.join(" AND ")}
         ORDER BY ${orderBy}
         LIMIT 20`,
        params
      );
    }

    const candidates = candidatesRes.rows.map((row, idx) => ({
      ...row,
      retrievalRank: idx + 1,
      ...(row.cosine_sim !== undefined && row.cosine_sim !== null ? { cosineSimilarity: Number(row.cosine_sim) } : {}),
    }));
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
      .update(
        JSON.stringify({
          lang: normalizedLang,
          hindiPilot: isHindiPilot,
          profile,
          cleanNote,
          cleanEnjoyed,
          ids: candidates.map((c) => c.id),
        })
      )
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

    let picks = candidates.slice(0, Math.min(3, candidates.length)).map((b) => attachCover(b, buildSafeFactualReason(b, cleanEnjoyed, { matchType: "something_different" }), "something_different"));
    let noCloseMatch = false;
    let fallback = true;
    let prismStatus = "not_run";
    let prismApproved = false;
    let firstAttemptPass = false;
    let retryPass = false;
    let finalFallback = true;
    let prismEval = null;
    let retried = false;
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
          let reranked = await rerankWithSarvam({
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
            const hasDuplicate = reranked.picks.some(({ book, reason }) =>
              isReasonDuplicateOfSummary(reason, book?.summary)
            );
            const readerCtx = {
              preferredGenres: cleanGenres,
              dailyMinutes: profile.dailyMinutes,
              enjoyed: cleanEnjoyed,
              note: cleanNote,
            };
            const mediaEvidence = cleanEnjoyed?.title
              ? {
                  title: cleanEnjoyed.title,
                  type: cleanEnjoyed.type || "unknown",
                  synopsis: typeof enjoyedMeta?.synopsis === "string" ? enjoyedMeta.synopsis.slice(0, 700) : "",
                  genres: Array.isArray(enjoyedMeta?.mediaGenres) ? enjoyedMeta.mediaGenres.slice(0, 5) : [],
                  source: typeof enjoyedMeta?.metadataSource === "string" ? enjoyedMeta.metadataSource : "none",
                }
              : null;

            let ev = await evaluateRecommendationsWithPrism({
              reader: readerCtx,
              mediaEvidence,
              picks: reranked.picks,
            });
            if (ev.inputTokens > 0) {
              promptTokens += ev.inputTokens;
              await client.query(INSERT_AI_USAGE_SQL, [
                userId,
                anonKey,
                "rec_prism_eval",
                ev.inputTokens,
                0,
              ]).catch(() => {});
            }

            if (ev.available && ev.pass && !hasDuplicate) {
              firstAttemptPass = true;
            }

            const failedDuplicateOrPrism = hasDuplicate || (ev.available && !ev.pass);
            if (failedDuplicateOrPrism) {
              retried = true;
              const retryReason = hasDuplicate
                ? "reason_repeated_summary"
                : `prism_failed:${ev.failedCriteria.join(",")}`;
              const reranked2 = await rerankWithSarvam({
                lang: normalizedLang,
                profile,
                note: cleanNote,
                enjoyed: cleanEnjoyed,
                candidates,
                isRetry: true,
                retryReason,
                previousPicks: reranked.picks,
              });
              promptTokens += reranked2.promptTokens;
              completionTokens += reranked2.completionTokens;
              await client.query(INSERT_AI_USAGE_SQL, [
                userId,
                anonKey,
                "rec_reason",
                reranked2.promptTokens,
                reranked2.completionTokens,
              ]).catch(() => {});

              if (reranked2.valid) {
                reranked = reranked2;
                ev = await evaluateRecommendationsWithPrism({
                  reader: readerCtx,
                  mediaEvidence,
                  picks: reranked.picks,
                });
                if (ev.inputTokens > 0) {
                  promptTokens += ev.inputTokens;
                  await client.query(INSERT_AI_USAGE_SQL, [
                    userId,
                    anonKey,
                    "rec_prism_eval",
                    ev.inputTokens,
                    0,
                  ]).catch(() => {});
                }
                if (ev.available && ev.pass) {
                  retryPass = true;
                }
              }
            }

            const perPickEv = await evaluatePerRecommendationWithPrism({
              reader: readerCtx,
              picks: reranked.picks,
            });
            if (perPickEv.inputTokens > 0) {
              promptTokens += perPickEv.inputTokens;
              await client.query(INSERT_AI_USAGE_SQL, [
                userId,
                anonKey,
                "rec_prism_eval",
                perPickEv.inputTokens,
                0,
              ]).catch(() => {});
            }

            prismEval = {
              available: ev.available,
              pass: ev.pass,
              failedCriteria: ev.failedCriteria,
              scores: ev.scores,
              elapsedMs: ev.elapsedMs,
              firstAttemptPass,
              retryPass,
              ...(perPickEv.available ? { perPick: perPickEv.perPick } : {}),
              ...(ev.error ? { error: ev.error } : {}),
            };

            const finalized = finalizeRecommendationPicks({
              picks: reranked.picks,
              perPick: perPickEv.available ? perPickEv.perPick : [],
              enjoyed: cleanEnjoyed,
              prismAvailable: ev.available,
              prismPass: ev.pass,
              isDuplicateFn: isReasonDuplicateOfSummary,
              allowedGenres,
              excludedGenres,
            });

            if (!ev.available) {
              // Non-blocking on Prism outage, NEVER claim approved
              prismStatus = "unavailable";
              prismApproved = false;
              finalFallback = false;
            } else if (ev.pass) {
              prismStatus = "approved";
              prismApproved = true;
              finalFallback = false;
            } else {
              // Safe factual fallback when Prism rejects twice — preserves internalTier & excludes irrelevant picks
              prismStatus = "rejected_fallback";
              prismApproved = false;
              finalFallback = true;
            }

            picks = finalized.picks.map(({ book, reason, matchType, internalMatchTier, needsCautiousReason, safeReplacementUsed, replacementEvaluated }) =>
              attachCover(book, reason, matchType, {
                internalMatchTier,
                needsCautiousReason,
                safeReplacementUsed,
                replacementEvaluated,
              })
            );

            noCloseMatch =
              Boolean(reranked.noCloseMatch) ||
              picks.length === 0;
            fallback = false;
            console.info("[recommendations] rec_prism_eval", {
              status: prismStatus,
              firstAttemptPass,
              retryPass,
              finalFallback,
              retried,
              elapsedMs: ev.elapsedMs,
              inputTokens: ev.inputTokens,
              perPickDiagnostics: finalized.diagnostics,
            });
          }
        }
      } catch {
        fallback = true;
        prismStatus = "unavailable";
        prismApproved = false;
        finalFallback = true;
      }
    }

    const hasCloseMatch = picks.some(
      (p) => p.matchType === "exact_match" || p.matchType === "closely_related"
    );
    noCloseMatch =
      Boolean(noCloseMatch) ||
      picks.length === 0 ||
      !hasCloseMatch;

    const payload = {
      distress: false,
      noCloseMatch,
      picks,
      preferShort,
      dailyGoalPages,
      goalReason,
      fallback,
      prism_status: prismStatus,
      prism_approved: prismApproved,
      firstAttemptPass,
      retryPass,
      finalFallback,
      retried,
      ...(prismEval ? { prismEval } : {}),
    };
    if (!fallback && prismApproved) setCachedRec(cacheKey, payload);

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
