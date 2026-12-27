/**
 * Screen 4 taste extractor using sarvam-105b-conversations.
 * Returns structured JSON: { title, type, confidence, qualities }.
 * Never invents details for unknown titles.
 */

const SARVAM_ENDPOINT = "https://api.sarvam.ai/v1/chat/completions";
export const DEFAULT_TASTE_MODEL = "sarvam-105b-conversations";

export const VALID_TASTE_TYPES = ["book", "series", "film", "video", "unknown"];
export const VALID_CONFIDENCE = ["high", "medium", "low"];

export function buildTasteExtractPrompt(inputText) {
  const system = [
    "You classify a title a reader says they enjoyed so a book app can match similar qualities.",
    "Return ONLY valid JSON with these exact keys:",
    '{"title":"...","type":"book|series|film|video|unknown","confidence":"high|medium|low","setting":"...","qualities":["..."]}',
    "Rules:",
    "- type MUST be one of: book, series, film, video, unknown.",
    "- setting: short phrase for the main place and way of life (e.g. 'rural Indian village', 'urban Mumbai', 'small Swedish town', 'ancient Indian kingdom', 'space/sci-fi'). Empty string \"\" if type is 'unknown' or it has no clear place.",
    "- Use 'video' for YouTube channels, podcasts, or online video creators/shows.",
    "- Use 'series' for TV/web shows.",
    "- If a title is ambiguous across media (for example, 'You' or 'Dark'), choose the best fit and set confidence to 'medium' or 'low'.",
    "- If you do NOT clearly recognize this exact title, set type='unknown', confidence='low', and qualities=[].",
    "- NEVER invent plot details, authors, or qualities for something you do not genuinely recognize.",
    "- qualities: 1 to 4 short everyday phrases (1-3 words each) describing its tone, pace, or theme (e.g. 'warm humor', 'small-town life', 'practical habits', 'slow mystery'). Empty array [] if type is 'unknown'.",
  ].join(" ");

  return {
    system,
    user: JSON.stringify({ input: String(inputText ?? "").trim() }),
  };
}

export function parseTasteJson(rawText, fallbackTitle = "") {
  const cleaned = String(rawText ?? "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return {
      valid: false,
      error: "invalid_json",
      data: {
        title: String(fallbackTitle ?? "").trim(),
        type: "unknown",
        confidence: "low",
        setting: "",
        qualities: [],
      },
    };
  }

  const rawType = String(parsed?.type ?? "").trim().toLowerCase();
  const type = VALID_TASTE_TYPES.includes(rawType) ? rawType : "unknown";

  const rawConf = String(parsed?.confidence ?? "").trim().toLowerCase();
  const confidence = VALID_CONFIDENCE.includes(rawConf)
    ? rawConf
    : type === "unknown"
      ? "low"
      : "medium";

  const title = String(parsed?.title ?? fallbackTitle ?? "").trim() || String(fallbackTitle ?? "").trim();
  const setting = type === "unknown" ? "" : String(parsed?.setting ?? "").trim().slice(0, 60);

  // Never keep invented qualities for unknown titles
  let qualities = [];
  if (type !== "unknown" && Array.isArray(parsed?.qualities)) {
    const seen = new Set();
    for (const q of parsed.qualities) {
      const clean = String(q ?? "").trim().slice(0, 40);
      const key = clean.toLowerCase();
      if (!clean || seen.has(key)) continue;
      seen.add(key);
      qualities.push(clean);
      if (qualities.length >= 4) break;
    }
  }

  return {
    valid: true,
    error: null,
    data: { title, type, confidence, setting, qualities },
  };
}

async function singleAttempt(text, model, apiKey) {
  const { system, user } = buildTasteExtractPrompt(text);
  const res = await fetch(SARVAM_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-subscription-key": apiKey,
    },
    body: JSON.stringify({
      model,
      max_tokens: 180,
      temperature: 0.1,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`Sarvam taste HTTP ${res.status}`);
  }

  const data = await res.json();
  const rawContent = data?.choices?.[0]?.message?.content ?? "";
  const usage = data?.usage ?? { prompt_tokens: 0, completion_tokens: 0 };
  const parsed = parseTasteJson(rawContent, text);

  return {
    ...parsed,
    promptTokens: usage.prompt_tokens ?? 0,
    completionTokens: usage.completion_tokens ?? 0,
    rawContent,
  };
}

export async function extractTasteWithSarvam({
  text,
  model = DEFAULT_TASTE_MODEL,
  apiKey = process.env.SARVAM_API_KEY,
}) {
  if (!apiKey) throw new Error("Missing SARVAM_API_KEY.");
  const first = await singleAttempt(text, model, apiKey);
  if (first.valid) {
    return { ...first, retried: false, model };
  }

  const second = await singleAttempt(text, model, apiKey);
  return {
    ...second,
    retried: true,
    model,
    promptTokens: first.promptTokens + second.promptTokens,
    completionTokens: first.completionTokens + second.completionTokens,
  };
}
