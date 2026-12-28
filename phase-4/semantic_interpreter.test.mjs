import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildEmergencyRegexFallback,
  buildInterpreterPrompt,
  findInventedClinicalLabel,
  interpretReadingDifficulty,
  parseInterpreterJson,
  VALID_INPUT_KINDS,
} from "../phase-3/difficulty_interpreter.mjs";
import { buildRestartCoachPrompt, callRestartCoach, findContradiction } from "../phase-3/restart_coach.mjs";

test("datasets have 55 dev cases and 15 distinct held-out cases with valid input_kind labels", () => {
  const dev = JSON.parse(fs.readFileSync(path.resolve("phase-4/semantic_eval_dataset.json"), "utf8"));
  const heldout = JSON.parse(fs.readFileSync(path.resolve("phase-4/semantic_heldout_dataset.json"), "utf8"));
  assert.equal(dev.length, 55);
  assert.equal(heldout.length, 15);
  const devTexts = new Set(dev.map((d) => d.text.toLowerCase()));
  for (const row of [...dev, ...heldout]) {
    assert.ok(VALID_INPUT_KINDS.includes(row.expected_kind), `Invalid kind on ${row.id}`);
  }
  for (const row of heldout) {
    assert.equal(devTexts.has(row.text.toLowerCase()), false, `Held-out text leaked into dev: ${row.id}`);
  }
});

test("parseInterpreterJson preserves open-ended causal chains and rejects invented clinical labels", () => {
  const ok = parseInterpreterJson(JSON.stringify({
    input_kind: "reading_difficulty",
    primary_barrier: "difficulty tracking many character nicknames",
    underlying_trigger: "unfamiliar naming conventions",
    secondary_barriers: ["switching attention to live sports scores"],
    causal_sequence: ["encounters confusing nicknames", "loses track of characters", "closes book to check cricket scores"],
    reader_intent: "stay engaged with the story without feeling lost",
    emotional_context: null,
    suggested_intervention: "Keep reading calmly and optionally ask Saar if a character reference feels confusing.",
    reconsider_book_requested: false,
    confidence: 0.86,
    needs_clarification: false,
    clarification_question: null,
  }), "Too many Russian nicknames confuse me, so I keep closing the book and checking cricket scores.");

  assert.equal(ok.valid, true);
  assert.equal(ok.data.is_semantic, true);
  assert.equal(ok.data.source, "semantic_llm");
  assert.equal(ok.data.causal_sequence.length, 3);
  assert.equal(ok.data.emotional_context, null);

  // Rejects invented clinical diagnosis not present in user's own words
  const badClinical = parseInterpreterJson(JSON.stringify({
    input_kind: "reading_difficulty",
    primary_barrier: "ADHD attention deficit when reading",
    underlying_trigger: "phone addiction",
    secondary_barriers: [],
    causal_sequence: [],
    reader_intent: "focus",
    emotional_context: null,
    suggested_intervention: "Put phone away.",
    reconsider_book_requested: false,
    confidence: 0.7,
    needs_clarification: false,
    clarification_question: null,
  }), "I check Instagram while reading.");
  assert.equal(badClinical.valid, false);
  assert.match(badClinical.error, /^invented_clinical_label:/);
  assert.equal(findInventedClinicalLabel({ primary_barrier: "user mentions ADHD" }, "I have ADHD"), null);
});

test("non-difficulty inputs clear barriers and unsolicited interventions", () => {
  const info = parseInterpreterJson(JSON.stringify({
    input_kind: "information_request",
    primary_barrier: "hallucinated barrier",
    underlying_trigger: "hallucinated trigger",
    secondary_barriers: ["extra"],
    causal_sequence: ["a", "b"],
    reader_intent: "find out page count",
    emotional_context: null,
    suggested_intervention: "Read 5 pages.",
    reconsider_book_requested: false,
    confidence: 0.95,
    needs_clarification: false,
    clarification_question: null,
  }), "How many pages does this edition have?");

  assert.equal(info.valid, true);
  assert.equal(info.data.primary_barrier, null);
  assert.deepEqual(info.data.secondary_barriers, []);
  assert.equal(info.data.suggested_intervention, null);
});

test("clarification gating does NOT blindly trigger on low confidence when context is sufficient, and DOES trigger on vague input", () => {
  const clearLowConf = parseInterpreterJson(JSON.stringify({
    input_kind: "reading_difficulty",
    primary_barrier: "tiny font strains eyes",
    underlying_trigger: "small paperback print",
    secondary_barriers: [],
    causal_sequence: [],
    reader_intent: "read without eye strain",
    emotional_context: null,
    suggested_intervention: "Take short visual breaks or read in good lighting.",
    reconsider_book_requested: false,
    confidence: 0.42,
    needs_clarification: true,
    clarification_question: "Is it too dark?",
  }), "The font in my paperback is tiny and strains my eyes.");
  assert.equal(clearLowConf.valid, true);
  assert.equal(clearLowConf.data.needs_clarification, false);

  const vague = parseInterpreterJson(JSON.stringify({
    input_kind: "reading_difficulty",
    primary_barrier: null,
    underlying_trigger: null,
    secondary_barriers: [],
    causal_sequence: [],
    reader_intent: "get unstuck",
    emotional_context: null,
    suggested_intervention: null,
    reconsider_book_requested: false,
    confidence: 0.3,
    needs_clarification: false,
    clarification_question: null,
  }), "idk just stuck");
  assert.equal(vague.valid, true);
  assert.equal(vague.data.input_kind, "unclear");
  assert.equal(vague.data.needs_clarification, true);
  assert.ok(vague.data.clarification_question);
});

test("Stage A integrates cleanly with restart_coach: semantic profile primary, contradictory goals blocked, and Prism outage preserves provenance", async () => {
  const semanticProfile = {
    input_kind: "reading_difficulty",
    primary_barrier: "juggling multiple unfinished books at once",
    underlying_trigger: "getting excited by new releases online",
    secondary_barriers: ["feeling scattered across plots"],
    causal_sequence: ["sees new release", "starts new book", "leaves current book unfinished"],
    emotional_context: null,
    suggested_intervention: "Stay with this one book for today's short session.",
    reconsider_book_requested: false,
    confidence: 0.91,
    needs_clarification: false,
    clarification_question: null,
    source: "semantic_llm",
    is_semantic: true,
  };

  // Prompt uses open-ended semantic understanding as primary source
  const { system } = buildRestartCoachPrompt({
    title: "Malgudi Days",
    stoppingSpot: "story 3",
    timeToday: 15,
    problem: "I always get tempted by shiny new books",
    semanticProfile,
  });
  assert.ok(system.includes("SEMANTIC UNDERSTANDING (primary source"));
  assert.ok(system.includes("juggling multiple unfinished books at once"));
  assert.ok(system.includes("sees new release"));

  // Contradiction check still catches advising another book even on open-ended semantic barrier
  assert.equal(
    findContradiction({
      category: "other",
      problem: "tempted by shiny new releases",
      reconsiderBookRequested: false,
      primaryBarrier: semanticProfile.primary_barrier,
      data: {
        do_this: "Put this aside and open another book for 15 minutes.",
        if_stuck: "Try a different book.",
        done_when: "15 minutes pass.",
      },
    }),
    "contradiction:advised_switching_books"
  );

  // Malformed JSON from Stage A falls back to explicit non-semantic emergency fallback
  const badJson = await interpretReadingDifficulty({
    title: "Dune",
    stoppingSpot: "chapter 1",
    problem: "I keep getting distracted by Instagram Reels",
    apiKey: "test-key",
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      async json() {
        return { choices: [{ message: { content: "{not valid json" } }], usage: { prompt_tokens: 100, completion_tokens: 20 } };
      },
    }),
  });
  assert.equal(badJson.valid, false);
  assert.equal(badJson.data.source, "emergency_regex_fallback");
  assert.equal(badJson.data.is_semantic, false);
  assert.equal(badJson.data.fallback_reason, "invalid_json");

  // Prism outage with valid semantic profile keeps goal with explicit prism_approved: false
  const out = await callRestartCoach({
    title: "Malgudi Days",
    stoppingSpot: "story 3",
    timeToday: 15,
    problem: "tempted by shiny new releases",
    semanticProfile,
    apiKey: "test-key",
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      async json() {
        return {
          choices: [{
            message: {
              content: JSON.stringify({
                difficulty_category: "book_switching",
                problem_line: "New releases pull you away from your current book.",
                do_this: "Spend 15 minutes with Malgudi Days from story 3 today.",
                if_stuck: "Staying with one story today keeps the thread alive.",
                done_when: "Stop after 15 minutes.",
                target_pages: 6,
                hard_language: false,
                distress: false,
              }),
            },
          }],
          usage: { prompt_tokens: 300, completion_tokens: 80 },
        };
      },
    }),
    prismEvaluator: async () => ({ available: false, pass: false, failedCriteria: [], scores: {}, inputTokens: 0, outputTokens: 0, error: "timeout" }),
  });
  assert.equal(out.valid, true);
  assert.equal(out.source, "generated_prism_unavailable");
  assert.equal(out.prism_approved, false);
});

test("emergency regex fallback is explicitly marked non-semantic", async () => {
  const fb = buildEmergencyRegexFallback("I keep switching books", "timeout");
  assert.equal(fb.source, "emergency_regex_fallback");
  assert.equal(fb.is_semantic, false);
  assert.equal(fb.confidence, 0);

  const out = await interpretReadingDifficulty({
    title: "Dune",
    stoppingSpot: "chapter 1",
    problem: "I feel stuck on tiny font",
    apiKey: "test-key",
    fetchImpl: async () => ({ ok: false, status: 500, text: async () => "err" }),
  });
  assert.equal(out.valid, false);
  assert.equal(out.data.source, "emergency_regex_fallback");
  assert.equal(out.data.is_semantic, false);
  assert.equal(out.data.fallback_reason, "http_500");

  const { system } = buildInterpreterPrompt({ title: "Dune", stoppingSpot: "chapter 1", problem: "tiny font" });
  assert.equal(system.includes("Middlemarch"), false);
  assert.equal(system.includes("Karama"), false);
});
