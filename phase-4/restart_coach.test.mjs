import test from "node:test";
import assert from "node:assert/strict";
import { buildRestartCoachPrompt, parseCoachJson } from "../phase-3/restart_coach.mjs";

test("parseCoachJson requires all 4 fields: problem_line, do_this, if_stuck, done_when", () => {
  const valid = parseCoachJson(JSON.stringify({
    problem_line: "Hard English slows you down.",
    do_this: "Read one paragraph in chapter 3.",
    if_stuck: "Underline the hard word and move to the next line.",
    done_when: "5 minutes pass.",
    hard_language: true,
    distress: false,
  }));
  assert.equal(valid.valid, true);
  assert.equal(valid.data.hard_language, true);

  const missingField = parseCoachJson(JSON.stringify({
    problem_line: "Hard English.",
    do_this: "Read one paragraph.",
    if_stuck: "",
    done_when: "5 minutes pass.",
  }));
  assert.equal(missingField.valid, false);
  assert.deepEqual(missingField.missing, ["if_stuck"]);
});

test("parseCoachJson accepts distress=true without requiring reading steps", () => {
  const crisis = parseCoachJson(JSON.stringify({ problem_line: "You are hurting.", distress: true }));
  assert.equal(crisis.valid, true);
  assert.equal(crisis.data.distress, true);
});

test("buildRestartCoachPrompt enforces simple words and never just say stop", () => {
  const { system, user } = buildRestartCoachPrompt({
    title: "The English Patient",
    stoppingSpot: "chapter 3",
    timeToday: 5,
    problem: "English is hard",
    isRetry: true,
  });
  assert.ok(system.includes("problem_line"));
  assert.ok(system.includes("if_stuck MUST give a concrete way to keep going"));
  assert.ok(system.includes("previous reply was missing"));
  assert.ok(user.includes("The English Patient"));
});
