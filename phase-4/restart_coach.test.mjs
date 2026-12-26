import test from "node:test";
import assert from "node:assert/strict";
import { buildRestartCoachPrompt, clampCoachAmount, countWords, parseCoachJson } from "../phase-3/restart_coach.mjs";

test("clampCoachAmount enforces 1-5 pages and 3-15 minutes", () => {
  assert.deepEqual(clampCoachAmount(0, "pages"), { unit: "pages", amount: 1 });
  assert.deepEqual(clampCoachAmount(12, "pages"), { unit: "pages", amount: 5 });
  assert.deepEqual(clampCoachAmount(1, "minutes"), { unit: "minutes", amount: 3 });
  assert.deepEqual(clampCoachAmount(45, "minutes"), { unit: "minutes", amount: 15 });
});

test("parseCoachJson supports problem_line + up to 3 steps + distress flag", () => {
  const raw = "```json\n{\"problem_line\":\"Loud home makes reading hard.\",\"steps\":[\"Find one quiet spot.\",\"Set a 3-min timer.\",\"Stop when it rings.\",\"Extra 4th ignored.\"],\"amount\":3,\"unit\":\"minutes\",\"follow_up_question\":null,\"distress\":false}\n```";
  const res = parseCoachJson(raw);
  assert.equal(res.valid, true);
  assert.equal(res.data.problem_line, "Loud home makes reading hard.");
  assert.equal(res.data.steps.length, 3);
  assert.ok(countWords(res.data.problem_line, res.data.steps) <= 40);

  const crisis = parseCoachJson(JSON.stringify({ problem_line: "You are hurting.", distress: true }));
  assert.equal(crisis.valid, true);
  assert.equal(crisis.data.distress, true);
});

test("buildRestartCoachPrompt enforces 40-word limit and bans filler phrases", () => {
  const { system, user } = buildRestartCoachPrompt({
    title: "Dune",
    stoppingSpot: "page 42",
    timeToday: 5,
    problem: "I only bought it to look smart",
    pushbackReply: "I feel awkward carrying it",
  });
  assert.ok(system.includes("under 40 words"));
  assert.ok(system.includes('"comfort", "window", or "ease back in"'));
  assert.ok(user.includes('"timeTodayMinutes":5'));
  assert.ok(user.includes("I only bought it to look smart"));
});
