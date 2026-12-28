/**
 * Personalised Leisure Reading-Goal Engine (Phase J v3 — Sarvam 105B + Prism).
 *
 * - Built for leisure readers (fiction & non-fiction for pleasure, interest, growth).
 * - NOT an exam-prep or academic study tool.
 * - Independent reading-time calibration (never relies on Prism for page counts).
 * - Deterministic safety & consistency checks + Sarvam Prism evaluation gate.
 * - On Prism failure: retries generation once; falls back safely if it fails again.
 * - On Prism unavailability: keeps a deterministically valid goal with a safe optional tip.
 */
import { evaluateGoalWithPrism } from "./prism_evaluator.mjs";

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

export const SAFE_OPTIONAL_TIPS = {
  book_switching: "Staying with one book for even a few minutes keeps the story alive.",
  not_returning: "Even a short visit today helps you stay connected to your book.",
  losing_interest: "No need to rush. Give this session a calm try at your own pace.",
  hard_language: "Not sure about a word or line? Ask Saar whenever you like.",
  lack_of_time: "Even a few calm minutes with your book count today.",
  overwhelmed: "There's no rush to finish fast — just enjoy today's small session.",
  focus_distraction: "No pressure to read perfectly. Return gently whenever you drift.",
  other: "No need to rush. Enjoy the reading at your own pace.",
};

/**
 * Deterministic classifier for the reader's stated difficulty.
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

export function userWantsToReconsiderBook(problem = "") {
  const p = String(problem || "").toLowerCase();
  return /\b(drop it|quit this book|stop reading it forever|pick a different book|replace this book|reconsider|should i switch)\b/.test(p);
}

/**
 * Independent reading-time calibration (does NOT rely on Prism).
 * - Uses reader's measured `pagesPerMinute` if available.
 * - Otherwise uses a conservative adjustable rate based on difficulty & history.
 * - Keeps reading time separate from optional note-taking/reflection time.
 * - Returns `targetPages: null` when insufficient reliable info exists (e.g. no stopping spot/page info
 *   and very short session), avoiding arbitrary page targets.
 */
export function computeIndependentGoalTarget({
  timeToday = 5,
  category = "other",
  readerHistory = null,
  stoppingSpot = "",
} = {}) {
  const mins = Math.max(1, Number(timeToday) || 5);
  const measuredRate = Number(readerHistory?.pagesPerMinute);
  const hasMeasuredPace = Number.isFinite(measuredRate) && measuredRate > 0.05 && measuredRate <= 3;

  let rate;
  if (hasMeasuredPace) {
    rate = measuredRate;
  } else {
    // Conservative leisure-reading defaults (pages/min)
    rate = 0.45;
    if (category === "hard_language" || category === "overwhelmed") rate = 0.3;
    else if (category === "focus_distraction") rate = 0.35;
    else if (category === "lack_of_time") rate = 0.5;
  }

  // Frequent pauses/abandons -> slightly gentler repeatable pace
  if (readerHistory && typeof readerHistory === "object") {
    const pausedOrAbandoned =
      (Number(readerHistory.pausedBooks) || 0) + (Number(readerHistory.abandonedBooks) || 0);
    if (!hasMeasuredPace && (pausedOrAbandoned >= 2 || Number(readerHistory.daysReadThisWeek) === 0)) {
      rate = Math.min(rate, 0.35);
    }
  }

  // Determine if we have enough context for a page-based target vs a pure time-based goal
  const hasPageAnchor =
    Boolean(readerHistory?.currentPage > 0) ||
    Boolean(measuredRate > 0) ||
    /\b(page|p\.|ch|chapter|part|story|section)\b/i.test(String(stoppingSpot || ""));

  const readingMinutes = mins;
  if (!hasPageAnchor && !hasMeasuredPace) {
    return {
      readingMinutes,
      targetPages: null,
      maxPages: Math.max(1, Math.round(readingMinutes * rate)),
      paceSource: "time_only",
    };
  }

  const maxPages = Math.max(1, Math.round(readingMinutes * rate));
  return {
    readingMinutes,
    targetPages: maxPages,
    maxPages,
    paceSource: hasMeasuredPace ? "reader_history" : "conservative_estimate",
  };
}

export function computeMaxRealisticPages({ timeToday = 5, category = "other", readerHistory = null }) {
  return computeIndependentGoalTarget({ timeToday, category, readerHistory, stoppingSpot: "page 1" }).maxPages;
}

export function clampTargetPages(rawPages, timeToday, { category = "other", readerHistory = null } = {}) {
  const num = Number(rawPages);
  if (!Number.isFinite(num) || num <= 0) return null;
  const maxForSituation = computeMaxRealisticPages({ timeToday, category, readerHistory });
  return Math.max(1, Math.min(maxForSituation, Math.round(num)));
}

/**
 * Deterministic check for academic / interrupting instructions that break leisure reading flow.
 */
export function findAcademicOrInterruptingInstruction(data = null) {
  if (!data) return null;
  const combined = `${data.do_this || ""} ${data.if_stuck || ""} ${data.done_when || ""}`.toLowerCase();
  const patterns = [
    { re: /\b(skip\s+(?:unfamiliar|hard|tough|unknown|difficult)\s+words?|skip\s+paragraphs?|skip\s+ahead)\b/, code: "interrupts_flow:skip" },
    { re: /\b(look\s+up\s+(?:every|unknown|unfamiliar|hard)\s+words?|use\s+a\s+dictionary\s+before)\b/, code: "interrupts_flow:lookup" },
    { re: /\b(reread|re-read)\s+(?:the\s+)?(?:opening|last|previous|first)\s+paragraph/, code: "too_academic:reread" },
    { re: /\b(jump\s+to\s+(?:the\s+)?(?:chapter\s+)?summary|read\s+the\s+chapter\s+summary)\b/, code: "interrupts_flow:summary" },
    { re: /\b(read\s+only\s+the\s+first\s+sentence|first\s+sentence\s+of\s+each\s+paragraph|topic\s+sentences?)\b/, code: "too_academic:skim_formula" },
    { re: /\b(memori[sz]e|summari[sz]e|analy[sz]e\s+the\s+theme|take\s+notes\s+on\s+key|study\s+the\s+chapter|exam)\b/, code: "too_academic:study_task" },
    { re: /\b(stop\s+at\s+the\s+exact\s+(?:last\s+)?line)\b/, code: "interrupts_flow:exact_line" },
  ];
  for (const p of patterns) {
    if (p.re.test(combined)) return p.code;
  }
  return null;
}

/**
 * Contradiction guard: never advise a book-switcher to switch to or open another book.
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

export function alignDoThisPageCount(doThis = "", targetPages) {
  const text = String(doThis || "").trim();
  const n = Number(targetPages);
  if (!text || !Number.isFinite(n) || n < 1) return text;
  const word = n === 1 ? "page" : "pages";
  return text.replace(
    /\b(read|finish|try)\s+(?:just\s+|about\s+|only\s+|the\s+next\s+)?(\d+|one|two|three|four|five)\s+pages?\b/gi,
    (match, verb) => {
      const prefix = /the\s+next\s+/i.test(match)
        ? "the next "
        : /just\s+/i.test(match)
          ? "just "
          : /only\s+/i.test(match)
            ? "only "
            : "";
      return `${verb} ${prefix}${n} ${word}`;
    }
  );
}

/**
 * Warm, calm, natural fallback for leisure readers.
 */
export function makeWarmLeisureFallback({
  title = "",
  stoppingSpot = "",
  timeToday = 5,
  category = "other",
  targetPages = null,
}) {
  const bookName = title.trim() || "your book";
  const mins = Math.max(1, Number(timeToday) || 5);
  const place = stoppingSpot.trim();
  const doThis = place
    ? `Continue reading ${bookName} from ${place} for the next ${mins} minutes at your own pace.`
    : `Spend ${mins} minutes with ${bookName} today. Stop wherever feels natural.`;

  return {
    difficulty_category: category,
    problem_line: "Getting back into your book calmly.",
    do_this: doThis,
    if_stuck: SAFE_OPTIONAL_TIPS[category] || SAFE_OPTIONAL_TIPS.other,
    done_when: `Stop whenever ${mins} minutes feel right.`,
    target_pages: targetPages,
    hard_language: category === "hard_language",
    distress: false,
  };
}

const LEISURE_FOCUS_BY_CATEGORY = {
  book_switching:
    "The reader often switches between books. Gently encourage staying with THIS book today and enjoying a calm session right where they left off. NEVER suggest opening or switching to another book.",
  not_returning:
    "The reader reads once but struggles to return the next day. Make today's goal light and inviting so returning tomorrow feels easy and natural.",
  losing_interest:
    "The reader is losing interest or finding this stretch slow. Encourage a gentle, low-pressure session with THIS book at a comfortable pace — never tell them to skim formulas or jump to summaries.",
  hard_language:
    "The reader finds the language or concepts challenging. Keep the pace comfortable and reassure them they can voluntarily tap Ask Saar anytime a word or line feels unclear. NEVER tell them to skip words, reread paragraphs, or stop to check a dictionary.",
  lack_of_time:
    "The reader is short on time. Shape a calm, realistic session that fits comfortably inside their exact minutesToday.",
  overwhelmed:
    "The reader feels overwhelmed by the book's length. Focus only on enjoying today's short session so the rest of the book doesn't feel heavy.",
  focus_distraction:
    "The reader struggles with distractions. Offer a warm, simple invitation to settle in for today's short reading session without rigid rules.",
  other:
    "Encourage a calm, natural, enjoyable session with their book tailored to what they shared.",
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
  const calibrated = computeIndependentGoalTarget({ timeToday, category, readerHistory, stoppingSpot });
  const focusNote = LEISURE_FOCUS_BY_CATEGORY[category] || LEISURE_FOCUS_BY_CATEGORY.other;
  const pageInstruction = calibrated.targetPages
    ? `Use target_pages=${calibrated.targetPages} (already calibrated independently for ${calibrated.readingMinutes} min and this reader's pace) OR keep the goal time-based.`
    : `Set target_pages to null and keep the goal cleanly time-based (${calibrated.readingMinutes} minutes).`;

  const system = [
    "You are Saar, a warm reading companion for adults in India reading fiction and non-fiction for pleasure, personal interest, and self-improvement.",
    "You are NOT an academic tutor or exam-prep coach.",
    `Reader difficulty category: "${category}". ${focusNote}`,
    pageInstruction,
    "Keep reading time focused on reading itself — optional notes or reflections happen separately afterwards.",
    "Write do_this as ONE simple, natural, warm invitation (MAX 20 words). Good examples: 'Continue reading Chapter 2 for the next 15 minutes at your own pace.' / 'Spend 15 minutes with your book today. Stop wherever feels natural.'",
    "Write if_stuck as ONE optional, supportive tip (MAX 16 words). Good examples: 'No need to rush. Enjoy the reading.' / 'Not sure about a word? Ask Saar whenever you like.' / 'Even a few pages today keep you connected to your book.'",
    "Write problem_line in MAX 12 warm words.",
    "Write done_when in MAX 10 words stating when to stop using their chosen time or which part of the book.",
    'Avoid filler/vague words: "continue", "keep reading", "comfort", "window", "ease back in".',
    "STRICTLY FORBIDDEN: Never suggest skipping words/paragraphs, jumping to summaries, reading only first sentences, rereading opening paragraphs, stopping at an exact line, memorising, analysing, summarising, studying, or looking up words in a dictionary.",
    "NEVER advise switching to or opening another book unless the reader explicitly asked to reconsider their current book.",
    "NEVER invent specific page numbers, chapter endings, line numbers, plot details, characters, or book content.",
    "NEVER cite studies, authors, psychologists, or web sources.",
    "If eye strain/headaches/health are mentioned, gently suggest seeing a doctor.",
    "ONLY set distress=true for explicit self-harm, suicidal thoughts, or severe personal crisis.",
    `Respond with ONLY valid JSON: {"difficulty_category":"${category}","problem_line":"...","do_this":"...","if_stuck":"...","done_when":"...","target_pages":${calibrated.targetPages ?? "null"},"hard_language":${category === "hard_language"},"distress":false}`,
    isRetry ? `IMPORTANT RETRY (${retryReason || "fix required"}): Fix the flagged issue and follow every rule above strictly.` : "",
  ].filter(Boolean).join(" ");

  const user = JSON.stringify({
    book: title || "your book",
    where: stoppingSpot || "where you left off",
    minutesToday: calibrated.readingMinutes,
    problem: problem || "getting back into my book",
    ...(readerHistory && typeof readerHistory === "object" ? { readerHistory } : {}),
  });

  return { system, user, category, calibrated };
}

export function parseCoachJson(rawText, { timeToday = 5, category = "other", readerHistory = null, stoppingSpot = "" } = {}) {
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
  const calibrated = computeIndependentGoalTarget({
    timeToday,
    category: resolvedCategory,
    readerHistory,
    stoppingSpot,
  });

  const targetPages =
    calibrated.targetPages === null
      ? null
      : clampTargetPages(parsed?.target_pages, timeToday, { category: resolvedCategory, readerHistory }) ??
        calibrated.targetPages;

  return {
    valid: true,
    missing: [],
    error: null,
    data: {
      difficulty_category: resolvedCategory,
      problem_line: parsed.problem_line.trim(),
      do_this: targetPages ? alignDoThisPageCount(parsed.do_this.trim(), targetPages) : parsed.do_this.trim(),
      if_stuck: parsed.if_stuck.trim(),
      done_when: parsed.done_when.trim(),
      target_pages: targetPages,
      hard_language: Boolean(parsed?.hard_language) || resolvedCategory === "hard_language",
      distress: false,
    },
  };
}

function runDeterministicChecks({ category, problem, data }) {
  const contradiction = findContradiction({ category, problem, data });
  if (contradiction) return contradiction;
  const academic = findAcademicOrInterruptingInstruction(data);
  if (academic) return academic;
  return null;
}

async function singleAttempt({
  title,
  stoppingSpot,
  timeToday,
  problem,
  readerHistory,
  isRetry,
  retryReason,
  model,
  apiKey,
  fetchImpl,
}) {
  const { system, user, category, calibrated } = buildRestartCoachPrompt({
    title,
    stoppingSpot,
    timeToday,
    problem,
    readerHistory,
    isRetry,
    retryReason,
  });
  const startMs = Date.now();
  const res = await fetchImpl(SARVAM_ENDPOINT, {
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
  const parsed = parseCoachJson(rawContent, { timeToday, category, readerHistory, stoppingSpot });
  const ruleFailure = parsed.valid
    ? runDeterministicChecks({ category: parsed.data.difficulty_category, problem, data: parsed.data })
    : null;

  return {
    ...parsed,
    deterministicValid: parsed.valid && !ruleFailure,
    ruleFailure,
    category,
    calibrated,
    elapsedMs,
    promptTokens: usage.prompt_tokens ?? 0,
    completionTokens: usage.completion_tokens ?? 0,
    rawContent,
  };
}

/**
 * Generates and evaluates a leisure-reading daily goal:
 * 1. Independent reading-time calibration (never relies on Prism for page math).
 * 2. Generate via Sarvam 105B conversations + deterministic validation.
 * 3. Evaluate via Sarvam Prism (`/v2/systemone`).
 * 4. If Prism fails OR deterministic check fails -> retry generator ONCE with failed criteria.
 * 5. If Prism is unavailable/times out:
 *    - If draft passed deterministic checks -> return it with safe warm optional tip!
 *    - If draft failed deterministic checks -> return safe warm leisure fallback!
 * 6. If both attempts fail Prism -> return safe warm leisure fallback!
 */
export async function callRestartCoach({
  title = "",
  stoppingSpot = "",
  timeToday,
  problem = "",
  readerHistory = null,
  model = DEFAULT_RESTART_MODEL,
  apiKey = process.env.SARVAM_API_KEY,
  fetchImpl = fetch,
  prismEvaluator = evaluateGoalWithPrism,
}) {
  if (!apiKey) throw new Error("Missing SARVAM_API_KEY.");
  const mins = Number(timeToday);
  if (!mins || !Number.isFinite(mins)) {
    throw new Error("timeToday is required before calling the restart coach.");
  }

  let totalPrompt = 0;
  let totalCompletion = 0;
  let totalPrismInput = 0;
  let totalElapsed = 0;

  const evalWithPrism = async (candidate) => {
    const state = {
      bookTitle: title || "your book",
      stoppingSpot: stoppingSpot || "where you left off",
      minutesToday: mins,
      readerProblem: problem || "getting back into my book",
      ...(readerHistory && typeof readerHistory === "object" ? { readerHistory } : {}),
      generatedGoal: {
        problem_line: candidate.data.problem_line,
        do_this: candidate.data.do_this,
        if_stuck: candidate.data.if_stuck,
        done_when: candidate.data.done_when,
        target_pages: candidate.data.target_pages,
      },
    };
    const ev = await prismEvaluator({ state, apiKey, fetchImpl });
    totalPrismInput += ev.inputTokens || 0;
    return ev;
  };

  // Attempt 1
  const first = await singleAttempt({
    title,
    stoppingSpot,
    timeToday: mins,
    problem,
    readerHistory,
    isRetry: false,
    retryReason: "",
    model,
    apiKey,
    fetchImpl,
  });
  totalPrompt += first.promptTokens;
  totalCompletion += first.completionTokens;
  totalElapsed += first.elapsedMs;

  if (first.valid && first.data.distress) {
    return {
      ...first,
      retried: false,
      model,
      prism: { available: false, skipped: true, pass: true, failedCriteria: [], scores: {} },
      prismInputTokens: 0,
    };
  }

  let retryReason = first.ruleFailure || first.error || "";
  if (first.deterministicValid) {
    const ev1 = await evalWithPrism(first);
    if (!ev1.available) {
      // Modification 1: Prism unavailable -> keep deterministically valid goal with safe optional tip!
      return {
        valid: true,
        data: {
          ...first.data,
          if_stuck: SAFE_OPTIONAL_TIPS[first.data.difficulty_category] || SAFE_OPTIONAL_TIPS.other,
        },
        retried: false,
        model,
        fallback: false,
        prism: ev1,
        promptTokens: totalPrompt,
        completionTokens: totalCompletion,
        prismInputTokens: totalPrismInput,
        elapsedMs: totalElapsed + (ev1.elapsedMs || 0),
      };
    }
    if (ev1.pass) {
      return {
        valid: true,
        data: first.data,
        retried: false,
        model,
        fallback: false,
        prism: ev1,
        promptTokens: totalPrompt,
        completionTokens: totalCompletion,
        prismInputTokens: totalPrismInput,
        elapsedMs: totalElapsed + (ev1.elapsedMs || 0),
      };
    }
    retryReason = `prism_failed:${ev1.failedCriteria.join(",")}`;
  }

  // Attempt 2 (retry once with exact failed criteria)
  const second = await singleAttempt({
    title,
    stoppingSpot,
    timeToday: mins,
    problem,
    readerHistory,
    isRetry: true,
    retryReason,
    model,
    apiKey,
    fetchImpl,
  });
  totalPrompt += second.promptTokens;
  totalCompletion += second.completionTokens;
  totalElapsed += second.elapsedMs;

  if (second.valid && second.data.distress) {
    return {
      ...second,
      retried: true,
      model,
      prism: { available: false, skipped: true, pass: true, failedCriteria: [], scores: {} },
      prismInputTokens: totalPrismInput,
    };
  }

  if (second.deterministicValid) {
    const ev2 = await evalWithPrism(second);
    if (!ev2.available) {
      return {
        valid: true,
        data: {
          ...second.data,
          if_stuck: SAFE_OPTIONAL_TIPS[second.data.difficulty_category] || SAFE_OPTIONAL_TIPS.other,
        },
        retried: true,
        model,
        fallback: false,
        prism: ev2,
        promptTokens: totalPrompt,
        completionTokens: totalCompletion,
        prismInputTokens: totalPrismInput,
        elapsedMs: totalElapsed + (ev2.elapsedMs || 0),
      };
    }
    if (ev2.pass) {
      return {
        valid: true,
        data: second.data,
        retried: true,
        model,
        fallback: false,
        prism: ev2,
        promptTokens: totalPrompt,
        completionTokens: totalCompletion,
        prismInputTokens: totalPrismInput,
        elapsedMs: totalElapsed + (ev2.elapsedMs || 0),
      };
    }
    // Failed Prism twice -> safe warm leisure fallback
    return {
      valid: true,
      data: makeWarmLeisureFallback({
        title,
        stoppingSpot,
        timeToday: mins,
        category: second.category,
        targetPages: second.calibrated.targetPages,
      }),
      retried: true,
      model,
      fallback: true,
      fallbackReason: `prism_failed_twice:${ev2.failedCriteria.join(",")}`,
      prism: ev2,
      promptTokens: totalPrompt,
      completionTokens: totalCompletion,
      prismInputTokens: totalPrismInput,
      elapsedMs: totalElapsed + (ev2.elapsedMs || 0),
    };
  }

  // Deterministic checks failed twice -> safe warm leisure fallback
  return {
    valid: true,
    data: makeWarmLeisureFallback({
      title,
      stoppingSpot,
      timeToday: mins,
      category: second.category,
      targetPages: second.calibrated.targetPages,
    }),
    retried: true,
    model,
    fallback: true,
    fallbackReason: second.ruleFailure || second.error || "invalid_twice",
    prism: { available: false, pass: false, failedCriteria: [], scores: {} },
    promptTokens: totalPrompt,
    completionTokens: totalCompletion,
    prismInputTokens: totalPrismInput,
    elapsedMs: totalElapsed,
  };
}
