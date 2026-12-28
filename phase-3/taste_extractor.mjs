/**
 * Screen 4 taste & media-reference extractor using sarvam-105b-conversations.
 * Returns structured JSON:
 * { title, type, confidence, setting, qualities, themes, emotional_tone,
 *   character_journey, storytelling_style, needs_follow_up, follow_up_question }.
 * Uses optional verified synopsis metadata (Wikipedia / TVMaze / Open Library) when available.
 * Never invents details for unknown titles.
 */

const SARVAM_ENDPOINT = "https://api.sarvam.ai/v1/chat/completions";
export const DEFAULT_TASTE_MODEL = "sarvam-105b-conversations";

export const VALID_TASTE_TYPES = ["book", "series", "film", "video", "unknown"];
export const VALID_CONFIDENCE = ["high", "medium", "low"];

export function buildTasteExtractPrompt(inputText, mediaContext = null) {
  const hasSynopsis = Boolean(mediaContext?.synopsis && String(mediaContext.synopsis).trim());
  const system = [
    "You classify a title (movie, TV series, book, or video) a reader says they enjoyed so a book app can match meaningful thematic book recommendations.",
    hasSynopsis
      ? "Use the supplied verified `synopsis` AND the reader's own words together. Prioritize whatever the reader explicitly says they loved."
      : "No external synopsis was found. Only extract signals you genuinely recognize; if unsure, set confidence='low' and needs_follow_up=true.",
    "Return ONLY valid JSON with these exact keys:",
    '{"title":"...","type":"book|series|film|video|unknown","confidence":"high|medium|low","primary_genre":"...","subgenre":"...","core_theme":"...","narrative_premise":"...","setting":"...","qualities":["..."],"themes":["..."],"emotional_tone":"...","character_journey":"...","storytelling_style":"...","metadata_sufficient":true,"preference_sufficient":false,"needs_follow_up":false,"follow_up_question":null}',
    "Rules:",
    "- type MUST be one of: book, series, film, video, unknown.",
    "- primary_genre: broad primary genre (e.g. 'thriller', 'drama', 'biography', 'romance', 'war'). Empty \"\" if unknown.",
    "- core_theme: the SINGLE most central theme explaining WHY someone connects with this story (e.g. 'espionage and counter-terrorism', 'women's empowerment and self-respect', 'survival and resilience in war', 'poverty and economic inequality', 'family love and belonging'). Empty \"\" if unknown.",
    "- subgenre: specific subgenre/subject label (e.g. 'espionage counter-terrorism thriller', 'domestic psychological thriller', 'cozy village mystery', 'coming-of-age drama'), NOT just a broad label like 'thriller' or 'drama'. Empty \"\" if unknown.",
    "- narrative_premise: 1 short sentence describing the actual storyline/conflict (e.g. 'an intelligence operative infiltrates a terrorist network'). Empty \"\" if unknown.",
    "- metadata_sufficient: true ONLY if the supplied synopsis/facts give enough real evidence for meaningful themes, emotional tone, character arc, or storytelling style (false for vague 1-line blurbs or unrecognized titles).",
    "- preference_sufficient: true ONLY if the reader's own words explicitly state WHY they liked it (not just a bare title like 'I liked English Vinglish'). Verified movie metadata does NOT establish what the reader personally enjoyed.",
    "- When metadata_sufficient is false OR preference_sufficient is false, set needs_follow_up=true with ONE short optional question (e.g. 'What stood out most to you about it — the story, characters, or mood?').",
    "- setting: short phrase for the main place and way of life (e.g. 'rural Indian village', 'urban Mumbai', 'small Swedish town'). Empty string \"\" if type is 'unknown' or no clear place.",
    "- qualities: 1 to 4 short everyday phrases (1-3 words each) describing its appeal.",
    "- themes: 1 to 4 concrete themes (e.g. 'self-respect', 'family relationships', 'learning something new', 'female independence'). Empty [] if unknown.",
    "- emotional_tone: short phrase for the feeling (e.g. 'warm, humorous, uplifting'). Empty \"\" if unknown.",
    "- character_journey: short phrase describing the protagonist's arc (e.g. 'overcoming insecurity to gain confidence'). Empty \"\" if unknown.",
    "- storytelling_style: short phrase (e.g. 'gentle comedy-drama, character-driven'). Empty \"\" if unknown.",
    "- If you do NOT clearly recognize this exact title AND no synopsis is supplied, set type='unknown', confidence='low', qualities=[], themes=[], emotional_tone='', character_journey='', storytelling_style='', needs_follow_up=true, follow_up_question='What stood out most to you about it — the story, characters, or mood?'.",
    "- NEVER invent plot details, authors, or themes not supported by the synopsis or well-known facts.",
  ].join(" ");

  return {
    system,
    user: JSON.stringify({
      input: String(inputText ?? "").trim(),
      ...(hasSynopsis
        ? {
            synopsis: String(mediaContext.synopsis).trim().slice(0, 700),
            ...(Array.isArray(mediaContext.genres) && mediaContext.genres.length > 0
              ? { mediaGenres: mediaContext.genres.slice(0, 5) }
              : {}),
          }
        : {}),
    }),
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
  const cleanList = (arr, maxLen = 4, maxChars = 48) => {
    if (type === "unknown" || !Array.isArray(arr)) return [];
    const seen = new Set();
    const out = [];
    for (const q of arr) {
      const clean = String(q ?? "").trim().slice(0, maxChars);
      const key = clean.toLowerCase();
      if (!clean || seen.has(key)) continue;
      seen.add(key);
      out.push(clean);
      if (out.length >= maxLen) break;
    }
    return out;
  };

  const qualities = cleanList(parsed?.qualities, 4, 40);
  const themes = cleanList(parsed?.themes, 4, 48);
  const primary_genre = type === "unknown" ? "" : String(parsed?.primary_genre ?? "").trim().slice(0, 60);
  const core_theme = type === "unknown" ? "" : String(parsed?.core_theme ?? "").trim().slice(0, 100);
  const subgenre = type === "unknown" ? "" : String(parsed?.subgenre ?? "").trim().slice(0, 80);
  const narrative_premise = type === "unknown" ? "" : String(parsed?.narrative_premise ?? "").trim().slice(0, 180);
  const emotional_tone = type === "unknown" ? "" : String(parsed?.emotional_tone ?? "").trim().slice(0, 80);
  const character_journey = type === "unknown" ? "" : String(parsed?.character_journey ?? "").trim().slice(0, 120);
  const storytelling_style = type === "unknown" ? "" : String(parsed?.storytelling_style ?? "").trim().slice(0, 100);
  const hasRichSignals = themes.length > 0 && Boolean(emotional_tone || character_journey || storytelling_style);
  const metadata_sufficient =
    type === "unknown"
      ? false
      : typeof parsed?.metadata_sufficient === "boolean"
        ? parsed.metadata_sufficient && hasRichSignals
        : hasRichSignals;
  // Detect bare-title inputs where reader hasn't told us what they personally liked
  const bareTitleInput =
    /^(?:i\s+(?:liked|loved|enjoyed|watched|read|finished)\s+)?[^,;.]+[.!?]?$/i.test(String(fallbackTitle ?? "").trim()) &&
    !/\b(because|for|about|humou?r|family|confidence|travel|friend|growth|mentor|independen|style|tone|pace|story|character|ending|dislike|hate|don't want|dont want|prefer|but)\b/i.test(String(fallbackTitle ?? ""));
  const preference_sufficient =
    type === "unknown"
      ? false
      : typeof parsed?.preference_sufficient === "boolean"
        ? parsed.preference_sufficient && !bareTitleInput
        : !bareTitleInput;
  const needs_follow_up =
    type === "unknown"
      ? true
      : Boolean(parsed?.needs_follow_up) || !metadata_sufficient || !preference_sufficient;
  const follow_up_question = needs_follow_up
    ? String(parsed?.follow_up_question ?? "").trim().slice(0, 160) ||
      "What stood out most to you about it — the story, the characters, or the mood?"
    : null;

  return {
    valid: true,
    error: null,
    data: {
      title,
      type,
      confidence,
      primary_genre,
      subgenre,
      core_theme,
      narrative_premise,
      setting,
      qualities,
      themes,
      emotional_tone,
      character_journey,
      storytelling_style,
      metadata_sufficient,
      preference_sufficient,
      needs_follow_up,
      follow_up_question,
    },
  };
}

async function singleAttempt(text, model, apiKey, mediaContext = null) {
  const { system, user } = buildTasteExtractPrompt(text, mediaContext);
  const res = await fetch(SARVAM_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-subscription-key": apiKey,
    },
    body: JSON.stringify({
      model,
      max_tokens: 320,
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
  mediaContext = null,
  model = DEFAULT_TASTE_MODEL,
  apiKey = process.env.SARVAM_API_KEY,
}) {
  if (!apiKey) throw new Error("Missing SARVAM_API_KEY.");
  const first = await singleAttempt(text, model, apiKey, mediaContext);
  if (first.valid) {
    return { ...first, retried: false, model };
  }

  const second = await singleAttempt(text, model, apiKey, mediaContext);
  return {
    ...second,
    retried: true,
    model,
    promptTokens: first.promptTokens + second.promptTokens,
    completionTokens: first.completionTokens + second.completionTokens,
  };
}
