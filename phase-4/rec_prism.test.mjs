import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildRerankPrompt,
  buildSafeFactualReason,
  finalizeRecommendationPicks,
  isIncompleteSentence,
  trimToCompleteSentences,
  validateAiPicks,
} from "../phase-3/rec_reranker.mjs";
import {
  buildRecommendationEmbeddingQuery,
  classifyInternalMatchTier,
  evaluatePerRecommendationWithPrism,
  evaluateRecPrismScores,
  evaluateRecommendationsWithPrism,
  isReasonDuplicateOfSummary,
  isShortSummary,
  mapInternalTierToUiTier,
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
  assert.ok(pageSrc.includes("~{goalMins} min"));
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

test("Config C embedding query prioritizes explicit topics/whatLiked, strips generic qualities, and falls back for bare titles", () => {
  const leanQ = buildRecommendationEmbeddingQuery({
    cleanEnjoyed: {
      title: "The Lean Startup",
      core_theme: "continuous innovation",
      subgenre: "business",
      themes: ["entrepreneurship", "customer feedback"],
      qualities: ["insightful", "actionable"],
      whatLiked: "building startups with customer feedback",
    },
  });
  assert.ok(leanQ.includes("entrepreneurship"));
  assert.ok(leanQ.includes("customer feedback"));
  assert.ok(leanQ.includes("building startups with customer feedback"));
  assert.ok(!/insightful|actionable/i.test(leanQ), "generic qualities must be stripped when topics exist");
  assert.ok(!leanQ.includes("continuous innovation"), "auto-extracted metadata must not override explicit prefs");

  for (const s of [
    { themes: ["self-respect", "female independence"], qualities: ["inspiring", "warm"], expected: "warm" },
    { themes: ["self-discovery", "travel"], qualities: ["humorous", "engaging"], expected: "humorous" },
    { themes: ["friendship", "travel"], qualities: ["uplifting", "thought-provoking"], expected: "uplifting" },
    { themes: ["friendship", "education pressure"], qualities: ["humorous", "practical"], expected: "humorous" },
    { themes: ["espionage", "counter-terrorism"], qualities: ["tense", "compelling"], expected: "tense" },
  ]) {
    const q = buildRecommendationEmbeddingQuery({ cleanEnjoyed: { themes: s.themes, qualities: s.qualities } });
    for (const t of s.themes) assert.ok(q.includes(t));
    assert.ok(q.includes(s.expected), "non-generic qualities should still support the query");
  }

  const bareQ = buildRecommendationEmbeddingQuery({
    cleanEnjoyed: {
      title: "English Vinglish",
      core_theme: "women's empowerment and self-respect",
      subgenre: "family drama",
      themes: [],
      qualities: ["warm"],
      whatLiked: "",
    },
  });
  assert.ok(bareQ.includes("women's empowerment and self-respect"));
  assert.ok(bareQ.includes("family drama"));
});

test("5-tier internal classification maps safely to 3-tier UI contract, handles short summaries, and keeps soft author diversity", async () => {
  assert.equal(classifyInternalMatchTier({ topicScore: 0.04, qualityScore: 0.91 }), "strong_quality_match");
  assert.equal(mapInternalTierToUiTier("strong_quality_match", "exact_match"), "something_different");
  assert.equal(mapInternalTierToUiTier("strong_quality_match", "closely_related"), "something_different");

  assert.equal(classifyInternalMatchTier({ topicScore: 0.9, qualityScore: 0.85 }), "strong_topical_match");
  assert.equal(mapInternalTierToUiTier("strong_topical_match", "exact_match"), "exact_match");
  assert.equal(mapInternalTierToUiTier("strong_topical_match", "closely_related"), "closely_related");

  assert.equal(classifyInternalMatchTier({ topicScore: 0.5, qualityScore: 0.65 }), "partial_match");
  assert.equal(mapInternalTierToUiTier("partial_match", "exact_match"), "closely_related");
  assert.equal(classifyInternalMatchTier({ topicScore: 0.3, qualityScore: 0.3 }), "broadly_related_weak");
  assert.equal(mapInternalTierToUiTier("broadly_related_weak", "closely_related"), "something_different");
  assert.equal(classifyInternalMatchTier({ topicScore: 0.1, qualityScore: 0.1 }), "irrelevant");

  assert.equal(isShortSummary("Short, practical chapters on building a simpler, faster, and more focused business."), true);
  assert.equal(isShortSummary("A".repeat(200)), false);

  const res = await evaluatePerRecommendationWithPrism({
    reader: { note: "entrepreneurship", enjoyed: { themes: ["entrepreneurship"], qualities: ["actionable"] } },
    picks: [
      {
        book: { title: "Rework", author: "Jason Fried", genres: ["business"], page_count: 279, summary: "Short, practical chapters on building a simpler business." },
        matchType: "closely_related",
        reason: "Practical advice for building a business.",
      },
      {
        book: { title: "Deep Work", author: "Cal Newport", genres: ["self_growth"], page_count: 295, summary: "Deep work is the ability to focus without distraction on cognitively demanding tasks. ".repeat(3) },
        matchType: "closely_related",
        reason: "Actionable focus habits.",
      },
    ],
    apiKey: "test-key",
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        usage: { input_tokens: 420 },
        answers: {
          pick_0_topic_match: { noul: 0.92 },
          pick_0_quality_match: { noul: 0.94 },
          pick_0_grounded: { noul: 0.42 },
          pick_1_topic_match: { noul: 0.04 },
          pick_1_quality_match: { noul: 0.91 },
          pick_1_grounded: { noul: 0.93 },
        },
      }),
    }),
  });
  assert.equal(res.available, true);
  assert.equal(res.pass, true, "short summary strong topical pick should NOT be auto-rejected");
  assert.equal(res.perPick[0].shortSummary, true);
  assert.equal(res.perPick[0].needsCautiousReason, true);
  assert.equal(res.perPick[0].internalTier, "strong_topical_match");
  assert.equal(res.perPick[1].internalTier, "strong_quality_match");
  assert.equal(res.perPick[1].uiMatchType, "something_different");

  const prompt = buildRerankPrompt({
    profile: { friction: "focus", feeling: "growth", dailyMinutes: 15, genres: [] },
    candidates: [
      { id: "1", title: "Book A", author: "John le Carré", genres: ["thriller"], page_count: 250, summary: "Spy thriller." },
      { id: "2", title: "Book B", author: "John le Carré", genres: ["thriller"], page_count: 300, summary: "Espionage." },
    ],
  });
  assert.ok(prompt.system.includes("prefer different authors as a soft tiebreaker"));
  assert.ok(prompt.system.includes("without dropping a genuinely stronger match"));
});

test("Evidence discipline regression: safe reasons never echo unmatched prefs, sentences never truncate mid-thought", () => {
  // 1. Four Thousand Weeks vs The Lean Startup (weak / unrelated topic)
  const ftw = buildSafeFactualReason(
    { genres: ["self_growth"], page_count: 280, summary: "The average human lifespan is about four thousand weeks on earth." },
    { title: "The Lean Startup", themes: ["entrepreneurship", "customer feedback"], qualities: ["insightful"] },
    { matchType: "something_different", internalTier: "broadly_related_weak" }
  );
  assert.doesNotMatch(ftw, /entrepreneurship|customer feedback/i);
  assert.equal(isIncompleteSentence(ftw), false);

  // 2. Rework vs The Lean Startup (short summary, business genre supported)
  const rework = buildSafeFactualReason(
    { genres: ["business"], page_count: 279, summary: "Short, practical chapters on building a simpler, faster, and more focused business." },
    { title: "The Lean Startup", themes: ["entrepreneurship", "business"], qualities: ["practical"] },
    { matchType: "closely_related", internalTier: "strong_topical_match" }
  );
  assert.match(rework, /business/i);
  assert.doesNotMatch(rework, /entrepreneurship/i, "must not invent unsupported term absent from summary");
  assert.equal(isIncompleteSentence(rework), false);

  // 3. Eat, Pray, Love vs Queen (supported self-discovery, must not claim humour)
  const epl = buildSafeFactualReason(
    { genres: ["food_travel_arts"], page_count: 387, summary: "A memoir about a woman's trip around the world after her divorce seeking self-discovery." },
    { title: "Queen", themes: ["self-discovery", "female independence"], qualities: ["humorous"] },
    { matchType: "closely_related", internalTier: "strong_topical_match" }
  );
  assert.match(epl, /self-discovery/i);
  assert.doesNotMatch(epl, /humorous|comedy/i);

  // 4. Tinker Tailor Soldier Spy vs Dhurandhar (must not claim counter-terrorism)
  const ttss = buildSafeFactualReason(
    { genres: ["thriller"], page_count: 369, summary: "Spy novel following George Smiley uncovering a Soviet mole in British intelligence." },
    { title: "Dhurandhar", themes: ["espionage", "counter-terrorism"], qualities: ["tense"] },
    { matchType: "closely_related", internalTier: "strong_topical_match" }
  );
  assert.doesNotMatch(ttss, /counter-terrorism/i);

  // 5. The Room on the Roof vs ZNMD (short 69-char summary: only friendship supported)
  const room = buildSafeFactualReason(
    { genres: ["light_fiction"], page_count: 173, summary: "Rusty, an orphaned teenager in Dehra, breaks free to find friendship." },
    { title: "Zindagi Na Milegi Dobara", themes: ["friendship", "travel", "self-discovery"], qualities: ["reflective"] },
    { matchType: "closely_related", internalTier: "strong_topical_match" }
  );
  assert.match(room, /friendship/i);
  assert.doesNotMatch(room, /travel|self-discovery|healing|reflective/i);

  // 6. Deep Work as quality-only match (never echoes entrepreneurship)
  const deepWork = buildSafeFactualReason(
    { genres: ["self_growth"], page_count: 295, summary: "Deep work is the ability to focus without distraction on cognitively demanding tasks." },
    { title: "The Lean Startup", themes: ["entrepreneurship", "customer feedback"], qualities: ["actionable"] },
    { matchType: "something_different", internalTier: "strong_quality_match" }
  );
  assert.doesNotMatch(deepWork, /entrepreneurship|customer feedback/i);
  assert.match(deepWork, /different topic|different direction/i);

  // 7. Eleanor Oliphant as weak topical match (never echoes female independence / travel)
  const eleanor = buildSafeFactualReason(
    { genres: ["light_fiction"], page_count: 352, summary: "Story of Eleanor Oliphant, a social misfit with a traumatic past." },
    { title: "Queen", themes: ["self-discovery", "female independence", "travel"], qualities: ["humorous"] },
    { matchType: "something_different", internalTier: "broadly_related_weak" }
  );
  assert.doesNotMatch(eleanor, /female independence|travel|humorous/i);

  // Complete-sentence trimming never emits trailing ellipsis fragments
  const longText =
    "This novel explores a long-distance hike undertaken with an old friend across mountain trails. " +
    "It offers a candid look at companionship and outdoor challenges. " +
    "And this final very long sentence keeps going on and on to simulate an overly wordy explanation that would otherwise exceed the character limit by quite a lot of extra words and details.";
  const trimmed = trimToCompleteSentences(longText, 180);
  assert.equal(isIncompleteSentence(trimmed), false);
  assert.doesNotMatch(trimmed, /…$/);
  assert.ok(trimmed.endsWith("."));

  // Reranker prompt forbids inventing tone/subtopics and using reader.stuckAt on unrelated picks
  const p = buildRerankPrompt({
    profile: { friction: "focus", feeling: "growth", dailyMinutes: 15, genres: [] },
    candidates: [{ id: "1", title: "Book A", author: "Author A", genres: ["business"], page_count: 200, summary: "Business book." }],
  });
  assert.ok(p.system.includes("STRICT EVIDENCE DISCIPLINE"));
  assert.ok(p.system.includes("Do NOT use reader.stuckAt"));
  assert.ok(p.system.includes("COMPLETE sentences"));
});

test("finalizeRecommendationPicks excludes irrelevant picks, preserves internalTier in holistic fallback, and logs replacement metadata", () => {
  const enjoyed = {
    title: "The Lean Startup",
    themes: ["entrepreneurship", "customer feedback"],
    qualities: ["actionable"],
  };
  const inputPicks = [
    {
      book: { id: "b1", title: "Rework", genres: ["business"], page_count: 279, summary: "Short, practical chapters on building a simpler business." },
      matchType: "closely_related",
      reason: "Practical advice for building a simpler business.",
    },
    {
      book: { id: "b2", title: "Deep Work", genres: ["self_growth"], page_count: 295, summary: "Actionable deep work habits to focus without distraction." },
      matchType: "closely_related",
      reason: "Actionable focus habits for deep work.",
    },
    {
      book: { id: "b3", title: "Four Thousand Weeks", genres: ["self_growth"], page_count: 280, summary: "The average human lifespan is about four thousand weeks on earth." },
      matchType: "something_different",
      reason: "A philosophical reflection on finite time.",
    },
  ];
  const perPick = [
    { title: "Rework", internalTier: "strong_topical_match", uiMatchType: "closely_related", groundedScore: 0.9, needsCautiousReason: false },
    { title: "Deep Work", internalTier: "strong_quality_match", uiMatchType: "something_different", groundedScore: 0.91, needsCautiousReason: false },
    { title: "Four Thousand Weeks", internalTier: "irrelevant", uiMatchType: "something_different", groundedScore: 0.4, needsCautiousReason: false },
  ];

  // Holistic Prism rejected (ev.pass === false), yet valid picks remain & irrelevant pick is EXCLUDED
  const out = finalizeRecommendationPicks({
    picks: inputPicks,
    perPick,
    enjoyed,
    prismAvailable: true,
    prismPass: false,
  });

  // Fewer than 3 eligible picks returned without irrelevant fillers
  assert.equal(out.picks.length, 2);
  assert.deepEqual(out.picks.map((p) => p.book.title), ["Rework", "Deep Work"]);

  // Rework remains eligible as strong topical match with preserved diagnostic fields
  assert.equal(out.picks[0].internalMatchTier, "strong_topical_match");
  assert.equal(out.picks[0].matchType, "closely_related");
  assert.equal(out.picks[0].safeReplacementUsed, true);
  assert.equal(out.picks[0].replacementEvaluated, false);

  // Deep Work stays something_different AND keeps quality-specific wording (not generic or topical)
  assert.equal(out.picks[1].internalMatchTier, "strong_quality_match");
  assert.equal(out.picks[1].matchType, "something_different");
  assert.match(out.picks[1].reason, /actionable feel/i);
  assert.doesNotMatch(out.picks[1].reason, /entrepreneurship|customer feedback/i);

  // Diagnostics keep original grounding score separate from replacement metadata
  const diagRework = out.diagnostics.find((d) => d.title === "Rework");
  assert.equal(diagRework.originalGroundedScore, 0.9);
  assert.equal(diagRework.safeReplacementUsed, true);
  assert.equal(diagRework.replacementEvaluated, false);
  const diagFtw = out.diagnostics.find((d) => d.title === "Four Thousand Weeks");
  assert.equal(diagFtw.excluded, true);
  assert.equal(diagFtw.reasonCode, "irrelevant");
  assert.equal(diagFtw.originalGroundedScore, 0.4);
});

test("noCloseMatch recomputes after per-pick downgrades and filtering", () => {
  const computeNoCloseMatch = (rerankedNoCloseMatch, picks) => {
    const hasCloseMatch = picks.some(
      (p) => p.matchType === "exact_match" || p.matchType === "closely_related"
    );
    return Boolean(rerankedNoCloseMatch) || picks.length === 0 || !hasCloseMatch;
  };

  // Reranker initially reports false, but per-pick Prism downgraded every surviving pick to something_different -> MUST be true
  const downgradedOnly = finalizeRecommendationPicks({
    picks: [
      {
        book: { id: "d1", title: "Deep Work", genres: ["self_growth"], page_count: 295, summary: "Deep work habits for focused effort." },
        matchType: "closely_related",
        reason: "Actionable focus habits.",
      },
    ],
    perPick: [
      { title: "Deep Work", internalTier: "strong_quality_match", uiMatchType: "something_different", groundedScore: 0.9, needsCautiousReason: false },
    ],
    enjoyed: { title: "The Lean Startup", themes: ["entrepreneurship"], qualities: ["actionable"] },
    prismAvailable: true,
    prismPass: true,
  });
  assert.equal(downgradedOnly.picks.length, 1);
  assert.equal(downgradedOnly.picks[0].matchType, "something_different");
  assert.equal(computeNoCloseMatch(false, downgradedOnly.picks), true);

  // One surviving close match -> false
  assert.equal(computeNoCloseMatch(false, [{ matchType: "closely_related" }]), false);

  // Multiple surviving picks, at least one close match -> false
  assert.equal(
    computeNoCloseMatch(false, [{ matchType: "exact_match" }, { matchType: "something_different" }]),
    false
  );

  // No surviving picks -> true
  assert.equal(computeNoCloseMatch(false, []), true);

  // Existing reranker noCloseMatch: true remains true
  assert.equal(computeNoCloseMatch(true, [{ matchType: "exact_match" }]), true);

  // Verify route.js uses the exact calculation
  const routeSrc = fs.readFileSync(path.resolve("app/api/recommendations/route.js"), "utf8");
  assert.ok(routeSrc.includes("const hasCloseMatch = picks.some("));
  assert.ok(routeSrc.includes("!hasCloseMatch"));
});

test("Bare-title embedding query preserves distinctive genre/premise/style while explicit preferences preserve Config C", () => {
  const kmgProfile = {
    title: "Koi Mil Gaya",
    subgenre: "science fiction family drama",
    core_theme: "friendship and acceptance across differences",
    narrative_premise: "a developmentally disabled man befriends an extraterrestrial being who arrives on Earth.",
    character_journey: "a developmentally disabled man finds confidence and connection through an alien friendship",
    storytelling_style: "sentimental family drama with science fiction elements",
    themes: ["friendship", "inclusion and acceptance", "love and belonging", "overcoming disability"],
    qualities: ["heartwarming", "uplifting", "visually imaginative"],
    metadata_sufficient: true,
    preference_sufficient: false,
    whatLiked: "",
  };

  // Bare title: distinctive sci-fi/extraterrestrial identity MUST survive (not dropped behind generic friendship!)
  const bareQ = buildRecommendationEmbeddingQuery({ cleanEnjoyed: kmgProfile });
  assert.ok(bareQ.includes("science fiction family drama"));
  assert.ok(bareQ.includes("extraterrestrial"));
  assert.ok(bareQ.includes("alien friendship"));
  // Deduplication prevents exact duplicate "friendship" when already in premise/character journey
  assert.equal(bareQ.split(". ").filter((p) => p.toLowerCase() === "friendship").length, 0);

  // Explicit user preference input: whatLiked + selected themes lead (preserving Config C)
  const explicitQ = buildRecommendationEmbeddingQuery({
    cleanEnjoyed: {
      ...kmgProfile,
      themes: ["friendship", "belonging"],
      qualities: ["heartwarming", "insightful"],
      preference_sufficient: true,
      whatLiked: "the heartwarming friendship and feeling of belonging",
    },
  });
  assert.ok(explicitQ.includes("subgenre:"));
  assert.ok(explicitQ.includes("friendship. belonging."));
  assert.ok(explicitQ.includes("heartwarming friendship and feeling of belonging"));
  assert.ok(!/insightful/i.test(explicitQ), "generic qualities still stripped in explicit mode");

  // Full pipeline forwarding check (UI -> API -> query builder)
  const pageSrc = fs.readFileSync(path.resolve("app/page.jsx"), "utf8");
  const routeSrc = fs.readFileSync(path.resolve("app/api/recommendations/route.js"), "utf8");
  assert.ok(pageSrc.includes("preference_sufficient: typeof tasteTag.preference_sufficient"));
  assert.ok(routeSrc.includes("preference_sufficient: enjoyedMeta.preference_sufficient"));
});
