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

export function getIstDateString(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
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
export function suggestDailyGoal({
  currentUnit = "pages",
  currentTarget = 2,
  recentCompletedCount = 0,
  daysSinceLastCompletion = 0,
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

  // 3+ successful days -> offer +1
  if (Number(recentCompletedCount) >= 3 && target < ceiling) {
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
