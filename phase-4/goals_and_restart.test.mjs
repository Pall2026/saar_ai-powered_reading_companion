import test from "node:test";
import assert from "node:assert/strict";
import {
  getIstDateString,
  getReflectionQuestion,
  isBookVisibleToUser,
  suggestDailyGoal,
  upsertGoalMap,
} from "../phase-2/lib/goals.mjs";

test("goal rules: start small, step up after 3 completions, step down after 2 missed days", () => {
  assert.equal(suggestDailyGoal().target, 2);
  assert.equal(suggestDailyGoal({ currentUnit: "minutes", currentTarget: 5 }).target, 5);
  assert.equal(suggestDailyGoal({ currentUnit: "chapter", currentTarget: 1 }).unit, "chapter");

  const bigger = suggestDailyGoal({ currentUnit: "pages", currentTarget: 2, recentCompletedCount: 3 });
  assert.equal(bigger.suggestionType, "bigger");
  assert.equal(bigger.target, 4);

  const smaller = suggestDailyGoal({ currentUnit: "pages", currentTarget: 4, daysSinceLastCompletion: 2 });
  assert.equal(smaller.suggestionType, "smaller");
  assert.equal(smaller.target, 3);

  const floor = suggestDailyGoal({ currentUnit: "pages", currentTarget: 2, daysSinceLastCompletion: 5 });
  assert.equal(floor.target, 2);
});

test("IST day rollover: 18:30 UTC maps to the next day in Asia/Kolkata", () => {
  assert.equal(getIstDateString(new Date("2026-12-26T18:29:00Z")), "2026-12-26");
  assert.equal(getIstDateString(new Date("2026-12-26T18:30:00Z")), "2026-12-27");
});

test("enforces one goal per user per book per IST day", () => {
  let goals = new Map();
  goals = upsertGoalMap(goals, { user_id: "u1", book_id: "b1", goal_day_ist: "2026-12-26", goal_target: 2 });
  goals = upsertGoalMap(goals, { user_id: "u1", book_id: "b1", goal_day_ist: "2026-12-26", goal_target: 4 });
  goals = upsertGoalMap(goals, { user_id: "u1", book_id: "b1", goal_day_ist: "2026-12-27", goal_target: 4 });
  assert.equal(goals.size, 2);
  assert.equal(goals.get("u1::b1::2026-12-26").goal_target, 4);
});

test("privacy between users: private restart book is never visible to another user", () => {
  const privateBook = { id: "p1", owner_id: "user-a", is_recommendable: false };
  const publicBook = { id: "pub1", owner_id: null, is_recommendable: true };
  assert.equal(isBookVisibleToUser(privateBook, "user-a"), true);
  assert.equal(isBookVisibleToUser(privateBook, "user-b"), false);
  assert.equal(isBookVisibleToUser(publicBook, "user-b"), true);
});

test("rotating reflection questions cycle cleanly", () => {
  assert.notEqual(getReflectionQuestion(0), getReflectionQuestion(1));
  assert.equal(getReflectionQuestion(0), getReflectionQuestion(4));
});
