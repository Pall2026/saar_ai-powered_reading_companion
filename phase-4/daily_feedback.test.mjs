import test from "node:test";
import assert from "node:assert/strict";
import {
  adjustPagesForPreviousFeeling,
  getIstDateString,
  getPreviousSessionFeedback,
  isValidSessionFeedback,
  suggestDailyGoal,
} from "../phase-2/lib/goals.mjs";
import {
  buildRestartCoachPrompt,
  computeIndependentGoalTarget,
} from "../phase-3/restart_coach.mjs";

/**
 * Isolated in-memory mirror of daily_goals (UNIQUE user_id, book_id, goal_day_ist)
 * and user_books + activity_events with a controllable clock.
 */
function createSessionStore(initialIso = "2026-12-29T06:00:00Z") {
  let clock = new Date(initialIso);
  const dailyGoals = new Map(); // key: `${userId}::${bookId}::${dayIst}`
  const userBooks = new Map(); // key: `${userId}::${bookId}`
  const activityEvents = [];

  const todayIst = () => getIstDateString(clock);
  const advanceDays = (days) => {
    clock = new Date(clock.getTime() + days * 24 * 60 * 60 * 1000);
    return todayIst();
  };

  const upsertOrCompleteGoal = ({ userId, bookId, action = "upsert", goalUnit = "pages", goalTarget = 5, currentPage = null }) => {
    const day = todayIst();
    const key = `${userId}::${bookId}::${day}`;
    const existing = dailyGoals.get(key);
    const completed = action === "complete" ? true : Boolean(existing?.completed);
    const skipped = action === "skip" ? true : false;
    const newlyCompleted = action === "complete" && !existing?.completed;

    const row = {
      id: existing?.id || `goal_${dailyGoals.size + 1}`,
      user_id: userId,
      book_id: bookId,
      goal_day_ist: day,
      goal_unit: goalUnit,
      goal_target: goalTarget,
      completed,
      skipped,
      session_feedback: existing?.session_feedback ?? null,
      feedback_recorded_at: existing?.feedback_recorded_at ?? null,
    };
    dailyGoals.set(key, row);

    if (newlyCompleted) {
      activityEvents.push({ user_id: userId, event_type: "read_log", event_day_ist: day });
    }
    if (action === "complete" && Number.isInteger(currentPage) && currentPage >= 0) {
      const ubKey = `${userId}::${bookId}`;
      const ub = userBooks.get(ubKey) || { user_id: userId, book_id: bookId, status: "reading", current_page: 0 };
      userBooks.set(ubKey, { ...ub, current_page: currentPage });
    }
    return row;
  };

  const recordFeedback = ({ userId, bookId, goalDayIst = todayIst(), sessionFeedback }) => {
    assert.ok(isValidSessionFeedback(sessionFeedback), `Invalid feedback: ${sessionFeedback}`);
    const key = `${userId}::${bookId}::${goalDayIst}`;
    const existing = dailyGoals.get(key);
    assert.ok(existing, `Missing session for ${key}`);
    const updated = {
      ...existing,
      session_feedback: sessionFeedback,
      feedback_recorded_at: clock.toISOString(),
    };
    dailyGoals.set(key, updated);
    return updated;
  };

  const getBookState = (userId, bookId) => {
    const day = todayIst();
    const history = [...dailyGoals.values()]
      .filter((g) => g.user_id === userId && g.book_id === bookId)
      .sort((a, b) => b.goal_day_ist.localeCompare(a.goal_day_ist));
    const todayGoal = history.find((g) => g.goal_day_ist === day) ?? null;
    const previousFeedback = getPreviousSessionFeedback(history, day);
    const ub = userBooks.get(`${userId}::${bookId}`) ?? { status: "reading", current_page: 0 };
    return { day, todayGoal, previousFeedback, bookStatus: ub.status, currentPage: ub.current_page, history };
  };

  const setBookStatus = (userId, bookId, status) => {
    const ubKey = `${userId}::${bookId}`;
    const ub = userBooks.get(ubKey) || { user_id: userId, book_id: bookId, status: "reading", current_page: 0 };
    userBooks.set(ubKey, { ...ub, status });
  };

  return {
    todayIst,
    advanceDays,
    upsertOrCompleteGoal,
    recordFeedback,
    getBookState,
    setBookStatus,
    counts: () => ({ goals: dailyGoals.size, readLogs: activityEvents.length }),
  };
}

test("3-day simulation: answered feedback persists, guides next day, never re-asks, and prevents duplicates", () => {
  const store = createSessionStore("2026-12-29T06:00:00Z"); // 2026-12-29 IST
  const userId = "user-1";
  const leanId = "book-lean-startup";

  // Day 1: Complete goal and answer 'concept_difficulty'
  const day1 = store.todayIst();
  store.upsertOrCompleteGoal({ userId, bookId: leanId, action: "complete", goalTarget: 6, currentPage: 20 });
  // Repeated completion / refresh on Day 1 must NOT create duplicate session or duplicate read_log
  store.upsertOrCompleteGoal({ userId, bookId: leanId, action: "complete", goalTarget: 6, currentPage: 20 });
  assert.deepEqual(store.counts(), { goals: 1, readLogs: 1 });
  assert.equal(store.getBookState(userId, leanId).bookStatus, "reading", "Completing daily goal must not complete book");

  store.recordFeedback({ userId, bookId: leanId, goalDayIst: day1, sessionFeedback: "concept_difficulty" });
  assert.equal(store.getBookState(userId, leanId).todayGoal.session_feedback, "concept_difficulty");

  // Day 2: Returning retrieves Day 1 feedback and does NOT re-ask it
  const day2 = store.advanceDays(1);
  assert.notEqual(day2, day1);
  const d2State = store.getBookState(userId, leanId);
  assert.equal(d2State.previousFeedback.status, "answered");
  assert.equal(d2State.previousFeedback.feedback, "concept_difficulty");
  assert.equal(d2State.previousFeedback.shouldPromptFollowUp, false);
  assert.equal(d2State.currentPage, 20);

  // Next-day suggestion holds steady (does NOT auto-increase)
  const d2Suggestion = suggestDailyGoal({
    currentUnit: "pages",
    currentTarget: 6,
    recentCompletedCount: 3,
    daysSinceLastCompletion: 0,
    previousFeedback: d2State.previousFeedback.feedback,
  });
  assert.equal(d2Suggestion.target, 6);
  assert.equal(d2Suggestion.suggestionType, "keep");

  // Prompt uses Day 1 feedback alongside business-concept problem with ZERO historical-context leak
  const d2Prompt = buildRestartCoachPrompt({
    title: "The Lean Startup",
    stoppingSpot: "page 20",
    timeToday: 20,
    problem: "Business concepts feel complex without an MBA background.",
    previousFeedback: d2State.previousFeedback.feedback,
  });
  assert.ok(d2Prompt.system.includes("PREVIOUS SESSION FEEDBACK"));
  assert.ok(d2Prompt.system.includes("struggled to understand some concepts"));
  assert.ok(d2Prompt.system.includes("NEVER mention historical references"));

  // Day 2 completed, user reports 'overwhelming'
  store.upsertOrCompleteGoal({ userId, bookId: leanId, action: "complete", goalTarget: 6, currentPage: 26 });
  store.recordFeedback({ userId, bookId: leanId, goalDayIst: day2, sessionFeedback: "overwhelming" });

  // Day 3: 'overwhelming' lowers suggested target AND softens calibrated pace
  store.advanceDays(1);
  const d3State = store.getBookState(userId, leanId);
  assert.equal(d3State.previousFeedback.feedback, "overwhelming");
  assert.equal(d3State.previousFeedback.shouldPromptFollowUp, false);

  const d3Suggestion = suggestDailyGoal({
    currentUnit: "pages",
    currentTarget: 6,
    recentCompletedCount: 3,
    daysSinceLastCompletion: 0,
    previousFeedback: d3State.previousFeedback.feedback,
  });
  assert.equal(d3Suggestion.target, 5);
  assert.equal(d3Suggestion.suggestionType, "smaller");

  // Changing available reading time (e.g. 10 min vs 25 min) recalibrates properly
  const shortCal = computeIndependentGoalTarget({
    timeToday: 10,
    stoppingSpot: "page 26",
    previousFeedback: "overwhelming",
  });
  const longCal = computeIndependentGoalTarget({
    timeToday: 25,
    stoppingSpot: "page 26",
    previousFeedback: "overwhelming",
  });
  assert.ok(shortCal.targetPages < longCal.targetPages);
  assert.ok(shortCal.rateUsed <= 0.3);

  // Feeling-aware "Change today's time" preview adjustment
  const adjOver = adjustPagesForPreviousFeeling(10, "overwhelming");
  assert.equal(adjOver.adjusted, true);
  assert.ok(adjOver.targetPages <= 5);
  assert.ok(adjOver.targetPages >= 1);

  const adjDiff = adjustPagesForPreviousFeeling(6, "little_difficult");
  assert.equal(adjDiff.adjusted, true);
  assert.equal(adjDiff.targetPages, 5);

  const adjConcept = adjustPagesForPreviousFeeling(6, "concept_difficulty");
  assert.equal(adjConcept.adjusted, true);
  assert.equal(adjConcept.targetPages, 5);

  const adjComf = adjustPagesForPreviousFeeling(6, "comfortable");
  assert.equal(adjComf.adjusted, false);
  assert.equal(adjComf.targetPages, 6);
});

test("Skipped feedback is never treated as comfortable, and books remain strictly isolated", () => {
  const store = createSessionStore("2026-12-29T06:00:00Z");
  const userId = "user-2";
  const leanId = "book-lean-startup";
  const epId = "book-english-patient";

  const day1 = store.todayIst();
  store.upsertOrCompleteGoal({ userId, bookId: leanId, action: "complete", goalTarget: 5, currentPage: 10 });
  store.recordFeedback({ userId, bookId: leanId, goalDayIst: day1, sessionFeedback: "skipped" });

  // Different book gets its own feedback
  store.upsertOrCompleteGoal({ userId, bookId: epId, action: "complete", goalTarget: 4, currentPage: 8 });
  store.recordFeedback({ userId, bookId: epId, goalDayIst: day1, sessionFeedback: "comfortable" });

  store.advanceDays(1);
  const leanDay2 = store.getBookState(userId, leanId);
  const epDay2 = store.getBookState(userId, epId);

  // Skipped on Lean Startup stays null/skipped (NOT comfortable) and invites optional follow-up
  assert.equal(leanDay2.previousFeedback.status, "skipped");
  assert.equal(leanDay2.previousFeedback.feedback, null);
  assert.equal(leanDay2.previousFeedback.shouldPromptFollowUp, true);

  // Skipped feedback must NEVER trigger automatic target increase even after 3+ completed days
  const leanSuggestion = suggestDailyGoal({
    currentUnit: "pages",
    currentTarget: 5,
    recentCompletedCount: 4,
    daysSinceLastCompletion: 0,
    previousFeedback: leanDay2.previousFeedback.feedback,
  });
  assert.equal(leanSuggestion.target, 5);
  assert.equal(leanSuggestion.suggestionType, "keep");

  // English Patient's 'comfortable' feedback stays completely isolated to English Patient
  assert.equal(epDay2.previousFeedback.status, "answered");
  assert.equal(epDay2.previousFeedback.feedback, "comfortable");
  assert.equal(epDay2.previousFeedback.shouldPromptFollowUp, false);

  // Pause & resume preserves saved reading position and prior feedback
  store.setBookStatus(userId, epId, "paused");
  assert.equal(store.getBookState(userId, epId).bookStatus, "paused");
  store.advanceDays(1);
  store.setBookStatus(userId, epId, "reading");
  const epResumed = store.getBookState(userId, epId);
  assert.equal(epResumed.bookStatus, "reading");
  assert.equal(epResumed.currentPage, 8);
  assert.equal(epResumed.previousFeedback.feedback, "comfortable");
});
