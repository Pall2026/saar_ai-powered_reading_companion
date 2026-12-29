/**
 * One-word or one-line English explainer (max 60 words).
 * Explains ONLY the supplied text — never guesses chapter or plot context.
 * - Word: { mode: "word", easy_english (1 simple meaning), example (1 everyday example), hindi }
 * - Line: { mode: "line", easy_english (2 short sentences in easy English), example: "", hindi }
 * No extra word list.
 */

const SARVAM_ENDPOINT = "https://api.sarvam.ai/v1/chat/completions";
const MODEL = "sarvam-105b-conversations";
export const MAX_SENTENCE_WORDS = 60;

export function countSentenceWords(text) {
  const clean = String(text ?? "").trim();
  if (!clean) return 0;
  return clean.split(/\s+/).length;
}

export function isSingleWord(text) {
  return countSentenceWords(text) === 1;
}

export function validateSentenceInput(sentence) {
  const clean = String(sentence ?? "").trim();
  const words = countSentenceWords(clean);
  if (!clean) return { ok: false, error: "Please enter a word or line.", words: 0 };
  if (words > MAX_SENTENCE_WORDS) {
    return { ok: false, error: `Please keep it under ${MAX_SENTENCE_WORDS} words.`, words };
  }
  return { ok: true, error: null, words, sentence: clean, mode: words === 1 ? "word" : "line" };
}

export function parseExplanationJson(rawText, inputText = "") {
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

  const inferredMode =
    parsed?.mode === "word" || parsed?.mode === "line"
      ? parsed.mode
      : isSingleWord(inputText)
        ? "word"
        : "line";

  const easy_english = String(parsed?.easy_english ?? "").trim();
  const example = inferredMode === "word" ? String(parsed?.example ?? "").trim() : "";
  const hindi = String(parsed?.hindi ?? "").trim();
  const kannada = String(parsed?.kannada ?? "").trim();

  if (!easy_english || !hindi) {
    return { valid: false, error: "missing_fields", data: null };
  }
  if (inferredMode === "word" && !example) {
    return { valid: false, error: "missing_example", data: null };
  }

  return {
    valid: true,
    error: null,
    data: { mode: inferredMode, easy_english, example, hindi, ...(kannada ? { kannada } : {}) },
  };
}

export async function explainSentence({ sentence, apiKey = process.env.SARVAM_API_KEY }) {
  if (!apiKey) throw new Error("Missing SARVAM_API_KEY.");
  const check = validateSentenceInput(sentence);
  if (!check.ok) throw new Error(check.error);

  const system =
    check.mode === "word"
      ? [
          "You are Saar, a calm reading helper for adults in India.",
          "The user typed ONE English word.",
          "Return: (1) easy_english — ONE simple, everyday meaning (max 1 short sentence),",
          "(2) example — ONE everyday example sentence using the word,",
          "(3) hindi — natural Hindi meaning and short Hindi translation of the example,",
          "(4) kannada — natural Kannada meaning and short Kannada translation of the example.",
          "Do NOT add any word list or extra commentary.",
          'Respond with ONLY valid JSON: {"mode":"word","easy_english":"...","example":"...","hindi":"...","kannada":"..."}',
        ].join(" ")
      : [
          "You are Saar, a calm reading helper for adults in India.",
          "Explain ONLY the single line provided by the user. Do NOT guess what the book or chapter says.",
          "Return: (1) easy_english — exactly TWO short sentences in easy English explaining this line,",
          "(2) example — empty string \"\",",
          "(3) hindi — natural Hindi meaning of this line in 1–2 short sentences,",
          "(4) kannada — natural Kannada meaning of this line in 1–2 short sentences.",
          "Do NOT add any word list or extra commentary.",
          'Respond with ONLY valid JSON: {"mode":"line","easy_english":"...","example":"","hindi":"...","kannada":"..."}',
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
      max_tokens: 240,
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
  const parsed = parseExplanationJson(rawContent, check.sentence);

  return {
    ...parsed,
    elapsedMs,
    promptTokens: usage.prompt_tokens ?? 0,
    completionTokens: usage.completion_tokens ?? 0,
    rawContent,
  };
}
