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
