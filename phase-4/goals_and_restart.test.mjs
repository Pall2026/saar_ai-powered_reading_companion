import test from "node:test";
import assert from "node:assert/strict";
import {
  adjustPlanForTrouble,
  computeChallengeRange,
  computeCookiePieces,
  computeCookieProgress,
  countCookiesInJar,
  estimatePagesFromMinutes,
  getChipDisplay,
  getChipPositions,
  getIstDateString,
  getReflectionQuestion,
  isBookVisibleToUser,
  shouldShowDailyChallenge,
  suggestDailyGoal,
  suggestNextTimePreset,
  upsertGoalMap,
} from "../phase-2/lib/goals.mjs";

test("goal rules: start at 2, +1 after 3 successful days, -1 after 2 missed days, minimum 1", () => {
  const start = suggestDailyGoal({ currentUnit: "pages" });
  assert.equal(start.target, 2);
  assert.equal(start.suggestionType, "keep");

  const up = suggestDailyGoal({ currentUnit: "pages", currentTarget: 2, recentCompletedCount: 3 });
  assert.equal(up.target, 3);
  assert.equal(up.suggestionType, "bigger");

  const down = suggestDailyGoal({ currentUnit: "pages", currentTarget: 3, daysSinceLastCompletion: 2 });
  assert.equal(down.target, 2);
  assert.equal(down.suggestionType, "smaller");

  const downToOne = suggestDailyGoal({ currentUnit: "pages", currentTarget: 2, daysSinceLastCompletion: 2 });
  assert.equal(downToOne.target, 1);
  assert.equal(downToOne.suggestionType, "smaller");

  const atFloor = suggestDailyGoal({ currentUnit: "pages", currentTarget: 1, daysSinceLastCompletion: 5 });
  assert.equal(atFloor.target, 1);
  assert.equal(atFloor.suggestionType, "keep");
});

test("auto challenge ranges progress from page 1 to end without asking page number", () => {
  const day1 = computeChallengeRange(0, 3, 10);
  assert.deepEqual(day1, { startPage: 1, endPage: 3, count: 3, isLastChunk: false });

  const day2 = computeChallengeRange(day1.endPage, 3, 10);
  assert.deepEqual(day2, { startPage: 4, endPage: 6, count: 3, isLastChunk: false });

  const last = computeChallengeRange(9, 3, 10);
  assert.deepEqual(last, { startPage: 10, endPage: 10, count: 1, isLastChunk: true });
});

test("adjustPlanForTrouble redesigns next challenge gently based on reason", () => {
  assert.equal(adjustPlanForTrouble("too_busy", 5).nextTarget, 5);
  assert.equal(adjustPlanForTrouble("tired", 5).nextTarget, 4);
  assert.equal(adjustPlanForTrouble("distracted", 6).nextTarget, 2);
  assert.equal(adjustPlanForTrouble("slow_hard", 8).nextTarget, 2);
});

test("time options estimate pages at 0.7 page/min rounded and suggest next preset after 3 days", () => {
  assert.equal(estimatePagesFromMinutes(5), 4);
  assert.equal(estimatePagesFromMinutes(15), 11);
  assert.equal(estimatePagesFromMinutes(30), 21);
  assert.equal(estimatePagesFromMinutes(10), 7);
  assert.equal(estimatePagesFromMinutes(1), 1);

  assert.equal(suggestNextTimePreset(5, 2), null);
  assert.equal(suggestNextTimePreset(5, 3), 15);
  assert.equal(suggestNextTimePreset(15, 3), 30);
  assert.equal(suggestNextTimePreset(30, 5), null);
});

test("smooth cookie progress fills continuously (page 2 of 336 is ~0.6%, not an eighth)", () => {
  const p = computeCookieProgress(2, 336);
  assert.ok(p > 0 && p < 0.01, `expected < 1% fill, got ${p}`);
  assert.equal(computeCookieProgress(0, 336), 0);
  assert.equal(computeCookieProgress(336, 336), 1);
  assert.equal(computeCookieProgress(400, 336), 1);
});

test("chocolate chips cap at 30 visible dots and switch to number after 30", () => {
  const under = getChipDisplay(12);
  assert.equal(under.showNumber, false);
  assert.equal(under.visibleDots, 12);
  assert.equal(getChipPositions(12).length, 12);

  const exact = getChipDisplay(30);
  assert.equal(exact.showNumber, false);
  assert.equal(exact.visibleDots, 30);

  const over = getChipDisplay(37);
  assert.equal(over.showNumber, true);
  assert.equal(over.count, 37);
  assert.equal(getChipPositions(37).length, 30);
});

test("cookie progress fills 8 pieces from page / total pages", () => {
  assert.equal(computeCookiePieces(0, 200), 0);
  assert.equal(computeCookiePieces(50, 200), 2);
  assert.equal(computeCookiePieces(100, 200), 4);
  assert.equal(computeCookiePieces(200, 200), 8);
  assert.equal(computeCookiePieces(240, 200), 8);
  assert.equal(computeCookiePieces(10, 0), 0);
});

test("cookie jar counts finished books", () => {
  const jar = countCookiesInJar([
    { status: "reading" },
    { status: "completed" },
    { status: "want_to_read" },
    { status: "completed" },
  ]);
  assert.equal(jar, 2);
});

test("daily challenge card shows once a day until completed or skipped", () => {
  assert.equal(shouldShowDailyChallenge(null), true);
  assert.equal(shouldShowDailyChallenge({ completed: false, skipped: false }), true);
  assert.equal(shouldShowDailyChallenge({ completed: true, skipped: false }), false);
  assert.equal(shouldShowDailyChallenge({ completed: false, skipped: true }), false);
});

test("IST day rollover: 18:30 UTC maps to the next day in Asia/Kolkata", () => {
  const beforeMidnightIst = new Date("2026-12-26T18:29:00Z");
  const afterMidnightIst = new Date("2026-12-26T18:31:00Z");
  assert.equal(getIstDateString(beforeMidnightIst), "2026-12-26");
  assert.equal(getIstDateString(afterMidnightIst), "2026-12-27");
});

test("enforces one goal per user per book per IST day", () => {
  const g1 = { user_id: "u1", book_id: "b1", goal_day_ist: "2026-12-26", goal_target: 2, completed: false };
  const g2 = { user_id: "u1", book_id: "b1", goal_day_ist: "2026-12-26", goal_target: 3, completed: true };
  let map = new Map();
  map = upsertGoalMap(map, g1);
  map = upsertGoalMap(map, g2);
  assert.equal(map.size, 1);
  assert.equal(map.get("u1::b1::2026-12-26").goal_target, 3);
  assert.equal(map.get("u1::b1::2026-12-26").completed, true);
});

test("privacy between users: private restart book is never visible to another user", () => {
  const privateBook = { id: "pb1", owner_id: "user-a", is_recommendable: false };
  const publicBook = { id: "pub1", owner_id: null, is_recommendable: true };
  assert.equal(isBookVisibleToUser(privateBook, "user-a"), true);
  assert.equal(isBookVisibleToUser(privateBook, "user-b"), false);
  assert.equal(isBookVisibleToUser(publicBook, "user-b"), true);
});

test("rotating reflection questions cycle cleanly", () => {
  const q0 = getReflectionQuestion(0);
  const q1 = getReflectionQuestion(1);
  const q4 = getReflectionQuestion(4);
  assert.notEqual(q0, q1);
  assert.equal(q0, q4);
});
