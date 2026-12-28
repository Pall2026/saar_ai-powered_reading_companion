/**
 * Phase J: Restart coach with strict 4-field JSON contract.
 * Required fields: problem_line, do_this, if_stuck, done_when.
 * Rejects any reply missing a required field and supports 1 retry.
 */

import { retrieveRelevantStrategies } from "./reading_strategies.mjs";

const SARVAM_ENDPOINT = "https://api.sarvam.ai/v1/chat/completions";
export const DEFAULT_RESTART_MODEL = "sarvam-105b-conversations";

const REQUIRED_FIELDS = ["problem_line", "do_this", "if_stuck", "done_when"];

export function clampTargetPages(rawPages, timeToday) {
  const maxForTime = Math.max(1, Math.round((Number(timeToday) || 5) * 0.7));
  const num = Number(rawPages);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.max(1, Math.min(maxForTime, Math.round(num)));
}

export function buildRestartCoachPrompt({
  title = "",
  stoppingSpot = "",
  timeToday,
  problem = "",
  readerHistory = null,
  strategies = [],
  isRetry = false,
}) {
  const maxPages = Math.max(1, Math.round((Number(timeToday) || 5) * 0.7));
  const strategyContext = Array.isArray(strategies) && strategies.length > 0
    ? `Evidence-based reading strategies retrieved for this reader's exact problem (apply what fits naturally, never cite raw URLs): ${strategies
        .map((s) => `[${s.title} — ${s.source}]: ${s.guidance}`)
        .join(" | ")}`
    : "";
  const historyNote = readerHistory && typeof readerHistory === "object"
    ? "Consider readerHistory (previous session pace, weekly return frequency, paused/abandoned/completed books, and current progress). When someone has paused/abandoned books before or has a low weekly return count, favor smaller, repeatable sessions over ambitious targets."
    : "";
  const system = [
    "You are Saar, a calm reading helper for adults in India restarting an unfinished book.",
    "Use simple, everyday words. Be concise, warm, and genuinely specific to the reader's EXACT problem.",
    `Use the reader's exact book title, stopping place, problem, and chosen time (${timeToday} minutes).`,
    `Choose target_pages (integer between 1 and ${maxPages}) sized to real human capability — what a real person with this exact problem, energy, and focus can calmly finish and understand in ${timeToday} minutes (smaller when friction is high, never pushing for speed or volume).`,
    historyNote,
    "Reason directly from whatever problem the reader wrote — it could be anything (environment, emotions, energy, focus, language, memory, social life, perfectionism, schedule, or anything unexpected). Never force it into a preset category.",
    strategyContext,
    "Write do_this as ONE calm, short step (MAX 20 words, 1-2 lines). Never write a paragraph.",
    "Write if_stuck as ONE crisp backup tip (MAX 18 words). Never write a paragraph.",
    "Write problem_line in MAX 12 words.",
    "Write done_when in MAX 10 words.",
    "NEVER invent plot details, characters, or content about the book.",
    "NEVER write the literal label 'stoppingPlace' or 'timeToday'.",
    'Avoid filler/vague words: "continue", "keep reading", "comfort", "window", "ease back in".',
    "Do NOT diagnose medical/mental conditions and do NOT guilt or lecture.",
    "If the reader mentions eye strain, headaches, or health issues, gently suggest seeing a doctor or eye specialist.",
    "ONLY set distress=true for explicit self-harm, suicidal thoughts, or severe personal crisis — NEVER for reading frustration such as feeling stupid, slow, or confused by a book.",
    "Set hard_language=true if the reader says English/language/vocabulary is hard to understand, else false.",
    "if_stuck MUST give a concrete way to keep going tailored to their exact problem — NEVER just say 'stop'.",
    "done_when MUST state clearly when to stop using the reader's chosen time or which part of the book.",
    `Respond with ONLY valid JSON containing ALL required fields: {"problem_line":"...","do_this":"...","if_stuck":"...","done_when":"...","target_pages":${Math.min(2, maxPages)},"hard_language":false,"distress":false}`,
    isRetry ? "IMPORTANT: Your previous reply was missing a required field. Include non-empty problem_line, do_this, if_stuck, and done_when." : "",
  ].filter(Boolean).join(" ");

  const user = JSON.stringify({
    book: title || "your book",
    where: stoppingSpot || "where you stopped",
    minutesToday: timeToday,
    problem: problem || "hard to get started",
    ...(readerHistory && typeof readerHistory === "object" ? { readerHistory } : {}),
  });

  return { system, user };
}

export function parseCoachJson(rawText, { timeToday = 5 } = {}) {
  const cleaned = String(rawText ?? "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return { valid: false, missing: ["json"], error: "invalid_json", data: null };
  }

  const distress = Boolean(parsed?.distress);
  if (distress) {
    return {
      valid: true,
      missing: [],
      error: null,
      data: {
        problem_line: String(parsed?.problem_line ?? "").trim(),
        do_this: "",
        if_stuck: "",
        done_when: "",
        target_pages: null,
        hard_language: false,
        distress: true,
      },
    };
  }

  const missing = REQUIRED_FIELDS.filter(
    (f) => typeof parsed?.[f] !== "string" || !parsed[f].trim()
  );
  if (missing.length > 0) {
    return { valid: false, missing, error: `missing_fields:${missing.join(",")}`, data: null };
  }

  return {
    valid: true,
    missing: [],
    error: null,
    data: {
      problem_line: parsed.problem_line.trim(),
      do_this: parsed.do_this.trim(),
      if_stuck: parsed.if_stuck.trim(),
      done_when: parsed.done_when.trim(),
      target_pages: clampTargetPages(parsed?.target_pages, timeToday),
      hard_language: Boolean(parsed?.hard_language),
      distress: false,
    },
  };
}

async function singleAttempt({ title, stoppingSpot, timeToday, problem, readerHistory, strategies, isRetry, model, apiKey }) {
  const { system, user } = buildRestartCoachPrompt({ title, stoppingSpot, timeToday, problem, readerHistory, strategies, isRetry });
  const startMs = Date.now();
  const res = await fetch(SARVAM_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-subscription-key": apiKey,
    },
    body: JSON.stringify({
      model,
      max_tokens: 280,
      temperature: 0.3,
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
  const parsed = parseCoachJson(rawContent, { timeToday });
  return {
    ...parsed,
    elapsedMs,
    promptTokens: usage.prompt_tokens ?? 0,
    completionTokens: usage.completion_tokens ?? 0,
    rawContent,
  };
}

export async function callRestartCoach({
  title = "",
  stoppingSpot = "",
  timeToday,
  problem = "",
  readerHistory = null,
  model = DEFAULT_RESTART_MODEL,
  apiKey = process.env.SARVAM_API_KEY,
}) {
  if (!apiKey) throw new Error("Missing SARVAM_API_KEY.");
  if (!timeToday || !Number.isFinite(Number(timeToday))) {
    throw new Error("timeToday is required before calling the restart coach.");
  }

  // Retrieve top-2 evidence-based reading/habit psychology strategies via RAG
  const rag = await retrieveRelevantStrategies(problem, { topK: 2, apiKey });
  const strategySources = rag.strategies.map((s) => ({
    title: s.title,
    source: s.source,
    sourceUrl: s.sourceUrl,
  }));

  let first = await singleAttempt({
    title,
    stoppingSpot,
    timeToday: Number(timeToday),
    problem,
    readerHistory,
    strategies: rag.strategies,
    isRetry: false,
    model,
    apiKey,
  });
  if (first.valid) {
    return {
      ...first,
      retried: false,
      model,
      ragMethod: rag.method,
      strategySources,
      promptTokens: first.promptTokens + rag.promptTokens,
    };
  }

  // Reject missing-field reply and retry ONCE
  let second = await singleAttempt({
    title,
    stoppingSpot,
    timeToday: Number(timeToday),
    problem,
    readerHistory,
    strategies: rag.strategies,
    isRetry: true,
    model,
    apiKey,
  });
  return {
    ...second,
    retried: true,
    model,
    ragMethod: rag.method,
    strategySources,
    promptTokens: first.promptTokens + second.promptTokens + rag.promptTokens,
    completionTokens: first.completionTokens + second.completionTokens,
    elapsedMs: first.elapsedMs + second.elapsedMs,
  };
}
