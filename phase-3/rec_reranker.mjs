/**
 * Phase C: Strict JSON reranker using sarvam-105b-conversations + ID validation + cache.
 * - Genre is treated as a soft preference when free text exists.
 * - Explicitly allows fewer than 3 picks (never forces weak matches).
 * - Uses ONLY supplied summaries. Rejects ANY unknown or duplicate IDs.
 */

const SARVAM_ENDPOINT = "https://api.sarvam.ai/v1/chat/completions";
const MODEL = "sarvam-105b-conversations";
const MAX_TOKENS = 280;

export function buildRerankPrompt({ lang = "en", profile, note = "", candidates = [] }) {
  const preferredGenres = Array.isArray(profile.genres) ? profile.genres : [];
  const compact = candidates.map((c) => ({
    id: c.id,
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
      "You are Saar, a gentle books-only reading companion.",
      "Pick up to 3 genuinely strong matches ONLY from the provided candidate JSON list.",
      "Put your single BEST match first.",
      "If only 1 or 2 books genuinely fit the reader's note and goals, return ONLY those 1 or 2. Never force a weak match.",
      "Treat genreMatch as a soft preference, not a strict rule, when the reader wrote a free-text note.",
      "Use ONLY facts from each candidate's supplied summary. Do NOT invent plot details or external facts.",
      "NEVER invent book IDs. Copy exact `id` strings from the candidates.",
      langInstruction,
      'Respond with ONLY valid JSON: {"picks":[{"id":"<uuid>","reason":"<one-line reason>"}]}',
    ].join(" "),
    user: JSON.stringify({
      maxPicks: Math.min(3, candidates.length),
      reader: {
        stuckAt: profile.friction,
        goal: profile.feeling,
        dailyMinutes: profile.dailyMinutes,
        preferredGenres,
        note: note || "",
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
    return { valid: false, picks: [], rejectedIds: [], error: "invalid_json" };
  }

  const list = Array.isArray(parsed?.picks) ? parsed.picks : [];
  const allowedMap = new Map(allowedCandidates.map((c) => [c.id, c]));
  const seen = new Set();
  const picks = [];
  const rejectedIds = [];

  for (const item of list) {
    const id = typeof item?.id === "string" ? item.id.trim() : "";
    const reason = typeof item?.reason === "string" ? item.reason.trim().slice(0, 180) : "";
    if (!id || !allowedMap.has(id) || seen.has(id)) {
      if (id) rejectedIds.push(id);
      continue;
    }
    seen.add(id);
    picks.push({ book: allowedMap.get(id), reason });
    if (picks.length >= maxPicks) break;
  }

  return {
    valid: picks.length > 0,
    picks,
    rejectedIds,
    error: picks.length > 0 ? null : "no_valid_ids",
  };
}

export async function rerankWithSarvam({
  lang = "en",
  profile,
  note = "",
  candidates = [],
  apiKey = process.env.SARVAM_API_KEY,
}) {
  if (!apiKey) throw new Error("Missing SARVAM_API_KEY.");
  const { system, user } = buildRerankPrompt({ lang, profile, note, candidates });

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
