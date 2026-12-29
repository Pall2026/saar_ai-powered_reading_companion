/**
 * Pure rule-based daily goal & cookie jar engine (IST / Asia/Kolkata).
 * No AI calls, no streaks, no guilt copy.
 */

export const REFLECTION_QUESTIONS = [
  "What stayed with you?",
  "How did that feel?",
  "Did one line or moment stand out?",
  "Anything you're curious about next?",
];

export const FINISH_FEELINGS = [
  { id: "loved_it", label: "Loved it" },
  { id: "glad_finished", label: "Glad I finished" },
  { id: "okay", label: "It was okay" },
  { id: "not_for_me", label: "Not for me" },
];

export const DROP_REASONS = [
  { id: "too_slow", label: "Too slow" },
  { id: "lost_interest", label: "Lost interest" },
  { id: "wrong_time", label: "Not the right time" },
  { id: "too_heavy", label: "Too heavy right now" },
];

export const COOKIE_TOTAL_PIECES = 8;
export const MAX_VISIBLE_CHIPS = 30;
export const TIME_PRESETS = [5, 15, 30];
export const PAGES_PER_MINUTE = 0.7;

export const CHALLENGE_TROUBLE_REASONS = [
  { id: "too_busy", label: "Too busy today" },
  { id: "tired", label: "Felt tired or sleepy" },
  { id: "distracted", label: "Lost focus / distracted" },
  { id: "slow_hard", label: "Book felt slow or hard" },
];

/**
 * Automatic page range starting from page 1 (or currentPage + 1).
 * Reader never has to type "Which page are you on?".
 */
export function computeChallengeRange(currentPage, targetPages, totalPages = 0) {
  const safeTarget = Math.max(1, Math.round(Number(targetPages) || 2));
  const safeTotal = Math.max(0, Math.round(Number(totalPages) || 0));
  const startPage = Math.max(1, Math.round(Number(currentPage) || 0) + 1);
  if (safeTotal > 0 && startPage > safeTotal) {
    return { startPage: safeTotal, endPage: safeTotal, count: 0, isLastChunk: true };
  }
  const rawEnd = startPage + safeTarget - 1;
  const endPage = safeTotal > 0 ? Math.min(safeTotal, rawEnd) : rawEnd;
  return {
    startPage,
    endPage,
    count: Math.max(1, endPage - startPage + 1),
    isLastChunk: safeTotal > 0 && endPage >= safeTotal,
  };
}

/**
 * Gently redesign the next challenge when the reader says "Couldn't finish today".
 */
export function adjustPlanForTrouble(reasonId, currentTarget = 3) {
  const safeTarget = Math.max(2, Math.round(Number(currentTarget) || 3));
  if (reasonId === "too_busy") {
    return {
      nextTarget: safeTarget,
      message: "No worries — we'll keep the same small goal ready for tomorrow.",
    };
  }
  if (reasonId === "tired") {
    const next = Math.max(2, safeTarget - 1);
    return {
      nextTarget: next,
      message: `Rest up. Tomorrow's plan is lighter: ${next} pages.`,
    };
  }
  if (reasonId === "distracted") {
    return {
      nextTarget: 2,
      message: "Let's make it easy to start — tomorrow's plan is just 2 pages.",
    };
  }
  if (reasonId === "slow_hard") {
    return {
      nextTarget: 2,
      message: "Slow parts happen. Tomorrow's plan is just 2 pages, no pressure.",
    };
  }
  const next = Math.max(2, safeTarget - 1);
  return {
    nextTarget: next,
    message: `Got it — tomorrow's plan is now ${next} pages.`,
  };
}

/**
 * Estimate pages from minutes using 0.7 page/min, rounded (minimum 1).
 * Shared by the "today's time" screen and Home target so they never disagree.
 */
export function estimatePagesFromMinutes(minutes) {
  const mins = Number(minutes);
  if (!Number.isFinite(mins) || mins <= 0) return Math.round(5 * PAGES_PER_MINUTE);
  return Math.max(1, Math.round(mins * PAGES_PER_MINUTE));
}

/**
 * After 3 successful days, suggest the next time preset up (never automatically).
 */
export function suggestNextTimePreset(currentMinutes, successfulDays = 0) {
  if ((Number(successfulDays) || 0) < 3) return null;
  const mins = Number(currentMinutes) || 5;
  for (const preset of TIME_PRESETS) {
    if (preset > mins) return preset;
  }
  return null;
}

/**
 * Continuous cookie dough progress from currentPage / totalPages.
 * Returns a float in [0, 1]. Page 2 of 336 => ~0.00595 (NOT a full eighth).
 */
export function computeCookieProgress(currentPage, totalPages) {
  const page = Number(currentPage) || 0;
  const total = Number(totalPages) || 0;
  if (page <= 0 || total <= 0) return 0;
  return Math.max(0, Math.min(1, page / total));
}

/**
 * After 30 chips, show the numeric count instead of adding more chip dots.
 */
export function getChipDisplay(chipCount) {
  const count = Math.max(0, Math.round(Number(chipCount) || 0));
  return {
    count,
    showNumber: count > MAX_VISIBLE_CHIPS,
    visibleDots: Math.min(count, MAX_VISIBLE_CHIPS),
  };
}

/**
 * Deterministic organic chip coordinates inside a circle of radius `maxR` centered at (cx, cy).
 * First chip sits softly upper-left, matching the Saar cookie layout.
 */
export function getChipPositions(count, cx = 100, cy = 100, maxR = 62) {
  const n = Math.min(Math.max(0, Math.round(Number(count) || 0)), MAX_VISIBLE_CHIPS);
  const positions = [];
  if (n === 0) return positions;
  // Seeded first two positions match the reference illustration nicely
  const seeded = [
    { x: cx - 22, y: cy - 16, rx: 12, ry: 9.5, rot: -8 },
    { x: cx + 22, y: cy + 18, rx: 11.5, ry: 9, rot: 10 },
  ];
  for (let i = 0; i < n; i++) {
    if (i < seeded.length) {
      positions.push(seeded[i]);
      continue;
    }
    const idx = i - seeded.length + 3;
    const angle = idx * 2.399963229728653; // golden angle in radians
    const dist = Math.min(maxR, 18 + Math.sqrt(idx) * 10.5);
    positions.push({
      x: Number((cx + Math.cos(angle) * dist).toFixed(1)),
      y: Number((cy + Math.sin(angle) * dist).toFixed(1)),
      rx: i % 3 === 0 ? 8.5 : 7.5,
      ry: i % 3 === 0 ? 7 : 6.2,
      rot: (i * 37) % 360,
    });
  }
  return positions;
}

export function getIstDateString(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/**
 * Per-book, per-IST-day completion key (`bookId::YYYY-MM-DD`).
 */
export function getBookCompletionKey(bookId, dayIst = getIstDateString()) {
  if (!bookId) return null;
  return `${bookId}::${dayIst}`;
}

/**
 * Determines whether the selected book's OWN daily goal is complete for `todayIst`.
 * - For authenticated users, checks that book's `todayGoal.completed` matching `todayIst`.
 * - For logged-out users, checks `localDoneMap[bookId::todayIst]`.
 * - Never leaks completion from another book or from a previous day.
 */
export function isBookDoneToday({
  bookId,
  todayIst = getIstDateString(),
  shelf = [],
  localDoneMap = {},
} = {}) {
  if (!bookId) return false;
  const shelfBook = Array.isArray(shelf)
    ? shelf.find((b) => b && b.book_id === bookId)
    : null;
  if (shelfBook?.todayGoal) {
    const goalDay = shelfBook.todayGoal.goal_day_ist || todayIst;
    if (goalDay === todayIst && Boolean(shelfBook.todayGoal.completed)) {
      return true;
    }
    // Authoritative server row exists for today and is NOT complete
    if (goalDay === todayIst) return false;
  }
  const key = getBookCompletionKey(bookId, todayIst);
  return Boolean(key && localDoneMap?.[key]);
}

export function getReflectionQuestion(index = 0) {
  const safe = Math.abs(Number(index) || 0) % REFLECTION_QUESTIONS.length;
  return REFLECTION_QUESTIONS[safe];
}

/**
 * Plain-code daily target rule (no AI):
 * - Starts at 2
 * - Offers +1 after 3 successful days
 * - Lowers by 1 after 2 missed days
 * - Minimum is 1
 */
export const SESSION_FEEDBACK_VALUES = [
  "comfortable",
  "little_difficult",
  "overwhelming",
  "concept_difficulty",
  "skipped",
];

export const SESSION_FEEDBACK_OPTIONS = [
  { id: "comfortable", label: "Comfortable" },
  { id: "little_difficult", label: "A little difficult" },
  { id: "overwhelming", label: "Overwhelming" },
  { id: "concept_difficulty", label: "I struggled to understand some concepts" },
];

export function isValidSessionFeedback(value) {
  return typeof value === "string" && SESSION_FEEDBACK_VALUES.includes(value);
}

/**
 * Adjusts a time-based page estimate using the reader's previous session feeling.
 * Used when recalculating today's goal from "Change today's time".
 */
export function adjustPagesForPreviousFeeling(basePages, previousFeedback = null) {
  const safe = Math.max(1, Math.round(Number(basePages) || 1));
  if (previousFeedback === "overwhelming" && safe > 1) {
    return {
      targetPages: Math.max(1, Math.min(safe - 1, Math.ceil(safe / 2))),
      adjusted: true,
      reason: "kept extra light after yesterday",
    };
  }
  if (previousFeedback === "little_difficult" && safe > 1) {
    return {
      targetPages: Math.max(1, safe - 1),
      adjusted: true,
      reason: "trimmed slightly since yesterday felt tough",
    };
  }
  if (previousFeedback === "concept_difficulty" && safe > 1) {
    return {
      targetPages: Math.max(1, safe - 1),
      adjusted: true,
      reason: "kept lighter — ask Saar anytime",
    };
  }
  return {
    targetPages: safe,
    adjusted: false,
    reason: null,
  };
}

/**
 * Returns the previous completed session's feedback state for a single book.
 * - Never treats 'skipped' or null as 'comfortable'.
 * - `shouldPromptFollowUp` is true ONLY when the most recent prior completed
 *   session has pending (null) or skipped feedback.
 */
export function getPreviousSessionFeedback(bookGoalHistory = [], todayIst = getIstDateString()) {
  const priorCompleted = (Array.isArray(bookGoalHistory) ? bookGoalHistory : [])
    .filter((g) => g && g.goal_day_ist && g.goal_day_ist < todayIst && g.completed)
    .sort((a, b) => String(b.goal_day_ist).localeCompare(String(a.goal_day_ist)));
  const last = priorCompleted[0] ?? null;
  if (!last) {
    return {
      sessionDayIst: null,
      feedback: null,
      status: "none",
      shouldPromptFollowUp: false,
    };
  }
  const raw = last.session_feedback ?? null;
  if (raw === "skipped") {
    return {
      sessionDayIst: last.goal_day_ist,
      feedback: null,
      status: "skipped",
      shouldPromptFollowUp: true,
    };
  }
  if (!raw || !SESSION_FEEDBACK_VALUES.includes(raw)) {
    return {
      sessionDayIst: last.goal_day_ist,
      feedback: null,
      status: "pending",
      shouldPromptFollowUp: true,
    };
  }
  return {
    sessionDayIst: last.goal_day_ist,
    feedback: raw,
    status: "answered",
    shouldPromptFollowUp: false,
  };
}

export function suggestDailyGoal({
  currentUnit = "pages",
  currentTarget = 2,
  recentCompletedCount = 0,
  daysSinceLastCompletion = 0,
  previousFeedback = null,
} = {}) {
  const unit = ["pages", "minutes", "chapter"].includes(currentUnit) ? currentUnit : "pages";

  if (unit === "chapter") {
    return {
      unit: "chapter",
      target: 1,
      suggestionType: "keep",
      suggestionText: "1 chapter today.",
    };
  }

  const floor = 1;
  const ceiling = unit === "minutes" ? 30 : 20;
  const rawTarget = Number(currentTarget);
  const target = Number.isFinite(rawTarget) && rawTarget >= floor ? Math.round(rawTarget) : 2;

  // Previous session felt overwhelming -> gently lower by 1 (minimum 1)
  if (previousFeedback === "overwhelming" && target > floor) {
    const smaller = Math.max(floor, target - 1);
    return {
      unit,
      target: smaller,
      suggestionType: "smaller",
      suggestionText: `Lighter after yesterday — try ${smaller} ${unit} today.`,
    };
  }

  // Previous session felt a little difficult -> gently lower by 1 (minimum 1)
  if (previousFeedback === "little_difficult" && target > floor) {
    const smaller = Math.max(floor, target - 1);
    return {
      unit,
      target: smaller,
      suggestionType: "smaller",
      suggestionText: `Lighter since yesterday felt tough — ${smaller} ${unit} today.`,
    };
  }

  // Previous session had concept struggles -> hold steady, never auto-increase
  if (previousFeedback === "concept_difficulty") {
    return {
      unit,
      target,
      suggestionType: "keep",
      suggestionText: `${target} ${unit} today — ask Saar anytime a concept feels tricky.`,
    };
  }

  // Missed 2+ days -> lower by 1 (minimum 1)
  if (Number(daysSinceLastCompletion) >= 2 && target > floor) {
    const smaller = Math.max(floor, target - 1);
    return {
      unit,
      target: smaller,
      suggestionType: "smaller",
      suggestionText: `Try ${smaller} ${unit} today?`,
    };
  }

  // Only offer +1 when explicitly comfortable after 3+ successful days (never auto-inflate on skipped/null)
  if (previousFeedback === "comfortable" && Number(recentCompletedCount) >= 3 && target < ceiling) {
    const bigger = Math.min(ceiling, target + 1);
    return {
      unit,
      target: bigger,
      suggestionType: "bigger",
      suggestionText: `Ready for ${bigger} ${unit} today?`,
    };
  }

  return {
    unit,
    target,
    suggestionType: "keep",
    suggestionText: `${target} ${unit} today.`,
  };
}

/**
 * Fill an 8-piece cookie from currentPage / totalPages.
 * Returns integer 0..8.
 */
export function computeCookiePieces(currentPage, totalPages) {
  const page = Number(currentPage) || 0;
  const total = Number(totalPages) || 0;
  if (page <= 0 || total <= 0) return 0;
  if (page >= total) return COOKIE_TOTAL_PIECES;
  return Math.max(1, Math.min(COOKIE_TOTAL_PIECES, Math.round((page / total) * COOKIE_TOTAL_PIECES)));
}

/**
 * A finished book adds one cookie to the jar.
 */
export function countCookiesInJar(books = []) {
  if (!Array.isArray(books)) return 0;
  return books.filter((b) => b?.status === "completed").length;
}

/**
 * Show the challenge card once a day when not yet accepted/completed or skipped.
 */
export function shouldShowDailyChallenge(todayGoal) {
  if (!todayGoal) return true;
  return !todayGoal.completed && !todayGoal.skipped;
}

export function upsertGoalMap(goals, nextGoal) {
  const key = `${nextGoal.user_id}::${nextGoal.book_id}::${nextGoal.goal_day_ist}`;
  const copy = new Map(goals);
  copy.set(key, nextGoal);
  return copy;
}

export function isBookVisibleToUser(book, userId) {
  if (!book) return false;
  return book.owner_id === null || book.owner_id === userId;
}

export function daysBetween(startIso, endIso = new Date().toISOString()) {
  if (!startIso) return 1;
  const ms = new Date(endIso).getTime() - new Date(startIso).getTime();
  return Math.max(1, Math.ceil(ms / (1000 * 60 * 60 * 24)));
}
