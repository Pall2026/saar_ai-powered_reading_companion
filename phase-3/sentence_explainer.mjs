/**
 * Phase I: One-sentence English explainer (max 60 words).
 * Explains ONLY the supplied sentence — never guesses chapter or plot context.
 * Returns JSON: { easy_english, hindi, hard_words: [{ word, meaning }] (up to 2) }
 */

const SARVAM_ENDPOINT = "https://api.sarvam.ai/v1/chat/completions";
const MODEL = "sarvam-105b-conversations";
export const MAX_SENTENCE_WORDS = 60;

export function countSentenceWords(text) {
  const clean = String(text ?? "").trim();
  if (!clean) return 0;
  return clean.split(/\s+/).length;
}

export function validateSentenceInput(sentence) {
  const clean = String(sentence ?? "").trim();
  const words = countSentenceWords(clean);
  if (!clean) return { ok: false, error: "Please enter one sentence.", words: 0 };
  if (words > MAX_SENTENCE_WORDS) {
    return { ok: false, error: `Please keep it under ${MAX_SENTENCE_WORDS} words (currently ${words}).`, words };
  }
  return { ok: true, error: null, words, sentence: clean };
}

export function parseExplanationJson(rawText) {
  const cleaned = String(rawText ?? "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return { valid: false, error: "invalid_json", data: null };
  }

  const hardWords = Array.isArray(parsed?.hard_words)
    ? parsed.hard_words
        .filter((w) => w && w.word && w.meaning)
        .slice(0, 2)
        .map((w) => ({
          word: String(w.word).trim(),
          meaning: String(w.meaning).trim(),
        }))
    : [];

  const easy_english = String(parsed?.easy_english ?? "").trim();
  const hindi = String(parsed?.hindi ?? "").trim();
  if (!easy_english || !hindi) {
    return { valid: false, error: "missing_fields", data: null };
  }

  return {
    valid: true,
    error: null,
    data: { easy_english, hindi, hard_words: hardWords },
  };
}

export async function explainSentence({ sentence, apiKey = process.env.SARVAM_API_KEY }) {
  if (!apiKey) throw new Error("Missing SARVAM_API_KEY.");
  const check = validateSentenceInput(sentence);
  if (!check.ok) throw new Error(check.error);

  const system = [
    "You are Saar, a calm reading helper for adults in India.",
    "Explain ONLY the single sentence provided by the user.",
    "Do NOT guess what the book, chapter, or surrounding story says.",
    "Return: (1) easy_english — plain, simple English rewrite of only this sentence, (2) hindi — natural Hindi meaning of only this sentence, (3) hard_words — exactly 2 harder words from this sentence with short plain meanings.",
    'Respond with ONLY valid JSON: {"easy_english":"...","hindi":"...","hard_words":[{"word":"...","meaning":"..."},{"word":"...","meaning":"..."}]}',
  ].join(" ");

  const startMs = Date.now();
  const res = await fetch(SARVAM_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-subscription-key": apiKey,
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 280,
      temperature: 0.2,
      messages: [
        { role: "system", content: system },
        { role: "user", content: check.sentence },
      ],
    }),
  });
  const elapsedMs = Date.now() - startMs;

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Sarvam explain HTTP ${res.status}: ${errText.slice(0, 160)}`);
  }

  const data = await res.json();
  const rawContent = data?.choices?.[0]?.message?.content ?? "";
  const usage = data?.usage ?? { prompt_tokens: 0, completion_tokens: 0 };
  const parsed = parseExplanationJson(rawContent);

  return {
    ...parsed,
    elapsedMs,
    promptTokens: usage.prompt_tokens ?? 0,
    completionTokens: usage.completion_tokens ?? 0,
    rawContent,
  };
}
