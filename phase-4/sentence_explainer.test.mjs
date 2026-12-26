import test from "node:test";
import assert from "node:assert/strict";
import { countSentenceWords, parseExplanationJson, validateSentenceInput } from "../phase-3/sentence_explainer.mjs";
import { buildRestartCoachPrompt } from "../phase-3/restart_coach.mjs";

test("validateSentenceInput enforces non-empty and max 60 words", () => {
  assert.equal(validateSentenceInput("").ok, false);
  assert.equal(validateSentenceInput("A short sentence.").ok, true);
  const tooLong = Array.from({ length: 61 }, () => "word").join(" ");
  assert.equal(validateSentenceInput(tooLong).ok, false);
  assert.equal(countSentenceWords(tooLong), 61);
});

test("parseExplanationJson extracts easy_english, hindi, and up to 2 hard words", () => {
  const raw = JSON.stringify({
    easy_english: "It was raining hard outside.",
    hindi: "बाहर तेज़ बारिश हो रही थी।",
    hard_words: [
      { word: "torrential", meaning: "very heavy rain" },
      { word: "deluge", meaning: "a flood of rain" },
      { word: "extra", meaning: "should be ignored" },
    ],
  });
  const res = parseExplanationJson(raw);
  assert.equal(res.valid, true);
  assert.equal(res.data.hard_words.length, 2);
});

test("restart coach prompt bans 'continue' and requires exact chosen time + stop condition", () => {
  const { system } = buildRestartCoachPrompt({
    title: "Sapiens",
    stoppingSpot: "page 35",
    timeToday: 5,
    problem: "stuck",
  });
  assert.ok(system.includes('"continue"'));
  assert.ok(system.includes("5 minutes"));
  assert.ok(system.includes("when to stop"));
  assert.ok(system.includes("which part of the book"));
});
