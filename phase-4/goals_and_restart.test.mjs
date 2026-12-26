import test from "node:test";
import assert from "node:assert/strict";
import {
  computeCookiePieces,
  countCookiesInJar,
  getIstDateString,
  getReflectionQuestion,
  isBookVisibleToUser,
  shouldShowDailyChallenge,
  suggestDailyGoal,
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
