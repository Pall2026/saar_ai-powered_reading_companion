import test from "node:test";
import assert from "node:assert/strict";
import { buildRestartCoachPrompt, clampCoachAmount, parseCoachJson } from "../phase-3/restart_coach.mjs";

test("clampCoachAmount enforces 1-5 pages and 3-15 minutes", () => {
  assert.deepEqual(clampCoachAmount(0, "pages"), { unit: "pages", amount: 1 });
  assert.deepEqual(clampCoachAmount(12, "pages"), { unit: "pages", amount: 5 });
  assert.deepEqual(clampCoachAmount(1, "minutes"), { unit: "minutes", amount: 3 });
  assert.deepEqual(clampCoachAmount(45, "minutes"), { unit: "minutes", amount: 15 });
});

test("parseCoachJson parses fenced JSON, preserves distress flag, and clamps amount", () => {
  const raw = "```json\n{\"what_i_understood\":\"Noise at home\",\"step\":\"Try 3 quiet minutes with earphones.\",\"amount\":30,\"unit\":\"minutes\",\"why_it_helps\":\"Less distraction.\",\"follow_up_question\":null,\"distress\":false}\n```";
  const res = parseCoachJson(raw);
  assert.equal(res.valid, true);
  assert.equal(res.data.amount, 15);
  assert.equal(res.data.unit, "minutes");
  assert.equal(res.data.distress, false);

  const crisis = parseCoachJson(JSON.stringify({ what_i_understood: "You are hurting.", distress: true }));
  assert.equal(crisis.valid, true);
  assert.equal(crisis.data.distress, true);
});

test("buildRestartCoachPrompt sends exact words with zero categories or preset templates", () => {
  const { system, user } = buildRestartCoachPrompt({
    title: "Dune",
    stoppingSpot: "page 42",
    dailyMinutes: 10,
    problem: "I only bought it to look smart",
    pushbackReply: "I feel awkward carrying it",
  });
  assert.ok(system.includes("doctor or eye specialist"));
  assert.ok(system.includes("Do NOT invent"));
  assert.ok(user.includes("I only bought it to look smart"));
  assert.ok(user.includes("I feel awkward carrying it"));
});
