import test from "node:test";
import assert from "node:assert/strict";
import { countSentenceWords, isSingleWord, parseExplanationJson, validateSentenceInput } from "../phase-3/sentence_explainer.mjs";
import { buildRestartCoachPrompt } from "../phase-3/restart_coach.mjs";

test("validateSentenceInput enforces non-empty and max 60 words", () => {
  assert.equal(validateSentenceInput("").ok, false);
  assert.equal(validateSentenceInput("revenue").mode, "word");
  assert.equal(validateSentenceInput("A short sentence.").mode, "line");
  assert.equal(isSingleWord("revenue"), true);
  assert.equal(isSingleWord("two words"), false);
  const tooLong = Array.from({ length: 61 }, () => "word").join(" ");
  assert.equal(validateSentenceInput(tooLong).ok, false);
  assert.equal(countSentenceWords(tooLong), 61);
});

test("parseExplanationJson parses word mode with meaning, example, hindi and no word list", () => {
  const raw = JSON.stringify({
    mode: "word",
    easy_english: "Money a business earns from selling things.",
    example: "The tea shop's revenue grew during the festival.",
    hindi: "व्यापार से होने वाली कमाई।",
  });
  const res = parseExplanationJson(raw, "revenue");
  assert.equal(res.valid, true);
  assert.equal(res.data.mode, "word");
  assert.equal(res.data.example.length > 0, true);
  assert.equal("hard_words" in res.data, false);
});

test("parseExplanationJson parses line mode with easy_english and hindi, no example or word list", () => {
  const raw = JSON.stringify({
    mode: "line",
    easy_english: "It was raining hard. The streets quickly filled with water.",
    example: "ignored",
    hindi: "तेज़ बारिश हो रही थी और सड़कों पर पानी भर गया।",
  });
  const res = parseExplanationJson(raw, "A torrential downpour inundated the narrow lanes.");
  assert.equal(res.valid, true);
  assert.equal(res.data.mode, "line");
  assert.equal(res.data.example, "");
  assert.equal("hard_words" in res.data, false);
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
