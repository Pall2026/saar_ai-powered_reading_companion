/**
 * Phase H: Ultra-concise free-form AI restart coach (NO categories, keyword matching, or presets).
 * - Requires explicit `timeToday` (never assumes a default).
 * - Everyday words, one line on the problem, up to 3 short steps, <= 40 words total.
 * - Bans "comfort", "window", and "ease back in".
 * - Clamps goal strictly to 1–5 pages or 3–15 minutes.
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

export function countWords(problemLine = "", steps = []) {
  const combined = [problemLine, ...(Array.isArray(steps) ? steps : [])].join(" ").trim();
  if (!combined) return 0;
  return combined.split(/\s+/).length;
}

export function buildRestartCoachPrompt({
  title = "",
  stoppingSpot = "",
  timeToday,
  problem = "",
  followupReply = "",
  pushbackReply = "",
}) {
  const system = [
    "You are Saar, a calm reading helper for adults in India restarting an unfinished book.",
    "Use everyday, plain words. Keep the ENTIRE reply (problem_line + all steps combined) under 40 words total.",
    'NEVER use these words/phrases: "continue", "keep reading", "comfort", "window", or "ease back in".',
    "Do NOT invent any plot details, characters, or content about the book.",
    "Do NOT diagnose medical/mental conditions and do NOT lecture or guilt the reader.",
    "If the reader mentions eye strain, headaches, or health issues, gently suggest seeing a doctor or eye specialist.",
    "If the reader expresses self-harm, suicidal thoughts, or severe crisis, set distress=true and respond briefly with care.",
    `Use ONLY the reader's chosen time (${timeToday} minutes) — never pick a different number of minutes.`,
    "Every step MUST state: (1) what to do, (2) which part of the book (e.g. stoppingPlace or page/paragraph), and (3) when to stop.",
    "Return one short problem_line plus up to 3 short, specific action steps.",
    "If the reader's problem is too vague (e.g. just 'stuck', 'hard', 'idk', or empty) AND followupReply is empty, leave steps as [] and ask ONE short follow_up_question first.",
    'Respond with ONLY valid JSON: {"problem_line":"...","steps":["..."],"amount":' + timeToday + ',"unit":"minutes","follow_up_question":null,"distress":false}',
  ].join(" ");

  const user = JSON.stringify({
    bookTitle: title || "(not provided)",
    stoppingPlace: stoppingSpot || "(not provided)",
    timeTodayMinutes: timeToday,
    problem: problem || "(reader wants a small start)",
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
  const steps = Array.isArray(parsed?.steps)
    ? parsed.steps.map((s) => String(s ?? "").trim()).filter(Boolean).slice(0, 3)
    : parsed?.step
    ? [String(parsed.step).trim()]
    : [];

  return {
    valid: true,
    error: null,
    data: {
      problem_line: String(parsed?.problem_line ?? parsed?.what_i_understood ?? "").trim(),
      steps,
      step: steps[0] ?? "",
      amount,
      unit,
      follow_up_question: parsed?.follow_up_question ? String(parsed.follow_up_question).trim() : null,
      distress,
    },
  };
}

export async function callRestartCoach({
  title = "",
  stoppingSpot = "",
  timeToday,
  problem = "",
  followupReply = "",
  pushbackReply = "",
  model = DEFAULT_RESTART_MODEL,
  apiKey = process.env.SARVAM_API_KEY,
}) {
  if (!apiKey) throw new Error("Missing SARVAM_API_KEY.");
  if (!timeToday || !Number.isFinite(Number(timeToday))) {
    throw new Error("timeToday is required before calling the restart coach.");
  }

  const { system, user } = buildRestartCoachPrompt({
    title,
    stoppingSpot,
    timeToday: Number(timeToday),
    problem,
    followupReply,
    pushbackReply,
  });

  const startMs = Date.now();
  const res = await fetch(SARVAM_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-subscription-key": apiKey,
    },
    body: JSON.stringify({
      model,
      max_tokens: 260,
      temperature: 0.35,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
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
