/**
 * Phase E: Strict JSON reranker using sarvam-105b-conversations + ID validation + cache.
 * - Books named in reader's `note` / `enjoyed` show taste; NEVER recommend those same titles.
 * - Genre is a soft preference when free text exists.
 * - If nothing closely matches, return `noCloseMatch: true` and label any pick `"something_different"`.
 * - Never claim a connection that isn't supported by the supplied summary.
 */

const SARVAM_ENDPOINT = "https://api.sarvam.ai/v1/chat/completions";
const MODEL = "sarvam-105b-conversations";
const MAX_TOKENS = 320;

export function buildRerankPrompt({ lang = "en", profile, note = "", enjoyed = null, candidates = [] }) {
  const preferredGenres = Array.isArray(profile.genres) ? profile.genres : [];
  const compact = candidates.map((c, idx) => ({
    ref: String(idx + 1),
    title: c.title,
    author: c.author,
    pages: c.page_count,
    genreMatch:
      preferredGenres.length === 0
        ? true
        : Array.isArray(c.genres) && c.genres.some((g) => preferredGenres.includes(g)),
    summary: c.summary,
  }));

  const langInstruction =
    lang === "hi"
      ? "Write each reason in one short, warm Hindi sentence."
      : "Write each reason in one short, warm English sentence.";

  return {
    system: [
      "You are Saar, a gentle, honest books-only reading companion.",
      "Pick up to 3 books ONLY from the provided candidate JSON list.",
      "Put your single BEST match first.",
      "Books the reader names as enjoyed (in reader.note or reader.enjoyed.title) show their taste — NEVER recommend those same titles back to them.",
      "When reader.enjoyed is present, name their title (reader.enjoyed.title) in the reason ONLY if the link to the book's supplied summary is real and clear. Do NOT name their show, film, or book just to force a connection when the link is weak.",
      "If the link is weak or nothing in the candidates shares those qualities, set \"noCloseMatch\": true, return up to 2–3 genuinely worthwhile alternatives labeled \"matchType\": \"something_different\", and be honest — do NOT invent or exaggerate a connection that isn't in the supplied summary.",
      "For genuinely close matches, set \"matchType\": \"close\".",
      "Rank candidates strictly in this priority order: (1) genre fit, (2) close setting match (place and way of life matching reader.enjoyed.setting), (3) matching qualities, (4) overall mood.",
      "Do NOT prefer a foreign setting over a matching local setting when reader.enjoyed.setting specifies a place/culture.",
      "Treat genreMatch as a soft preference only when no candidate matches both genre and setting.",
      "Use ONLY facts from each candidate's supplied summary. Do NOT invent plot details or external facts.",
      "NEVER invent book refs. Copy exact `ref` strings (like \"1\", \"2\") from the candidates.",
      langInstruction,
      'Respond with ONLY valid JSON: {"noCloseMatch":false,"picks":[{"ref":"<ref>","matchType":"close","reason":"<one-line honest reason>"}]}',
    ].join(" "),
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

export function validateAiPicks(rawText, allowedCandidates, maxPicks = 3) {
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

  const noCloseMatch = Boolean(parsed?.noCloseMatch);
  const list = Array.isArray(parsed?.picks) ? parsed.picks : [];
  const allowedMap = new Map(allowedCandidates.map((c) => [c.id, c]));
  const refMap = new Map(allowedCandidates.map((c, idx) => [String(idx + 1), c]));
  const seen = new Set();
  const picks = [];
  const rejectedIds = [];

  for (const item of list) {
    const rawRef = item?.ref !== undefined && item?.ref !== null ? String(item.ref).trim() : "";
    const rawId = typeof item?.id === "string" ? item.id.trim() : "";
    const matchedBook = rawRef ? refMap.get(rawRef) : allowedMap.get(rawId);
    const key = rawRef || rawId;
    const reason = typeof item?.reason === "string" ? item.reason.trim().slice(0, 180) : "";
    const matchType =
      item?.matchType === "something_different" || noCloseMatch
        ? "something_different"
        : "close";
    if (!matchedBook || seen.has(matchedBook.id)) {
      if (key) rejectedIds.push(key);
      continue;
    }
    seen.add(matchedBook.id);
    picks.push({ book: matchedBook, reason, matchType });
    if (picks.length >= maxPicks) break;
  }

  return {
    valid: picks.length > 0,
    noCloseMatch,
    picks,
    rejectedIds,
    error: picks.length > 0 ? null : "no_valid_ids",
  };
}

export async function rerankWithSarvam({
  lang = "en",
  profile,
  note = "",
  enjoyed = null,
  candidates = [],
  apiKey = process.env.SARVAM_API_KEY,
}) {
  if (!apiKey) throw new Error("Missing SARVAM_API_KEY.");
  const { system, user } = buildRerankPrompt({ lang, profile, note, enjoyed, candidates });

  const res = await fetch(SARVAM_ENDPOINT, {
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
  const validation = validateAiPicks(content, candidates, 3);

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
