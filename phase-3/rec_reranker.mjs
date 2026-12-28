/**
 * Phase E v2: Strict JSON reranker using sarvam-105b-conversations + 3 match tiers
 * (`exact_match`, `closely_related`, `something_different`) + ID validation + cache.
 * - Books named in reader's `note` / `enjoyed` show taste; NEVER recommend those same titles.
 * - Never let `noCloseMatch: true` overwrite a genuinely `closely_related` pick into `something_different`.
 * - Never claim a connection that isn't supported by the supplied summary/genres.
 */

const SARVAM_ENDPOINT = "https://api.sarvam.ai/v1/chat/completions";
const MODEL = "sarvam-105b-conversations";
const MAX_TOKENS = 700;

export const VALID_MATCH_TIERS = ["exact_match", "closely_related", "something_different"];

export const DEFAULT_THEME_WEIGHTS = {
  coreTheme: 0.40,
  storyline: 0.25,
  genreSubgenre: 0.20,
  toneEmotion: 0.10,
  other: 0.05,
};

export const RELEVANCE_THRESHOLDS = {
  EXACT_MATCH_MIN: 80,
  CLOSELY_RELATED_MIN: 55,
  CLOSELY_RELATED_THEME_MIN: 50,
  MINIMUM_KEEP: 40,
};

export function computeWeightedRelevanceScore(scoreBreakdown, weights = DEFAULT_THEME_WEIGHTS) {
  if (!scoreBreakdown || typeof scoreBreakdown !== "object") return null;
  const clamp = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : null;
  };
  const ct = clamp(scoreBreakdown.coreTheme);
  const st = clamp(scoreBreakdown.storyline);
  const gs = clamp(scoreBreakdown.genreSubgenre);
  const te = clamp(scoreBreakdown.toneEmotion);
  const ot = clamp(scoreBreakdown.other);
  if (ct === null || st === null || gs === null || te === null) return null;
  const wCt = Number(weights?.coreTheme ?? DEFAULT_THEME_WEIGHTS.coreTheme);
  const wSt = Number(weights?.storyline ?? DEFAULT_THEME_WEIGHTS.storyline);
  const wGs = Number(weights?.genreSubgenre ?? DEFAULT_THEME_WEIGHTS.genreSubgenre);
  const wTe = Number(weights?.toneEmotion ?? DEFAULT_THEME_WEIGHTS.toneEmotion);
  const wOt = Number(weights?.other ?? DEFAULT_THEME_WEIGHTS.other);
  const totalW = wCt + wSt + wGs + wTe + wOt;
  if (!Number.isFinite(totalW) || totalW <= 0) return null;
  const weighted = (ct * wCt + st * wSt + gs * wGs + te * wTe + (ot ?? 0) * wOt) / totalW;
  return Math.round(weighted);
}

export function normalizeMatchTierByScore(matchType, relevanceScore, coreThemeScore = null) {
  const tier = VALID_MATCH_TIERS.includes(matchType) ? matchType : "something_different";
  if (!Number.isFinite(relevanceScore)) return tier;
  // Shared broad genre alone must NEVER qualify as exact_match or closely_related
  if (Number.isFinite(coreThemeScore) && coreThemeScore < RELEVANCE_THRESHOLDS.CLOSELY_RELATED_THEME_MIN) {
    return "something_different";
  }
  if (tier === "exact_match" && relevanceScore < RELEVANCE_THRESHOLDS.EXACT_MATCH_MIN) {
    return relevanceScore >= RELEVANCE_THRESHOLDS.CLOSELY_RELATED_MIN ? "closely_related" : "something_different";
  }
  if (tier === "closely_related" && relevanceScore < RELEVANCE_THRESHOLDS.CLOSELY_RELATED_MIN) {
    return "something_different";
  }
  return tier;
}

export function buildRerankPrompt({
  lang = "en",
  profile,
  note = "",
  enjoyed = null,
  candidates = [],
  isRetry = false,
  retryReason = "",
  previousPicks = null,
  weights = DEFAULT_THEME_WEIGHTS,
}) {
  const preferredGenres = Array.isArray(profile.genres) ? profile.genres : [];
  const compact = candidates.map((c, idx) => ({
    ref: String(idx + 1),
    ...(Number.isFinite(Number(c.retrievalRank)) ? { retrievalRank: Number(c.retrievalRank) } : { retrievalRank: idx + 1 }),
    ...(Number.isFinite(Number(c.cosineSimilarity)) ? { cosineSimilarity: Number(Number(c.cosineSimilarity).toFixed(4)) } : {}),
    title: c.title,
    author: c.author,
    pages: c.page_count,
    genres: Array.isArray(c.genres) ? c.genres : [],
    genreMatch:
      preferredGenres.length === 0
        ? true
        : Array.isArray(c.genres) && c.genres.some((g) => preferredGenres.includes(g)),
    summary: c.summary,
  }));

  const langInstruction =
    lang === "hi"
      ? "Write each reason in 1–2 short, warm Hindi sentences."
      : "Write each reason in 1–2 short, warm English sentences.";

  return {
    system: [
      "You are Saar, a gentle, honest books-only reading companion.",
      "Pick up to 3 books ONLY from the provided candidate JSON list.",
      "Put your single BEST match first.",
      "Treat reader preferences, dislikes, and exclusions as HIGHER-PRIORITY evidence than generic thematic similarity or retrievalRank.",
      "Each candidate includes `retrievalRank` (and `cosineSimilarity` when available) as contextual signal — do NOT force high-ranked candidates to win if a lower-ranked candidate is a genuinely stronger fit for the reader.",
      "Books the reader names as enjoyed (in reader.note or reader.enjoyed.title) show their taste — NEVER recommend those same titles back to them.",
      "Assign EXACTLY one honest `matchType` per pick (do NOT force all picks to `something_different` just because there is no exact match):",
      '- "exact_match": ONLY when premise/central conflict AND core themes AND tone all genuinely align with the reader\'s stated taste. NEVER award exact_match based only on broad warmth, humour, country, setting, genre, or a surface-level keyword.',
      '- "closely_related": meaningful overlap in 1–2 dimensions with noticeable differences in premise/setting/tone (briefly note the real link and the difference).',
      '- "something_different": a deliberate exploratory alternative that does not closely reproduce the original experience.',
      "For `reason` (shown under 'Why we picked this'): write 1–2 concise sentences explaining HOW the book fits the reader's stated preferences/dislikes — do NOT merely paraphrase or copy the candidate's `summary`. Use ONLY facts supported by each candidate's supplied summary, genres, page_count, or reader.enjoyed metadata. When a candidate summary is very short or truncated, use cautious metadata-only wording instead of inventing details.",
      "When reader.enjoyed is present, name their title (reader.enjoyed.title) in the reason ONLY if the link to the book's supplied summary is real and clear.",
      "Treat genreMatch as a soft preference only when no candidate matches both genre and theme.",
      "Recommend books based on WHY someone likes a particular story, not merely WHAT broad category it belongs to.",
      "Carefully read each candidate's `genres` AND `summary` before choosing. Provide a 0–100 `scoreBreakdown` per pick using these weights:",
      `1) coreTheme — core theme and subject matter (${Math.round(weights.coreTheme * 100)}%),`,
      `2) storyline — narrative premise, central conflict & protagonist journey (${Math.round(weights.storyline * 100)}%),`,
      `3) genreSubgenre — genre AND specific subgenre (${Math.round(weights.genreSubgenre * 100)}%) — NEVER treat two titles as closely related merely because they share a broad label like 'thriller', 'mystery', 'drama', or 'fiction',`,
      `4) toneEmotion — tone and emotional experience (${Math.round(weights.toneEmotion * 100)}%),`,
      `5) other — other relevant similarities (${Math.round(weights.other * 100)}%).`,
      "A shared broad genre alone MUST score low on `coreTheme` and `storyline` (e.g. a psychological thriller about murder does NOT match spy/espionage/counter-terrorism; a dramatic novel does NOT match a war story; generic fiction does NOT match women's empowerment).",
      "Respect any reader dislikes/exclusions as hard constraints. Use setting/country ONLY as a soft tiebreaker.",
      "Do NOT pad to 3 picks with weak matches: return FEWER than 3 picks (even 0 picks with `noCloseMatch: true`) when candidates do not genuinely match the reader's core themes and storyline.",
      "Keep the picks meaningfully distinct in angle or author when comparable options exist — never sacrifice a genuinely strong top pick just for novelty.",
      "Set `noCloseMatch: true` ONLY when NO candidate is `exact_match` or `closely_related`.",
      "NEVER invent book details, writing styles, character traits, themes, settings, chapter lengths, or similarities not supported by the supplied metadata.",
      "NEVER invent book refs. Copy exact `ref` strings (like \"1\", \"2\") from the candidates.",
      langInstruction,
      'Respond with ONLY valid JSON: {"noCloseMatch":false,"picks":[{"ref":"<ref>","matchType":"exact_match|closely_related|something_different","relevanceScore":72,"scoreBreakdown":{"coreTheme":75,"storyline":68,"genreSubgenre":80,"toneEmotion":65,"other":50},"reason":"<specific connection to the reference core themes/storyline + honest difference if any>"}]}',
      isRetry
        ? `IMPORTANT RETRY (${retryReason || "fix required"}): Correct the flagged issue strictly rather than repeating the rejected wording. Remove any claim not literally supported by the candidate's summary/genres/page_count or reader.enjoyed metadata.${Array.isArray(previousPicks) && previousPicks.length > 0 ? ` Previously rejected explanations to revise/avoid repeating: ${JSON.stringify(previousPicks.map((p) => ({ title: p.book?.title, reason: p.reason })))}` : ""}`
        : "",
    ].filter(Boolean).join(" "),
    user: JSON.stringify({
      maxPicks: Math.min(3, candidates.length),
      reader: {
        stuckAt: profile.friction,
        goal: profile.feeling,
        dailyMinutes: profile.dailyMinutes,
        preferredGenres,
        note: note || "",
        enjoyed: enjoyed && enjoyed.title ? enjoyed : null,
      },
      candidates: compact,
    }),
  };
}

export function validateAiPicks(rawText, allowedCandidates, maxPicks = 3, { excludeTitle = "" } = {}) {
  const cleaned = String(rawText ?? "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return { valid: false, noCloseMatch: false, picks: [], rejectedIds: [], error: "invalid_json" };
  }

  const list = Array.isArray(parsed?.picks) ? parsed.picks : [];
  const allowedMap = new Map(allowedCandidates.map((c) => [c.id, c]));
  const refMap = new Map(allowedCandidates.map((c, idx) => [String(idx + 1), c]));
  const normExclude = String(excludeTitle || "").trim().toLowerCase();
  const seen = new Set();
  const picks = [];
  const rejectedIds = [];

  for (const item of list) {
    const rawRef = item?.ref !== undefined && item?.ref !== null ? String(item.ref).trim() : "";
    const rawId = typeof item?.id === "string" ? item.id.trim() : "";
    const matchedBook = rawRef ? refMap.get(rawRef) : allowedMap.get(rawId);
    const key = rawRef || rawId;
    if (!matchedBook || seen.has(matchedBook.id)) {
      if (key) rejectedIds.push(key);
      continue;
    }
    if (normExclude && String(matchedBook.title || "").trim().toLowerCase() === normExclude) {
      rejectedIds.push(key);
      continue;
    }
    const scoreBreakdown = item?.scoreBreakdown && typeof item.scoreBreakdown === "object" ? item.scoreBreakdown : null;
    const computedScore = computeWeightedRelevanceScore(scoreBreakdown);
    const rawScore = item?.relevanceScore !== undefined && item?.relevanceScore !== null ? Number(item.relevanceScore) : NaN;
    const hasRawScore = Number.isFinite(rawScore) && rawScore >= 0 && rawScore <= 100;
    const relevanceScore = computedScore !== null ? computedScore : hasRawScore ? Math.round(rawScore) : null;
    const coreThemeScore = Number.isFinite(Number(scoreBreakdown?.coreTheme)) ? Number(scoreBreakdown.coreTheme) : null;
    // Drop weak broad-genre fillers below the relevance threshold instead of padding to 3
    if (relevanceScore !== null && relevanceScore < RELEVANCE_THRESHOLDS.MINIMUM_KEEP) {
      rejectedIds.push(key);
      continue;
    }
    const rawReason = typeof item?.reason === "string" ? item.reason.trim() : "";
    const reason =
      rawReason.length <= 260
        ? rawReason
        : rawReason.slice(0, 259).replace(/\s+\S*$/, "").replace(/[,;:\s]+$/, "") + "…";
    // Preserve per-pick tier honestly; map legacy "close" -> "closely_related".
    // Never overwrite a valid `exact_match` or `closely_related` with `noCloseMatch`.
    let baseTier = "closely_related";
    if (VALID_MATCH_TIERS.includes(item?.matchType)) {
      baseTier = item.matchType;
    } else if (item?.matchType === "close") {
      baseTier = "closely_related";
    } else if (parsed?.noCloseMatch) {
      baseTier = "something_different";
    }
    const matchType = normalizeMatchTierByScore(baseTier, relevanceScore, coreThemeScore);
    seen.add(matchedBook.id);
    picks.push({
      book: matchedBook,
      reason,
      matchType,
      ...(relevanceScore !== null ? { relevanceScore } : {}),
      ...(scoreBreakdown ? { scoreBreakdown } : {}),
    });
    if (picks.length >= maxPicks) break;
  }

  // Keep highest-scoring picks first when numeric scores are present
  picks.sort((a, b) => (b.relevanceScore ?? -1) - (a.relevanceScore ?? -1));

  const hasClose = picks.some((p) => p.matchType === "exact_match" || p.matchType === "closely_related");
  const noCloseMatch = picks.length === 0 ? Boolean(parsed?.noCloseMatch || rejectedIds.length > 0) : !hasClose ? true : Boolean(parsed?.noCloseMatch && !hasClose);

  return {
    valid: picks.length > 0,
    noCloseMatch,
    picks,
    rejectedIds,
    error: picks.length > 0 ? null : "no_valid_ids",
  };
}

/**
 * Safe factual fallback reason when Prism rejects or metadata is sparse.
 * Uses ONLY verified book metadata (genres / page_count) — never invents a personal
 * connection or unsupported similarity. Describes uncertain matches honestly as exploratory.
 */
export function buildSafeFactualReason(book, enjoyed = null, { matchType = "something_different" } = {}) {
  const genres =
    Array.isArray(book?.genres) && book.genres.length > 0
      ? book.genres.slice(0, 2).map((g) => String(g).replace(/_/g, " ")).join(" and ")
      : "";
  const pages = Number(book?.page_count) > 0 ? `${book.page_count} pages` : "";
  const enjoyedTitle = String(enjoyed?.title ?? "").trim();
  const signalList = [
    ...(Array.isArray(enjoyed?.themes) ? enjoyed.themes : []),
    ...(Array.isArray(enjoyed?.qualities) ? enjoyed.qualities : []),
  ]
    .map((s) => String(s ?? "").trim())
    .filter(Boolean);
  const topSignals = [...new Set(signalList.map((s) => s.toLowerCase()))]
    .slice(0, 2)
    .join(" and ");

  const bookLabel = genres ? `A ${genres} read` : "A book";
  const pageNote = pages ? ` (${pages})` : "";

  if (enjoyedTitle && topSignals) {
    return matchType === "something_different"
      ? `${bookLabel}${pageNote} offered as something different while keeping your interest in ${topSignals} (from ${enjoyedTitle}) in mind.`
      : `${bookLabel}${pageNote} selected with your interest in ${topSignals} (from ${enjoyedTitle}) in mind.`;
  }
  if (enjoyedTitle) {
    return matchType === "something_different"
      ? `${bookLabel}${pageNote} offered as a different direction from ${enjoyedTitle}.`
      : `${bookLabel}${pageNote} chosen as a close next read after ${enjoyedTitle}.`;
  }
  return `${bookLabel}${pageNote} chosen to match what you're in the mood for right now.`;
}

export async function rerankWithSarvam({
  lang = "en",
  profile,
  note = "",
  enjoyed = null,
  candidates = [],
  isRetry = false,
  retryReason = "",
  previousPicks = null,
  apiKey = process.env.SARVAM_API_KEY,
  fetchImpl = fetch,
}) {
  if (!apiKey) throw new Error("Missing SARVAM_API_KEY.");
  const { system, user } = buildRerankPrompt({ lang, profile, note, enjoyed, candidates, isRetry, retryReason, previousPicks });

  const res = await fetchImpl(SARVAM_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-subscription-key": apiKey,
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      temperature: 0.25,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`Sarvam rerank HTTP ${res.status}`);
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content ?? "";
  const usage = data?.usage ?? { prompt_tokens: 0, completion_tokens: 0 };
  const validation = validateAiPicks(content, candidates, 3, { excludeTitle: enjoyed?.title || "" });

  return {
    ...validation,
    promptTokens: usage.prompt_tokens ?? 0,
    completionTokens: usage.completion_tokens ?? 0,
    rawContent: content,
  };
}

const CACHE = new Map();
const TTL_MS = 15 * 60 * 1000;

export function getCachedRec(key) {
  const entry = CACHE.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > TTL_MS) {
    CACHE.delete(key);
    return null;
  }
  return entry.value;
}

export function setCachedRec(key, value) {
  if (CACHE.size >= 200) {
    const oldest = CACHE.keys().next().value;
    CACHE.delete(oldest);
  }
  CACHE.set(key, { value, at: Date.now() });
}
