/**
 * Independent Sarvam Prism evaluator for book recommendations (POST /v2/systemone).
 * Keeps generation (`rec_reranker.mjs`) and evaluation strictly separate.
 *
 * Evaluates:
 * - relevance_to_taste   (>= 0.60)
 * - explanation_grounded (>= 0.65)
 * - match_tier_accurate  (>= 0.60)
 * - non_repetitive_reason (>= 0.60)
 *
 * Never logs API keys or raw personal descriptions.
 */
import { PRISM_ENDPOINT, PRISM_MODEL } from "./prism_evaluator.mjs";

export const GENERIC_READING_QUALITIES = new Set([
  "insightful", "actionable", "practical", "engaging", "thought-provoking",
  "inspiring", "moving", "compelling", "well-written", "relatable",
  "readable", "clear", "concise", "entertaining", "memorable",
]);

function dedupeDistinctiveParts(parts = []) {
  const out = [];
  const seen = new Set();
  for (const raw of parts) {
    const clean = String(raw ?? "").replace(/\s+/g, " ").trim();
    if (!clean) continue;
    const key = clean.toLowerCase().replace(/[.]+$/, "");
    if (seen.has(key)) continue;
    // Skip shorter phrase if already wholly contained inside an earlier distinctive phrase
    if (out.some((existing) => existing.toLowerCase().includes(key))) continue;
    seen.add(key);
    out.push(clean.replace(/[.]+$/, ""));
  }
  return out;
}

/**
 * Weighted embedding query builder keeping `preference_sufficient` strictly separate
 * from `metadata_sufficient`:
 * - Bare-title input (`preference_sufficient === false` and no `whatLiked`):
 *   prioritises distinctive genre, premise, character journey, and storytelling style,
 *   followed by non-redundant themes and non-generic emotional qualities.
 * - Explicit user preferences (`whatLiked` present, or `preference_sufficient !== false` with `themes`):
 *   preserves Config C's winning explicit-preference-first query (`themes` + `whatLiked` + non-generic `qualities`).
 */
export function buildRecommendationEmbeddingQuery({ cleanEnjoyed = null, noteForEmbedding = "", userMentionedPlace = false } = {}) {
  const topics = (cleanEnjoyed?.themes ?? []).map((t) => String(t ?? "").trim()).filter(Boolean);
  const nonGenericQualities = (cleanEnjoyed?.qualities ?? [])
    .map((q) => String(q ?? "").trim())
    .filter((q) => q && !GENERIC_READING_QUALITIES.has(q.toLowerCase()));
  const whatLiked = String(cleanEnjoyed?.whatLiked ?? "").trim();
  const isBareTitleWithMetadata =
    cleanEnjoyed?.preference_sufficient === false && !whatLiked;

  if (!isBareTitleWithMetadata && (topics.length > 0 || Boolean(whatLiked))) {
    return dedupeDistinctiveParts([
      cleanEnjoyed?.primary_genre ? `primary genre: ${cleanEnjoyed.primary_genre}` : "",
      cleanEnjoyed?.subgenre ? `subgenre: ${cleanEnjoyed.subgenre}` : "",
      ...topics,
      whatLiked,
      ...nonGenericQualities,
      userMentionedPlace && cleanEnjoyed?.setting ? `setting: ${cleanEnjoyed.setting}` : "",
    ]).join(". ");
  }

  // Bare-title input (or no explicit preferences): lead with main genre & subgenre, then premise/style/themes
  const parts = dedupeDistinctiveParts([
    cleanEnjoyed?.primary_genre ? `primary genre: ${cleanEnjoyed.primary_genre}` : "",
    cleanEnjoyed?.subgenre ? `subgenre: ${cleanEnjoyed.subgenre}` : "",
    cleanEnjoyed?.narrative_premise ? `premise: ${cleanEnjoyed.narrative_premise}` : "",
    cleanEnjoyed?.storytelling_style ? `style: ${cleanEnjoyed.storytelling_style}` : "",
    cleanEnjoyed?.character_journey ? `character journey: ${cleanEnjoyed.character_journey}` : "",
    cleanEnjoyed?.core_theme ? `core theme: ${cleanEnjoyed.core_theme}` : "",
    ...topics.slice(0, 3),
    ...nonGenericQualities.slice(0, 3),
    userMentionedPlace && cleanEnjoyed?.setting ? `setting: ${cleanEnjoyed.setting}` : "",
    topics.length === 0 && !cleanEnjoyed?.narrative_premise ? noteForEmbedding : "",
  ]);
  return parts.join(". ");
}

export const INTERNAL_MATCH_TIERS = [
  "strong_topical_match",
  "strong_quality_match",
  "partial_match",
  "broadly_related_weak",
  "irrelevant",
];

export const SHORT_SUMMARY_CHAR_LIMIT = 160;

export function isShortSummary(summary = "") {
  return String(summary ?? "").trim().length < SHORT_SUMMARY_CHAR_LIMIT;
}

/**
 * Classifies a single recommendation into one of the 5 internal match tiers
 * using independent topical and reading-quality alignment scores.
 */
export function classifyInternalMatchTier({ topicScore = 0, qualityScore = 0 } = {}) {
  const topic = Number(topicScore);
  const quality = Number(qualityScore);
  if (!Number.isFinite(topic) || !Number.isFinite(quality)) return "broadly_related_weak";
  if (topic >= 0.65) return "strong_topical_match";
  if (topic >= 0.4 && quality >= 0.5) return "partial_match";
  if (quality >= 0.65 && topic < 0.4) return "strong_quality_match";
  if (topic >= 0.25 || quality >= 0.45) return "broadly_related_weak";
  return "irrelevant";
}

/**
 * Preserves the existing 3-tier UI contract (`exact_match`, `closely_related`, `something_different`).
 * Prevents quality-only matches from ever being presented as strong topical matches.
 */
export function mapInternalTierToUiTier(internalTier, requestedUiTier = "closely_related") {
  if (internalTier === "strong_topical_match") {
    return requestedUiTier === "exact_match" ? "exact_match" : "closely_related";
  }
  if (internalTier === "partial_match") {
    return "closely_related";
  }
  return "something_different";
}

/**
 * Evaluates each recommended book independently for:
 * - topical relevance (against selected themes)
 * - reading-quality relevance (against selected qualities)
 * - grounding (against verified book summary/genres/page_count)
 * Short summaries are NOT automatically rejected solely for length;
 * instead they are flagged `needsCautiousReason: true` so wording stays modest.
 */
export async function evaluatePerRecommendationWithPrism({
  reader,
  picks = [],
  apiKey = process.env.SARVAM_API_KEY,
  timeoutMs = 6000,
  fetchImpl = fetch,
}) {
  if (!apiKey) {
    return { available: false, pass: false, perPick: [], failedCriteria: [], inputTokens: 0, elapsedMs: 0, error: "missing_api_key" };
  }
  if (!Array.isArray(picks) || picks.length === 0) {
    return { available: true, pass: true, perPick: [], failedCriteria: [], inputTokens: 0, elapsedMs: 0, error: null };
  }

  const topics = Array.isArray(reader?.enjoyed?.themes) ? reader.enjoyed.themes.filter(Boolean) : [];
  const qualities = Array.isArray(reader?.enjoyed?.qualities) ? reader.enjoyed.qualities.filter(Boolean) : [];
  const questions = {};
  picks.forEach((p, idx) => {
    const title = p?.book?.title || `Book ${idx + 1}`;
    questions[`pick_${idx}_topic_match`] = {
      type: "noul",
      instructions: `Does "${title}" genuinely match the reader's PRIMARY TOPICAL preferences (${topics.join(", ") || reader?.note || "none"}) based strictly on bookEvidence?`,
    };
    questions[`pick_${idx}_quality_match`] = {
      type: "noul",
      instructions: `Does "${title}" match the reader's reading-quality/tone preferences (${qualities.join(", ") || "none"}) based strictly on bookEvidence?`,
    };
    questions[`pick_${idx}_grounded`] = {
      type: "noul",
      instructions: `Is the reason for "${title}" supported strictly by bookEvidence (summary, genres, page_count) without inventing plot details, themes, or claims?`,
    };
  });

  const startMs = Date.now();
  try {
    const res = await fetchImpl(PRISM_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": apiKey,
      },
      body: JSON.stringify({
        model: PRISM_MODEL,
        state: {
          selectedTopics: topics,
          selectedQualities: qualities,
          originalNote: reader?.note ?? "",
          recommendations: picks.map((p) => ({
            title: p?.book?.title ?? "",
            author: p?.book?.author ?? "",
            genres: p?.book?.genres ?? [],
            page_count: p?.book?.page_count ?? null,
            summary: p?.book?.summary ?? "",
            reason: p?.reason ?? "",
          })),
        },
        questions,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const elapsedMs = Date.now() - startMs;
    if (!res.ok) {
      return { available: false, pass: false, perPick: [], failedCriteria: [], inputTokens: 0, elapsedMs, error: `http_${res.status}` };
    }
    const data = await res.json();
    const ans = data?.answers ?? {};
    const failedCriteria = [];
    const perPick = picks.map((p, idx) => {
      const topicScore = Number(ans[`pick_${idx}_topic_match`]?.noul ?? 0);
      const qualityScore = Number(ans[`pick_${idx}_quality_match`]?.noul ?? 0);
      const groundedScore = Number(ans[`pick_${idx}_grounded`]?.noul ?? 0);
      const shortSummary = isShortSummary(p?.book?.summary);
      const internalTier = classifyInternalMatchTier({ topicScore, qualityScore });
      const uiMatchType = mapInternalTierToUiTier(internalTier, p?.matchType);
      const needsCautiousReason = shortSummary && groundedScore < 0.65;

      // Do NOT automatically reject a genuinely relevant book solely because its stored summary is short
      const groundingOk = groundedScore >= 0.6 || (shortSummary && internalTier === "strong_topical_match");
      if (!groundingOk) failedCriteria.push(`pick_${idx}:ungrounded`);
      if (internalTier === "irrelevant") failedCriteria.push(`pick_${idx}:irrelevant`);

      return {
        title: p?.book?.title ?? "",
        author: p?.book?.author ?? "",
        topicScore: Number(topicScore.toFixed(4)),
        qualityScore: Number(qualityScore.toFixed(4)),
        groundedScore: Number(groundedScore.toFixed(4)),
        shortSummary,
        needsCautiousReason,
        internalTier,
        uiMatchType,
      };
    });

    return {
      available: true,
      pass: failedCriteria.length === 0,
      perPick,
      failedCriteria,
      inputTokens: Number(data?.usage?.input_tokens ?? 0),
      elapsedMs,
      error: null,
    };
  } catch (err) {
    const elapsedMs = Date.now() - startMs;
    const isTimeout = err?.name === "TimeoutError" || err?.name === "AbortError";
    return { available: false, pass: false, perPick: [], failedCriteria: [], inputTokens: 0, elapsedMs, error: isTimeout ? "timeout" : "network_error" };
  }
}

export const REC_PRISM_THRESHOLDS = {
  minPositive: {
    relevance_to_taste: 0.6,
    explanation_grounded: 0.65,
    match_tier_accurate: 0.6,
    non_repetitive_reason: 0.6,
  },
};

export const REC_PRISM_QUESTIONS = {
  relevance_to_taste: {
    type: "noul",
    instructions:
      "Judge against readerInput's actual stated preferences/dislikes and verified mediaEvidence/bookEvidence (NOT the persuasiveness of the explanation): are these recommended books genuinely relevant to what the reader wants?",
  },
  explanation_grounded: {
    type: "noul",
    instructions:
      "Verify movie/show claims against mediaEvidence, book claims against each book's bookEvidence (summary, genres, page_count), and comparisons against BOTH sources. Are all 'reason' explanations supported without inventing plot details, character traits, themes, or settings? Never treat a verified mediaEvidence fact as an unsupported book claim.",
  },
  match_tier_accurate: {
    type: "noul",
    instructions:
      "Are the matchType labels honest? exact_match = strong overlap across multiple meaningful dimensions (not just country/setting/genre/warmth alone); closely_related = meaningful overlap in 1-2 dimensions with clear differences; something_different = deliberate exploratory alternative.",
  },
  non_repetitive_reason: {
    type: "noul",
    instructions:
      "Do the 'reason' explanations explain WHY the book fits the reader rather than simply repeating or paraphrasing the book's summary?",
  },
};

export function evaluateRecPrismScores(answers = {}, thresholds = REC_PRISM_THRESHOLDS) {
  const scores = {};
  const failedCriteria = [];
  for (const [key, minProb] of Object.entries(thresholds.minPositive)) {
    const val = answers?.[key]?.noul;
    if (typeof val !== "number" || !Number.isFinite(val)) {
      failedCriteria.push(`${key}:missing`);
      continue;
    }
    scores[key] = Number(val.toFixed(4));
    if (val < minProb) failedCriteria.push(key);
  }
  return {
    pass: failedCriteria.length === 0,
    failedCriteria,
    scores,
  };
}

/**
 * Simple deterministic check for duplicated summary/reason wording.
 */
export function isReasonDuplicateOfSummary(reason = "", summary = "") {
  const tokenize = (s) =>
    new Set(
      String(s || "")
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length >= 4)
    );
  const rSet = tokenize(reason);
  const sSet = tokenize(summary);
  if (rSet.size < 4 || sSet.size < 4) return false;
  let overlap = 0;
  for (const w of rSet) {
    if (sSet.has(w)) overlap += 1;
  }
  return overlap / rSet.size >= 0.85;
}

export async function evaluateRecommendationsWithPrism({
  reader,
  mediaEvidence = null,
  picks,
  apiKey = process.env.SARVAM_API_KEY,
  timeoutMs = 5000,
  fetchImpl = fetch,
}) {
  if (!apiKey) {
    return { available: false, pass: false, failedCriteria: [], scores: {}, inputTokens: 0, elapsedMs: 0, error: "missing_api_key" };
  }
  const startMs = Date.now();
  try {
    const state = {
      readerInput: {
        originalNote: reader?.note ?? "",
        preferredGenres: reader?.preferredGenres ?? [],
        dailyMinutes: reader?.dailyMinutes ?? null,
        enjoyedTitle: reader?.enjoyed?.title ?? null,
        statedQualities: reader?.enjoyed?.qualities ?? [],
        statedThemes: reader?.enjoyed?.themes ?? [],
        statedTone: reader?.enjoyed?.emotional_tone ?? "",
      },
      mediaEvidence:
        mediaEvidence && (mediaEvidence.synopsis || mediaEvidence.title)
          ? {
              title: mediaEvidence.title ?? reader?.enjoyed?.title ?? "",
              type: mediaEvidence.type ?? reader?.enjoyed?.type ?? "unknown",
              synopsis: mediaEvidence.synopsis ?? "",
              genres: mediaEvidence.genres ?? [],
              metadataSource: mediaEvidence.source ?? "unknown",
            }
          : {
              title: reader?.enjoyed?.title ?? "",
              type: reader?.enjoyed?.type ?? "unknown",
              synopsis: "",
              genres: [],
              metadataSource: "none",
            },
      recommendations: (picks || []).map(({ book, reason, matchType }) => ({
        title: book?.title,
        author: book?.author ?? "",
        matchType,
        reason,
        bookEvidence: {
          genres: book?.genres ?? [],
          page_count: book?.page_count ?? null,
          summary: book?.summary ?? "",
        },
      })),
    };
    const res = await fetchImpl(PRISM_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": apiKey,
      },
      body: JSON.stringify({
        model: PRISM_MODEL,
        state,
        questions: REC_PRISM_QUESTIONS,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const elapsedMs = Date.now() - startMs;
    if (!res.ok) {
      return { available: false, pass: false, failedCriteria: [], scores: {}, inputTokens: 0, elapsedMs, error: `http_${res.status}` };
    }
    const data = await res.json();
    const evaluated = evaluateRecPrismScores(data?.answers ?? {});
    return {
      available: true,
      ...evaluated,
      inputTokens: Number(data?.usage?.input_tokens ?? 0),
      elapsedMs,
      error: null,
    };
  } catch (err) {
    const elapsedMs = Date.now() - startMs;
    const isTimeout = err?.name === "TimeoutError" || err?.name === "AbortError";
    return {
      available: false,
      pass: false,
      failedCriteria: [],
      scores: {},
      inputTokens: 0,
      elapsedMs,
      error: isTimeout ? "timeout" : "network_error",
    };
  }
}
