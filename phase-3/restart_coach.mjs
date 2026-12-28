/**
 * Personalised Reading-Goal Engine (Phase J v2).
 *
 * 1. Classifies the reader's stated difficulty FIRST (`difficulty_category`).
 * 2. Generates a concise, problem-specific intervention directly addressing it.
 * 3. Uses available time, readerHistory pace/consistency, and book progress.
 * 4. Enforces a server-side contradiction guard (e.g. never advise a book-switcher
 *    to pick up another book unless they explicitly asked to reconsider their book).
 * 5. Zero unverified "Backed by" citations.
 */

const SARVAM_ENDPOINT = "https://api.sarvam.ai/v1/chat/completions";
export const DEFAULT_RESTART_MODEL = "sarvam-105b-conversations";

const REQUIRED_FIELDS = ["problem_line", "do_this", "if_stuck", "done_when"];

export const DIFFICULTY_CATEGORIES = [
  "book_switching",
  "not_returning",
  "losing_interest",
  "hard_language",
  "lack_of_time",
  "overwhelmed",
  "focus_distraction",
  "other",
];

/**
 * Deterministic fallback/hint classifier for the reader's stated difficulty.
 * Keeps categories distinct so interventions are never interchangeable.
 */
export function classifyReadingDifficulty(problem = "") {
  const p = String(problem || "").toLowerCase();
  if (!p.trim()) return "other";

  if (/\b(switch|switching|jump|jumping|another book|new book|multiple books|too many books|half[- ]read|start new|abandon)\b/.test(p)) {
    return "book_switching";
  }
  if (/\b(next day|come back|return|consistency|consistent|streak|forget to read|days? go by|stopped after|skip days?|routine)\b/.test(p)) {
    return "not_returning";
  }
  if (/\b(boring|bored|lost interest|lose interest|dull|slow part|dragging|not interesting|don't like|dont like|uninteresting)\b/.test(p)) {
    return "losing_interest";
  }
  if (/\b(english|word|words|vocabulary|vocab|language|understand|confus|hard to read|complex|dense|jargon|concept|dialogue)\b/.test(p)) {
    return "hard_language";
  }
  if (/\b(busy|no time|lack of time|work|schedule|rush|minutes|hectic|don't have time|dont have time|short on time)\b/.test(p)) {
    return "lack_of_time";
  }
  if (/\b(overwhelm|too long|thick|huge|big book|many pages|intimidat|exhausted|scared to start|heavy)\b/.test(p)) {
    return "overwhelmed";
  }
  if (/\b(phone|distract|focus|concentrat|adhd|noise|noisy|roommate|mind wander|scroll|notification)\b/.test(p)) {
    return "focus_distraction";
  }
  return "other";
}

/**
 * Detects whether the user explicitly asked to reconsider/replace their current book.
 */
export function userWantsToReconsiderBook(problem = "") {
  const p = String(problem || "").toLowerCase();
  return /\b(drop it|quit this book|stop reading it forever|pick a different book|replace this book|reconsider|should i switch)\b/.test(p);
}

/**
 * Contradiction guard: never tell a book-switcher (or someone trying to finish their book)
 * to put this book down and open another book unless they explicitly asked to reconsider it.
 */
export function findContradiction({ category, problem = "", data = null }) {
  if (!data) return null;
  if (category === "book_switching" && !userWantsToReconsiderBook(problem)) {
    const combined = `${data.do_this || ""} ${data.if_stuck || ""} ${data.done_when || ""}`.toLowerCase();
    if (/\b(another book|different book|switch to|open a new book|pick a different|try a lighter book|put it aside for another)\b/.test(combined)) {
      return "contradiction:advised_switching_books";
    }
  }
  return null;
}

/**
 * Computes a realistic upper bound for pages in `timeToday` minutes,
 * factoring in difficulty category and reader history instead of a blind 0.7 rate for everyone.
 */
export function computeMaxRealisticPages({ timeToday = 5, category = "other", readerHistory = null }) {
  const mins = Math.max(1, Number(timeToday) || 5);
  let rate = 0.7; // default baseline pages/min

  if (category === "hard_language") rate = 0.35;
  else if (category === "overwhelmed") rate = 0.35;
  else if (category === "focus_distraction") rate = 0.4;
  else if (category === "losing_interest") rate = 0.45;
  else if (category === "book_switching") rate = 0.45;
  else if (category === "not_returning") rate = 0.45;
  else if (category === "lack_of_time") rate = 0.6;

  // Factor in previous behaviour: frequent pauses/abandons -> gentler repeatable pace
  if (readerHistory && typeof readerHistory === "object") {
    const pausedOrAbandoned =
      (Number(readerHistory.pausedBooks) || 0) + (Number(readerHistory.abandonedBooks) || 0);
    const weeklyDays = Number(readerHistory.daysReadThisWeek) || 0;
    if (pausedOrAbandoned >= 2 || weeklyDays === 0) {
      rate = Math.min(rate, 0.45);
    }
  }

  return Math.max(1, Math.round(mins * rate));
}

export function clampTargetPages(rawPages, timeToday, { category = "other", readerHistory = null } = {}) {
  const maxForSituation = computeMaxRealisticPages({ timeToday, category, readerHistory });
  const num = Number(rawPages);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.max(1, Math.min(maxForSituation, Math.round(num)));
}

/**
 * Keeps page-count mentions in `do_this` consistent with the final `target_pages`
 * so the displayed number and instruction never contradict each other.
 */
export function alignDoThisPageCount(doThis = "", targetPages) {
  const text = String(doThis || "").trim();
  const n = Number(targetPages);
  if (!text || !Number.isFinite(n) || n < 1) return text;
  const word = n === 1 ? "page" : "pages";
  return text.replace(
    /\b(read|finish|try|skim)\s+(?:just\s+|about\s+|only\s+)?(\d+|one|two|three|four|five)\s+pages?\b/gi,
    (match, verb) => {
      const prefix = /just\s+/i.test(match) ? "just " : /only\s+/i.test(match) ? "only " : "";
      return `${verb} ${prefix}${n} ${word}`;
    }
  );
}

const INTERVENTION_GUIDE_BY_CATEGORY = {
  book_switching:
    "The reader struggles with switching between books. Keep them on THIS exact book. Do NOT suggest switching, dropping, or opening another book. Give one concrete step to resume THIS book and leave a clear next-page bookmark/cue for tomorrow.",
  not_returning:
    "The reader reads once but struggles to return the next day. Give a simple restart cue: read a small amount today AND end by saving the exact stopping line or a 1-line note so tomorrow's restart takes zero effort.",
  losing_interest:
    "The reader finds the current part slow or boring. Give a concrete way to test the next small stretch (e.g. look for one question/turning point, or skim to the next scene) without quitting immediately.",
  hard_language:
    "The reader finds the language or concepts hard. Keep target_pages small, give a concrete comprehension strategy (context-first reading, breaking a sentence down), and invite them to use Ask Saar for tough words/lines.",
  lack_of_time:
    "The reader is short on time. Create a crisp, realistic micro-session that fits cleanly inside their exact chosen minutes and stops right on time without guilt.",
  overwhelmed:
    "The reader feels overwhelmed by the book's length or weight. Shrink focus to just today's tiny visible slice so the rest of the book doesn't matter today.",
  focus_distraction:
    "The reader struggles with focus or distractions. Give one concrete physical cue tied to their exact distraction (phone/noise/mind wandering) before starting their short reading slice.",
  other:
    "Address the reader's EXACT stated difficulty directly with a practical, realistic step — never generic reading advice.",
};

export function buildRestartCoachPrompt({
  title = "",
  stoppingSpot = "",
  timeToday,
  problem = "",
  readerHistory = null,
  isRetry = false,
  retryReason = "",
}) {
  const category = classifyReadingDifficulty(problem);
  const maxPages = computeMaxRealisticPages({ timeToday, category, readerHistory });
  const suggestedPages = Math.min(maxPages, category === "lack_of_time" ? maxPages : Math.max(1, Math.min(2, maxPages)));
  const categoryGuide = INTERVENTION_GUIDE_BY_CATEGORY[category] || INTERVENTION_GUIDE_BY_CATEGORY.other;

  const historyNote = readerHistory && typeof readerHistory === "object"
    ? "Use readerHistory (usualMinutes, daysReadThisWeek, pausedBooks, abandonedBooks, completedBooks, currentPage) to keep today's goal realistic and repeatable."
    : "";

  const system = [
    "You are Saar, a calm reading helper for adults in India restarting an unfinished book.",
    "STEP 1: Confirm the reader's actual difficulty category from: book_switching, not_returning, losing_interest, hard_language, lack_of_time, overwhelmed, focus_distraction, other.",
    `Likely category based on reader's words: "${category}".`,
    `INTERVENTION RULE: ${categoryGuide}`,
    `Choose target_pages between 1 and ${maxPages} (realistic for ${timeToday} minutes AND this difficulty).`,
    `Ensure do_this uses the EXACT same target_pages number (no mismatched page count) and matches ${timeToday} minutes.`,
    historyNote,
    "Write do_this as ONE clear, specific, actionable step (MAX 22 words). No generic filler.",
    'Avoid filler/vague words: "continue", "keep reading", "comfort", "window", "ease back in".',
    "Write if_stuck as ONE concrete backup tip that solves the SAME difficulty (MAX 18 words). NEVER contradict the goal.",
    "Write problem_line in MAX 12 words acknowledging their exact difficulty.",
    "Write done_when in MAX 10 words stating when to stop using their chosen time or which part of the book.",
    "NEVER invent a specific page number when the reader only gave a chapter or stopping spot — use their exact words.",
    "NEVER advise switching to another book or starting a different book unless the reader explicitly asks to reconsider their current book.",
    "NEVER cite studies, authors, psychologists, or web sources.",
    "NEVER invent plot details, characters, or content about the book.",
    "NEVER diagnose medical/mental conditions. If eye strain/headaches/health are mentioned, gently suggest seeing a doctor.",
    "ONLY set distress=true for explicit self-harm, suicidal thoughts, or severe personal crisis.",
    "Set hard_language=true if the difficulty is language/vocabulary/concepts, else false.",
    `Respond with ONLY valid JSON: {"difficulty_category":"${category}","problem_line":"...","do_this":"...","if_stuck":"...","done_when":"...","target_pages":${suggestedPages},"hard_language":${category === "hard_language"},"distress":false}`,
    isRetry ? `IMPORTANT RETRY (${retryReason || "fix required"}): Follow every rule above strictly and include all required non-empty fields.` : "",
  ].filter(Boolean).join(" ");

  const user = JSON.stringify({
    book: title || "your book",
    where: stoppingSpot || "where you stopped",
    minutesToday: timeToday,
    problem: problem || "hard to get started",
    ...(readerHistory && typeof readerHistory === "object" ? { readerHistory } : {}),
  });

  return { system, user, category, maxPages };
}

export function parseCoachJson(rawText, { timeToday = 5, category = "other", readerHistory = null } = {}) {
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
        difficulty_category: category,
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

  const resolvedCategory = DIFFICULTY_CATEGORIES.includes(parsed?.difficulty_category)
    ? parsed.difficulty_category
    : category;
  const maxPages = computeMaxRealisticPages({ timeToday, category: resolvedCategory, readerHistory });
  const targetPages =
    clampTargetPages(parsed?.target_pages, timeToday, { category: resolvedCategory, readerHistory }) ??
    Math.min(maxPages, Math.max(1, Math.round(maxPages)));

  return {
    valid: true,
    missing: [],
    error: null,
    data: {
      difficulty_category: resolvedCategory,
      problem_line: parsed.problem_line.trim(),
      do_this: alignDoThisPageCount(parsed.do_this.trim(), targetPages),
      if_stuck: parsed.if_stuck.trim(),
      done_when: parsed.done_when.trim(),
      target_pages: targetPages,
      hard_language: Boolean(parsed?.hard_language) || resolvedCategory === "hard_language",
      distress: false,
    },
  };
}

async function singleAttempt({ title, stoppingSpot, timeToday, problem, readerHistory, isRetry, retryReason, model, apiKey }) {
  const { system, user, category } = buildRestartCoachPrompt({
    title,
    stoppingSpot,
    timeToday,
    problem,
    readerHistory,
    isRetry,
    retryReason,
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
      max_tokens: 280,
      temperature: 0.25,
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
  const parsed = parseCoachJson(rawContent, { timeToday, category, readerHistory });
  const contradiction = parsed.valid
    ? findContradiction({ category: parsed.data.difficulty_category, problem, data: parsed.data })
    : null;

  return {
    ...parsed,
    valid: parsed.valid && !contradiction,
    error: contradiction || parsed.error,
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

  const first = await singleAttempt({
    title,
    stoppingSpot,
    timeToday: Number(timeToday),
    problem,
    readerHistory,
    isRetry: false,
    retryReason: "",
    model,
    apiKey,
  });
  if (first.valid) {
    return { ...first, retried: false, model };
  }

  // Reject missing fields OR contradictory advice and retry ONCE with explicit correction
  const retryReason = first.error === "contradiction:advised_switching_books"
    ? "Never tell this reader to switch to or open another book. Keep them on THIS exact book."
    : first.error;

  const second = await singleAttempt({
    title,
    stoppingSpot,
    timeToday: Number(timeToday),
    problem,
    readerHistory,
    isRetry: true,
    retryReason,
    model,
    apiKey,
  });
  return {
    ...second,
    retried: true,
    model,
    promptTokens: first.promptTokens + second.promptTokens,
    completionTokens: first.completionTokens + second.completionTokens,
    elapsedMs: first.elapsedMs + second.elapsedMs,
  };
}
