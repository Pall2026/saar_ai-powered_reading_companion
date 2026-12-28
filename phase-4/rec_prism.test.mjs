import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildRerankPrompt,
  buildSafeFactualReason,
  validateAiPicks,
} from "../phase-3/rec_reranker.mjs";
import {
  evaluateRecPrismScores,
  evaluateRecommendationsWithPrism,
  isReasonDuplicateOfSummary,
} from "../phase-3/rec_prism_evaluator.mjs";

const SAMPLE_CANDIDATES = [
  {
    id: "c1",
    title: "The Lean Startup",
    author: "Eric Ries",
    page_count: 336,
    genres: ["business"],
    summary: "A guide to validated learning and building startups with minimal waste.",
  },
  {
    id: "c2",
    title: "Rework",
    author: "Jason Fried",
    page_count: 279,
    genres: ["business"],
    summary: "Short, practical chapters on building a simpler, faster, and more focused business without unnecessary rules.",
  },
  {
    id: "c3",
    title: "Grit",
    author: "Angela Duckworth",
    page_count: 353,
    genres: ["psychology", "self-help"],
    summary: "Examines how passion and perseverance shape long-term achievement across work and life.",
  },
];

test("3-tier matchType preserves exact_match, closely_related, and something_different and excludes enjoyed.title", () => {
  const raw = JSON.stringify({
    noCloseMatch: true,
    picks: [
      { ref: "1", matchType: "exact_match", reason: "Same title should be excluded." },
      { ref: "2", matchType: "closely_related", reason: "Pairs well with The Lean Startup's practical startup focus while challenging traditional business advice." },
      { ref: "3", matchType: "something_different", reason: "Shifts from startup tactics to personal perseverance for long-term goals." },
    ],
  });
  const res = validateAiPicks(raw, SAMPLE_CANDIDATES, 3, { excludeTitle: "The Lean Startup" });
  assert.equal(res.valid, true);
  assert.equal(res.picks.length, 2);
  assert.equal(res.picks[0].book.title, "Rework");
  assert.equal(res.picks[0].matchType, "closely_related"); // NOT overwritten to something_different!
  assert.equal(res.picks[1].book.title, "Grit");
  assert.equal(res.picks[1].matchType, "something_different");
  assert.equal(res.noCloseMatch, false);
});

test("buildRerankPrompt defines all 3 tiers and supports multi-preference reader input", () => {
  const { system, user } = buildRerankPrompt({
    lang: "en",
    profile: { friction: "find_time", feeling: "growth", dailyMinutes: 15, genres: ["business"] },
    note: "I like practical business lessons but want easier, shorter reading.",
    enjoyed: { title: "The Lean Startup", qualities: ["practical", "startup"], setting: "" },
    candidates: SAMPLE_CANDIDATES.slice(1),
  });
  assert.ok(system.includes("exact_match"));
  assert.ok(system.includes("closely_related"));
  assert.ok(system.includes("something_different"));
  assert.ok(system.includes("NEVER invent book details"));
  assert.ok(user.includes("practical business lessons"));
});

test("isReasonDuplicateOfSummary catches repetitive explanations and buildSafeFactualReason handles sparse metadata", () => {
  const summary = "Short practical chapters on building a simpler faster focused business without unnecessary rules.";
  assert.equal(isReasonDuplicateOfSummary(summary, summary), true);
  assert.equal(
    isReasonDuplicateOfSummary("You enjoyed The Lean Startup; Rework offers another sharp look at questioning business habits.", summary),
    false
  );
  assert.match(buildSafeFactualReason({ genres: [], page_count: null }), /chosen to match|in the mood/i);
  assert.doesNotMatch(buildSafeFactualReason({ genres: [], page_count: null }), /verified library/i);
  assert.match(buildSafeFactualReason({ genres: ["business"], page_count: 279 }, { title: "The Lean Startup" }), /business.*279 pages/i);
});

test("evaluateRecPrismScores enforces all 4 criteria and Prism outage never claims approval", async () => {
  const pass = evaluateRecPrismScores({
    relevance_to_taste: { noul: 0.88 },
    explanation_grounded: { noul: 0.91 },
    match_tier_accurate: { noul: 0.82 },
    non_repetitive_reason: { noul: 0.85 },
  });
  assert.equal(pass.pass, true);
  assert.deepEqual(pass.failedCriteria, []);

  const fail = evaluateRecPrismScores({
    relevance_to_taste: { noul: 0.8 },
    explanation_grounded: { noul: 0.4 },
    match_tier_accurate: { noul: 0.35 },
    non_repetitive_reason: { noul: 0.25 },
  });
  assert.equal(fail.pass, false);
  assert.ok(fail.failedCriteria.includes("explanation_grounded"));
  assert.ok(fail.failedCriteria.includes("match_tier_accurate"));
  assert.ok(fail.failedCriteria.includes("non_repetitive_reason"));

  const outage = await evaluateRecommendationsWithPrism({
    reader: { preferredGenres: ["business"], dailyMinutes: 15, enjoyed: { title: "The Lean Startup" } },
    picks: [{ book: SAMPLE_CANDIDATES[1], reason: "Practical business fit.", matchType: "closely_related" }],
    apiKey: "test-key",
    fetchImpl: async () => ({ ok: false, status: 503 }),
  });
  assert.equal(outage.available, false);
  assert.equal(outage.pass, false);
  assert.equal(outage.error, "http_503");
});

test("UI updates: dailyMinutes starts null, Why we picked this separated, home labels updated, and 15/30/45 goal estimates exist", () => {
  const pageSrc = fs.readFileSync(path.resolve("app/page.jsx"), "utf8");
  assert.ok(pageSrc.includes("const [dailyMinutes, setDailyMinutes] = useState(null);"));
  assert.ok(pageSrc.includes("Why we picked this"));
  assert.ok(pageSrc.includes("Complete today's goal"));
  assert.ok(pageSrc.includes("I&apos;ll continue tomorrow"));
  assert.ok(pageSrc.includes("Estimated target: Around"));
  assert.ok(pageSrc.includes("Exact match"));
  assert.ok(pageSrc.includes("Closely related"));

  const routeSrc = fs.readFileSync(path.resolve("app/api/recommendations/route.js"), "utf8");
  assert.ok(routeSrc.includes('"rec_prism_eval"'));
  assert.ok(routeSrc.includes("prism_status: prismStatus"));
  assert.ok(routeSrc.includes("prism_approved: prismApproved"));
  assert.ok(routeSrc.includes("if (mins <= 15)"));
  assert.ok(routeSrc.includes("if (mins <= 30)"));
});

test("Prism receives separated readerInput, mediaEvidence, and bookEvidence; retry includes previous rejected wording", async () => {
  let capturedBody = null;
  await evaluateRecommendationsWithPrism({
    reader: { preferredGenres: ["light_fiction"], dailyMinutes: 15, enjoyed: { title: "3 Idiots", type: "film" }, note: "I liked 3 Idiots for friendship." },
    mediaEvidence: { title: "3 Idiots", type: "film", synopsis: "Three friends at an Indian engineering college challenge rote education.", source: "wikipedia" },
    picks: [{ book: SAMPLE_CANDIDATES[1], reason: "Warm read.", matchType: "closely_related" }],
    apiKey: "test-key",
    fetchImpl: async (_url, opts) => {
      capturedBody = JSON.parse(opts.body);
      return {
        ok: true,
        async json() {
          return {
            answers: {
              relevance_to_taste: { noul: 0.85 },
              explanation_grounded: { noul: 0.9 },
              match_tier_accurate: { noul: 0.88 },
              non_repetitive_reason: { noul: 0.92 },
            },
            usage: { input_tokens: 410 },
          };
        },
      };
    },
  });
  assert.ok(capturedBody.state.readerInput);
  assert.ok(capturedBody.state.mediaEvidence.synopsis.includes("engineering college"));
  assert.ok(capturedBody.state.recommendations[0].bookEvidence.summary);

  const retryPrompt = buildRerankPrompt({
    lang: "en",
    profile: { friction: "not_sure", feeling: "relax", dailyMinutes: 15, genres: [] },
    note: "I liked 3 Idiots for friendship.",
    enjoyed: { title: "3 Idiots" },
    candidates: SAMPLE_CANDIDATES,
    isRetry: true,
    retryReason: "prism_failed:explanation_grounded",
    previousPicks: [{ book: SAMPLE_CANDIDATES[1], reason: "Unsupported claim here." }],
  });
  assert.ok(retryPrompt.system.includes("Unsupported claim here."));
  assert.ok(retryPrompt.system.includes("prism_failed:explanation_grounded"));

  // Safe factual reason is warm, honest about being a different direction, and invents no plot claims
  const safeReason = buildSafeFactualReason({ genres: ["light_fiction"], page_count: 173 }, { title: "3 Idiots" }, { matchType: "something_different" });
  assert.match(safeReason, /different direction/i);
  assert.doesNotMatch(safeReason, /verified library/i);
});

test("taste_extractor separates metadata_sufficient from preference_sufficient", async () => {
  const { parseTasteJson } = await import("../phase-3/taste_extractor.mjs");
  const bare = parseTasteJson(
    JSON.stringify({
      title: "English Vinglish",
      type: "film",
      confidence: "high",
      setting: "urban Indian household",
      qualities: ["warm humor"],
      themes: ["self-respect"],
      emotional_tone: "uplifting",
      metadata_sufficient: true,
      preference_sufficient: true,
      needs_follow_up: false,
    }),
    "I liked English Vinglish."
  );
  assert.equal(bare.data.metadata_sufficient, true);
  assert.equal(bare.data.preference_sufficient, false); // bare title MUST trigger optional preference follow-up!
  assert.equal(bare.data.needs_follow_up, true);
});

test("Dhurandhar regression: subgenre + weighted rubric drop weak psychological thrillers and enforce score tiers", async () => {
  const { parseTasteJson } = await import("../phase-3/taste_extractor.mjs");
  const parsedTaste = parseTasteJson(
    JSON.stringify({
      title: "Dhurandhar",
      type: "film",
      confidence: "high",
      subgenre: "espionage counter-terrorism thriller",
      narrative_premise: "An intelligence operative conducts undercover infiltration to dismantle a terror network.",
      themes: ["counter-terrorism", "undercover infiltration", "espionage"],
      emotional_tone: "tense, high-stakes",
      character_journey: "operative risking everything behind enemy lines",
      storytelling_style: "gritty intelligence thriller",
      qualities: ["high stakes", "undercover ops"],
      metadata_sufficient: true,
      preference_sufficient: true,
      needs_follow_up: false,
    }),
    "Dhurandhar because of counter-terrorism and undercover infiltration"
  );
  assert.equal(parsedTaste.data.subgenre, "espionage counter-terrorism thriller");
  assert.match(parsedTaste.data.narrative_premise, /infiltration/i);

  const candidates = [
    { id: "c1", title: "The Silent Patient", author: "Alex Michaelides", page_count: 336, genres: ["thriller"], summary: "A therapist tries to learn why an accused painter stopped speaking." },
    { id: "c2", title: "The Girl on the Train", author: "Paula Hawkins", page_count: 395, genres: ["thriller"], summary: "A commuter gets tangled in the disappearance of a woman she watched." },
    { id: "c3", title: "Angels & Demons", author: "Dan Brown", page_count: 616, genres: ["thriller"], summary: "A symbologist races across Rome and the Vatican to stop a secret society from triggering a deadly threat." },
  ];

  const prompt = buildRerankPrompt({
    lang: "en",
    profile: { friction: "find_time", feeling: "get_hooked", dailyMinutes: 15, genres: ["thriller"] },
    note: "counter-terrorism and undercover infiltration",
    enjoyed: parsedTaste.data,
    candidates,
  });
  assert.match(prompt.system, /40%/);
  assert.match(prompt.system, /25%/);
  assert.match(prompt.system, /20%/);
  assert.match(prompt.system, /subgenre/i);
  assert.match(prompt.system, /Do NOT pad to 3 picks/i);

  const { computeWeightedRelevanceScore, DEFAULT_THEME_WEIGHTS } = await import("../phase-3/rec_reranker.mjs");
  assert.equal(DEFAULT_THEME_WEIGHTS.coreTheme, 0.4);
  assert.equal(DEFAULT_THEME_WEIGHTS.storyline, 0.25);
  assert.equal(DEFAULT_THEME_WEIGHTS.genreSubgenre, 0.2);
  // High broad-genre overlap (90) with weak coreTheme (20) & storyline (20) computes to 38 (<40 -> dropped!)
  assert.equal(
    computeWeightedRelevanceScore({ coreTheme: 20, storyline: 20, genreSubgenre: 90, toneEmotion: 40, other: 50 }),
    38
  );

  // Broad-genre-only pick with coreTheme < 50 can NEVER stay closely_related even if overall score >= 55
  const genreOnly = validateAiPicks(
    JSON.stringify({
      noCloseMatch: false,
      picks: [
        {
          ref: "1",
          matchType: "closely_related",
          scoreBreakdown: { coreTheme: 30, storyline: 60, genreSubgenre: 90, toneEmotion: 70, other: 50 },
          reason: "Both are fast-paced thrillers, though the subject is unrelated.",
        },
      ],
    }),
    candidates,
    3
  );
  assert.equal(genreOnly.picks.length, 1);
  assert.equal(genreOnly.picks[0].matchType, "something_different");
  assert.equal(genreOnly.noCloseMatch, true);

  // Weak broad-genre fillers (<40) are dropped instead of padded to 3; score 48 cannot claim exact_match or closely_related
  const filtered = validateAiPicks(
    JSON.stringify({
      noCloseMatch: false,
      picks: [
        { ref: "1", matchType: "closely_related", relevanceScore: 22, reason: "Both are thrillers." },
        { ref: "2", matchType: "closely_related", relevanceScore: 18, reason: "Both have suspense." },
        { ref: "3", matchType: "exact_match", relevanceScore: 48, reason: "Shares a race against a threat, though not undercover espionage." },
      ],
    }),
    candidates,
    3,
    { excludeTitle: "Dhurandhar" }
  );
  assert.equal(filtered.picks.length, 1);
  assert.equal(filtered.picks[0].book.title, "Angels & Demons");
  assert.equal(filtered.picks[0].matchType, "something_different");
  assert.equal(filtered.noCloseMatch, true);

  // When ALL candidates are below threshold, return 0 picks with noCloseMatch: true
  const allWeak = validateAiPicks(
    JSON.stringify({
      noCloseMatch: true,
      picks: [
        { ref: "1", matchType: "something_different", relevanceScore: 20, reason: "Broad thriller only." },
        { ref: "2", matchType: "something_different", relevanceScore: 15, reason: "Broad thriller only." },
      ],
    }),
    candidates,
    3
  );
  assert.equal(allWeak.picks.length, 0);
  assert.equal(allWeak.noCloseMatch, true);

  // Higher-scoring thematic match ranks first even if model outputs it second
  const spyCandidates = [
    ...candidates,
    { id: "c4", title: "Mock Spy Novel", author: "Test Author", page_count: 320, genres: ["thriller"], summary: "An undercover intelligence operative infiltrates a counter-terrorism cell." },
  ];
  const sorted = validateAiPicks(
    JSON.stringify({
      noCloseMatch: false,
      picks: [
        { ref: "3", matchType: "closely_related", relevanceScore: 58, reason: "Race to stop a threat, though no intelligence agency." },
        { ref: "4", matchType: "exact_match", relevanceScore: 86, reason: "Matches undercover intelligence infiltration and counter-terrorism premise." },
      ],
    }),
    spyCandidates,
    3
  );
  assert.equal(sorted.picks[0].book.title, "Mock Spy Novel");
  assert.equal(sorted.picks[0].matchType, "exact_match");
  assert.equal(sorted.picks[1].book.title, "Angels & Demons");
  assert.equal(sorted.picks[1].matchType, "closely_related");
  assert.equal(sorted.noCloseMatch, false);
});
