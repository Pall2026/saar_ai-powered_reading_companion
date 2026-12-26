/**
 * Pure rule-based daily goal engine (IST / Asia/Kolkata).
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
      suggestionText: "1 chapter today — change it anytime if you prefer pages or minutes.",
    };
  }

  const floor = unit === "minutes" ? 5 : 2;
  const ceiling = unit === "minutes" ? 30 : 20;
  const stepUp = unit === "minutes" ? 5 : 2;
  const stepDown = unit === "minutes" ? 5 : 1;
  const target = Math.max(floor, Number(currentTarget) || floor);

  // Missed 2+ days -> gently offer a smaller goal (no guilt text)
  if (Number(daysSinceLastCompletion) >= 2 && target > floor) {
    const smaller = Math.max(floor, target - stepDown);
    return {
      unit,
      target: smaller,
      suggestionType: "smaller",
      suggestionText: `Want to try a lighter ${smaller} ${unit} today?`,
    };
  }

  // Done 3+ times -> offer a slightly bigger goal
  if (Number(recentCompletedCount) >= 3 && target < ceiling) {
    const bigger = Math.min(ceiling, target + stepUp);
    return {
      unit,
      target: bigger,
      suggestionType: "bigger",
      suggestionText: `You've finished ${recentCompletedCount} small reads — want to try ${bigger} ${unit}?`,
    };
  }

  return {
    unit,
    target,
    suggestionType: "keep",
    suggestionText: `${target} ${unit} today.`,
  };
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
