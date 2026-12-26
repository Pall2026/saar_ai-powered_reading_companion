/**
 * Phase G: Free-form AI restart coach (NO categories, keyword matching, or preset answers).
 * Sends the reader's exact (PII-filtered) words to Sarvam with title, stopping place, and time.
 * Clamps goal strictly to 1–5 pages or 3–15 minutes.
 */

const SARVAM_ENDPOINT = "https://api.sarvam.ai/v1/chat/completions";
export const DEFAULT_RESTART_MODEL = "sarvam-105b-conversations";

export function clampCoachAmount(amount, unit) {
  const safeUnit = unit === "minutes" ? "minutes" : "pages";
  const num = Number(amount);
  if (safeUnit === "minutes") {
    return {
      unit: "minutes",
      amount: Number.isFinite(num) ? Math.min(15, Math.max(3, Math.round(num))) : 5,
    };
  }
  return {
    unit: "pages",
    amount: Number.isFinite(num) ? Math.min(5, Math.max(1, Math.round(num))) : 2,
  };
}

export function buildRestartCoachPrompt({
  title = "",
  stoppingSpot = "",
  dailyMinutes = 10,
  problem = "",
  followupReply = "",
  pushbackReply = "",
}) {
  const system = [
    "You are Saar, a calm, respectful reading companion helping an adult in India restart an unfinished book.",
    "Do NOT invent any plot details, characters, or content about the book.",
    "Do NOT diagnose medical/mental conditions and do NOT guilt or lecture the reader.",
    "If the reader mentions eye strain, headaches, or health problems, gently suggest seeing a doctor or eye specialist.",
    "If the reader expresses self-harm, suicidal thoughts, or severe crisis, set distress=true and respond with brief care.",
    "Keep the reading step tiny: strictly 1–5 pages OR 3–15 minutes.",
    "If the reader's problem is genuinely unclear AND followupReply is empty, leave step empty and ask ONE short follow_up_question.",
    "Otherwise, always give ONE concrete, doable step tailored to their exact words (and respect pushbackReply if provided).",
    'Respond with ONLY valid JSON: {"what_i_understood":"...","step":"...","amount":2,"unit":"pages","why_it_helps":"...","follow_up_question":null,"distress":false}',
  ].join(" ");

  const user = JSON.stringify({
    bookTitle: title || "(not provided)",
    stoppingPlace: stoppingSpot || "(not provided)",
    easyMinutes: dailyMinutes,
    problem: problem || "(reader wants a tiny start)",
    followupReply: followupReply || null,
    pushbackReply: pushbackReply || null,
  });

  return { system, user };
}

export function parseCoachJson(rawText) {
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

  const distress = Boolean(parsed?.distress);
  const { unit, amount } = clampCoachAmount(parsed?.amount, parsed?.unit);

  return {
    valid: true,
    error: null,
    data: {
      what_i_understood: String(parsed?.what_i_understood ?? "").trim(),
      step: String(parsed?.step ?? "").trim(),
      amount,
      unit,
      why_it_helps: String(parsed?.why_it_helps ?? "").trim(),
      follow_up_question: parsed?.follow_up_question ? String(parsed.follow_up_question).trim() : null,
      distress,
    },
  };
}

export async function callRestartCoach({
  title = "",
  stoppingSpot = "",
  dailyMinutes = 10,
  problem = "",
  followupReply = "",
  pushbackReply = "",
  model = DEFAULT_RESTART_MODEL,
  reasoningEffort = undefined,
  apiKey = process.env.SARVAM_API_KEY,
}) {
  if (!apiKey) throw new Error("Missing SARVAM_API_KEY.");
  const { system, user } = buildRestartCoachPrompt({
    title,
    stoppingSpot,
    dailyMinutes,
    problem,
    followupReply,
    pushbackReply,
  });

  const body = {
    model,
    max_tokens: 450,
    temperature: 0.4,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
  };
  if (reasoningEffort) {
    body.reasoning_effort = reasoningEffort;
  }

  const startMs = Date.now();
  const res = await fetch(SARVAM_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-subscription-key": apiKey,
    },
    body: JSON.stringify(body),
  });
  const elapsedMs = Date.now() - startMs;

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Sarvam coach HTTP ${res.status}: ${errText.slice(0, 160)}`);
  }

  const data = await res.json();
  const rawContent = data?.choices?.[0]?.message?.content ?? "";
  const usage = data?.usage ?? { prompt_tokens: 0, completion_tokens: 0 };
  const parsed = parseCoachJson(rawContent);

  return {
    ...parsed,
    model,
    elapsedMs,
    promptTokens: usage.prompt_tokens ?? 0,
    completionTokens: usage.completion_tokens ?? 0,
    rawContent,
  };
}
