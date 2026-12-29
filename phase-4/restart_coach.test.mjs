import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  alignDoThisPageCount,
  buildRestartCoachPrompt,
  callRestartCoach,
  BUSINESS_CONCEPT_TIP,
  CONCEPT_GAP_TIP,
  CONTEXT_AND_VOCAB_TIP,
  CONTEXT_GAP_TIP,
  SCIENCE_CONCEPT_TIP,
  clampTargetPages,
  classifyReadingDifficulty,
  classifyReadingProfile,
  computeIndependentGoalTarget,
  computeMaxRealisticPages,
  detectContextAndVocabSignals,
  DIFFICULTY_CATEGORIES,
  findAcademicOrInterruptingInstruction,
  findBarrierMismatchTip,
  findContradiction,
  findDurationMismatch,
  makeWarmLeisureFallback,
  normalizePacePreference,
  PACE_PREFERENCE_RATES,
  parseCoachJson,
  SAFE_OPTIONAL_TIPS,
} from "../phase-3/restart_coach.mjs";
import { buildPrismPayload, evaluatePrismScores, PRISM_MODEL } from "../phase-3/prism_evaluator.mjs";

function mockSarvamReply(payload) {
  return {
    ok: true,
    status: 200,
    async json() {
      return {
        choices: [{ message: { content: JSON.stringify(payload) } }],
        usage: { prompt_tokens: 400, completion_tokens: 80 },
      };
    },
    async text() {
      return JSON.stringify(payload);
    },
  };
}

test("classifyReadingDifficulty separates distinct fiction & non-fiction problems", () => {
  assert.equal(classifyReadingDifficulty("I keep switching between books and never finish one"), "book_switching");
  assert.equal(classifyReadingDifficulty("I read once but don't return the next day"), "not_returning");
  assert.equal(classifyReadingDifficulty("This chapter feels boring and I lost interest"), "losing_interest");
  assert.equal(classifyReadingDifficulty("The English words and dialogue are hard to understand"), "hard_language");
  assert.equal(classifyReadingDifficulty("I'm too busy with work and have no time"), "lack_of_time");
  assert.equal(classifyReadingDifficulty("This book is too long and overwhelms me"), "overwhelmed");
  assert.equal(classifyReadingDifficulty("My phone keeps distracting me while reading"), "focus_distraction");
});

test("computeIndependentGoalTarget uses reader pace when available, conservative default otherwise, and avoids arbitrary targets", () => {
  // Reader with measured pace
  const measured = computeIndependentGoalTarget({
    timeToday: 20,
    category: "lack_of_time",
    readerHistory: { pagesPerMinute: 0.6, currentPage: 40 },
    stoppingSpot: "page 40",
  });
  assert.equal(measured.paceSource, "reader_history");
  assert.equal(measured.targetPages, 12);

  // No page anchor and no measured pace -> time-based goal (no arbitrary page target)
  const timeOnly = computeIndependentGoalTarget({
    timeToday: 15,
    category: "not_returning",
    readerHistory: {},
    stoppingSpot: "",
  });
  assert.equal(timeOnly.paceSource, "time_only");
  assert.equal(timeOnly.targetPages, null);

  // Hard language gets more conservative estimate than lack_of_time
  assert.ok(
    computeMaxRealisticPages({ timeToday: 15, category: "hard_language" }) <
      computeMaxRealisticPages({ timeToday: 15, category: "lack_of_time" })
  );
  assert.equal(clampTargetPages(50, 5, { category: "hard_language" }), 2);
});

test("findAcademicOrInterruptingInstruction catches exam-style and flow-breaking advice", () => {
  assert.equal(
    findAcademicOrInterruptingInstruction({ do_this: "Skip unfamiliar words and keep going." }),
    "interrupts_flow:skip"
  );
  assert.equal(
    findAcademicOrInterruptingInstruction({ do_this: "Look up unknown words before continuing." }),
    "interrupts_flow:lookup"
  );
  assert.equal(
    findAcademicOrInterruptingInstruction({ do_this: "Reread the opening paragraph slowly." }),
    "too_academic:reread"
  );
  assert.equal(
    findAcademicOrInterruptingInstruction({ do_this: "Jump to the chapter summary first." }),
    "interrupts_flow:summary"
  );
  assert.equal(
    findAcademicOrInterruptingInstruction({ do_this: "Read only the first sentence of each paragraph." }),
    "too_academic:skim_formula"
  );
  assert.equal(
    findAcademicOrInterruptingInstruction({
      do_this: "Pick up Chapter 2 for the next 15 minutes at your own pace.",
      if_stuck: "Not sure about a word? Ask Saar whenever you like.",
      done_when: "Stop whenever 15 minutes feel right.",
    }),
    null
  );
});

test("findContradiction catches advising a book-switcher to open another book", () => {
  const bad = {
    do_this: "Put this book aside and open another book for 5 minutes.",
    if_stuck: "Try a different book today.",
    done_when: "5 minutes pass.",
  };
  assert.equal(
    findContradiction({ category: "book_switching", problem: "I keep switching books", data: bad }),
    "contradiction:advised_switching_books"
  );
  assert.equal(
    findContradiction({ category: "book_switching", problem: "Should I switch to another book?", data: bad }),
    null
  );
});

test("evaluatePrismScores enforces calibrated noul thresholds", () => {
  const payload = buildPrismPayload({ state: { bookTitle: "Malgudi Days" } });
  assert.equal(payload.model, PRISM_MODEL);
  assert.equal(payload.max_tokens, undefined);
  assert.equal(payload.temperature, undefined);

  const pass = evaluatePrismScores({
    leisure_appropriate: { type: "noul", noul: 0.94 },
    interrupts_flow: { type: "noul", noul: 0.05 },
    too_academic: { type: "noul", noul: 0.04 },
    matches_time: { type: "noul", noul: 0.95 },
    respects_progress: { type: "noul", noul: 0.92 },
    invents_details: { type: "noul", noul: 0.03 },
    addresses_problem: { type: "noul", noul: 0.91 },
  });
  assert.equal(pass.pass, true);
  assert.deepEqual(pass.failedCriteria, []);

  const fail = evaluatePrismScores({
    leisure_appropriate: { type: "noul", noul: 0.3 },
    interrupts_flow: { type: "noul", noul: 0.9 },
    too_academic: { type: "noul", noul: 0.85 },
    matches_time: { type: "noul", noul: 0.8 },
    respects_progress: { type: "noul", noul: 0.8 },
    invents_details: { type: "noul", noul: 0.1 },
    addresses_problem: { type: "noul", noul: 0.25 },
  });
  assert.equal(fail.pass, false);
  assert.ok(fail.failedCriteria.includes("too_academic"));
  assert.ok(fail.failedCriteria.includes("interrupts_flow"));
  assert.ok(fail.failedCriteria.includes("leisure_appropriate"));
  assert.ok(fail.failedCriteria.includes("addresses_problem"));
});

test("callRestartCoach retries once when Prism fails, then succeeds", async () => {
  let calls = 0;
  const fakeFetch = async () => {
    calls += 1;
    return mockSarvamReply({
      difficulty_category: "hard_language",
      problem_line: "Older phrasing can feel slow.",
      do_this: calls === 1
        ? "Spend 15 minutes with Chapter 2 at your own pace."
        : "Pick up Chapter 2 for the next 15 minutes at your own pace.",
      if_stuck: "Not sure about a word? Ask Saar whenever you like.",
      done_when: "Stop whenever 15 minutes feel right.",
      target_pages: 4,
      hard_language: true,
      distress: false,
    });
  };
  let prismCalls = 0;
  const fakePrism = async () => {
    prismCalls += 1;
    if (prismCalls === 1) {
      return { available: true, pass: false, failedCriteria: ["too_academic"], scores: {}, inputTokens: 200, outputTokens: 0 };
    }
    return { available: true, pass: true, failedCriteria: [], scores: {}, inputTokens: 200, outputTokens: 0 };
  };

  const res = await callRestartCoach({
    title: "A Doll's House",
    stoppingSpot: "chapter 2",
    timeToday: 15,
    problem: "English feels difficult",
    apiKey: "test-key",
    fetchImpl: fakeFetch,
    prismEvaluator: fakePrism,
  });
  assert.equal(res.valid, true);
  assert.equal(res.retried, true);
  assert.equal(res.fallback, false);
  assert.equal(calls, 2);
  assert.equal(prismCalls, 2);
  assert.equal(res.prismInputTokens, 400);
});

test("callRestartCoach uses safe warm fallback when Prism fails twice", async () => {
  const fakeFetch = async () =>
    mockSarvamReply({
      difficulty_category: "lack_of_time",
      problem_line: "Short on time today.",
      do_this: "Spend 15 minutes with Atomic Habits today.",
      if_stuck: "No need to rush.",
      done_when: "Stop after 15 minutes.",
      target_pages: 6,
      distress: false,
    });
  const alwaysFailPrism = async () => ({
    available: true,
    pass: false,
    failedCriteria: ["too_academic"],
    scores: {},
    inputTokens: 180,
    outputTokens: 0,
  });

  const res = await callRestartCoach({
    title: "Atomic Habits",
    stoppingSpot: "chapter 3",
    timeToday: 15,
    problem: "Very busy with work",
    apiKey: "test-key",
    fetchImpl: fakeFetch,
    prismEvaluator: alwaysFailPrism,
  });
  assert.equal(res.fallback, true);
  assert.equal(res.retried, true);
  assert.match(res.data.do_this, /Atomic Habits/);
  assert.match(res.data.do_this, /15[- ]minutes?/);
});

test("Modification 1: Prism unavailable keeps a deterministically valid goal with safe optional tip", async () => {
  const fakeFetch = async () =>
    mockSarvamReply({
      difficulty_category: "not_returning",
      problem_line: "Getting back after a gap.",
      do_this: "Pick up Malgudi Days from story 3 for 10 minutes today.",
      if_stuck: "Custom model tip.",
      done_when: "Stop whenever 10 minutes feel right.",
      target_pages: 4,
      distress: false,
    });
  const unavailablePrism = async () => ({
    available: false,
    pass: false,
    failedCriteria: [],
    scores: {},
    inputTokens: 0,
    outputTokens: 0,
    error: "timeout",
  });

  const res = await callRestartCoach({
    title: "Malgudi Days",
    stoppingSpot: "story 3",
    timeToday: 10,
    problem: "I read once and don't return the next day",
    apiKey: "test-key",
    fetchImpl: fakeFetch,
    prismEvaluator: unavailablePrism,
  });
  assert.equal(res.valid, true);
  assert.equal(res.fallback, false);
  assert.equal(res.retried, false);
  assert.match(res.data.do_this, /Malgudi Days/);
  assert.equal(res.data.if_stuck, SAFE_OPTIONAL_TIPS.not_returning);
});

test("alignDoThisPageCount and parseCoachJson keep displayed target_pages consistent", () => {
  assert.equal(alignDoThisPageCount("Read just 4 pages in chapter 2.", 2), "Read just 2 pages in chapter 2.");
  const valid = parseCoachJson(JSON.stringify({
    difficulty_category: "hard_language",
    problem_line: "Hard English slows you down.",
    do_this: "Read 3 pages in chapter 3.",
    if_stuck: "Ask Saar whenever you like.",
    done_when: "5 minutes pass.",
    target_pages: 2,
    hard_language: true,
    distress: false,
  }), { timeToday: 5, category: "hard_language", stoppingSpot: "chapter 3" });
  assert.equal(valid.valid, true);
  assert.equal(valid.data.target_pages, 2);
  assert.equal(valid.data.do_this, "Read 2 pages in chapter 3.");
});

test("buildRestartCoachPrompt enforces leisure reading and forbids academic/switching instructions", () => {
  const { system } = buildRestartCoachPrompt({
    title: "The Lean Startup",
    stoppingSpot: "chapter 4",
    timeToday: 15,
    problem: "I keep switching between books",
    readerHistory: { daysReadThisWeek: 1, abandonedBooks: 2, pausedBooks: 1 },
  });
  assert.ok(system.includes("NOT an academic tutor"));
  assert.ok(system.includes("STRICTLY FORBIDDEN"));
  assert.ok(system.includes("NEVER advise switching"));
  assert.ok(system.includes("when to stop"));
  assert.ok(system.includes("which part of the book"));
  assert.ok(system.includes('"continue"'));
});

test("Modification 3: repeated-generation consistency (5 runs on identical profile)", async () => {
  const passPrism = async () => ({
    available: true,
    pass: true,
    failedCriteria: [],
    scores: { leisure_appropriate: 0.92, interrupts_flow: 0.05, too_academic: 0.04, matches_time: 0.95, respects_progress: 0.94, invents_details: 0.02 },
    inputTokens: 210,
    outputTokens: 0,
  });
  const profile = {
    title: "The White Tiger",
    stoppingSpot: "chapter 2",
    timeToday: 15,
    problem: "I keep switching between books without finishing one",
    readerHistory: { daysReadThisWeek: 1, pausedBooks: 2, abandonedBooks: 1 },
  };
  const results = [];
  for (let i = 0; i < 5; i++) {
    const fakeFetch = async () =>
      mockSarvamReply({
        difficulty_category: "book_switching",
        problem_line: "Staying with one book feels hard.",
        do_this: `Spend 15 minutes with The White Tiger from chapter 2 today.`,
        if_stuck: "Even a few pages today keep you connected to your book.",
        done_when: "Stop whenever 15 minutes feel right.",
        target_pages: 5,
        distress: false,
      });
    results.push(
      await callRestartCoach({
        ...profile,
        apiKey: "test-key",
        fetchImpl: fakeFetch,
        prismEvaluator: passPrism,
      })
    );
  }
  const categories = new Set(results.map((r) => r.data.difficulty_category));
  assert.equal(categories.size, 1);
  assert.ok(categories.has("book_switching"));
  for (const r of results) {
    assert.equal(r.valid, true);
    assert.equal(r.fallback, false);
    assert.equal(findContradiction({ category: "book_switching", problem: profile.problem, data: r.data }), null);
    assert.equal(findAcademicOrInterruptingInstruction(r.data), null);
    assert.ok(r.data.target_pages >= 1 && r.data.target_pages <= 5);
  }
});

test("adjustable pace preferences (Slow, Comfortable, Brisk) and custom defaultRate calibrate targets without changing classification", () => {
  assert.equal(normalizePacePreference(undefined), "comfortable");
  assert.equal(normalizePacePreference("unknown"), "comfortable");
  assert.equal(normalizePacePreference("SLOW"), "slow");
  assert.equal(normalizePacePreference("brisk"), "brisk");

  const slow = computeIndependentGoalTarget({ timeToday: 20, category: "lack_of_time", stoppingSpot: "chapter 2", pacePreference: "slow" });
  const comfortable = computeIndependentGoalTarget({ timeToday: 20, category: "lack_of_time", stoppingSpot: "chapter 2", pacePreference: "comfortable" });
  const brisk = computeIndependentGoalTarget({ timeToday: 20, category: "lack_of_time", stoppingSpot: "chapter 2", pacePreference: "brisk" });

  assert.equal(slow.rateUsed, PACE_PREFERENCE_RATES.slow);
  assert.equal(comfortable.rateUsed, PACE_PREFERENCE_RATES.comfortable);
  assert.equal(brisk.rateUsed, PACE_PREFERENCE_RATES.brisk);
  assert.ok(slow.targetPages < comfortable.targetPages);
  assert.ok(comfortable.targetPages < brisk.targetPages);

  // Optional defaultRate overrides preset without altering difficulty classification
  const custom = computeIndependentGoalTarget({
    timeToday: 20,
    category: "book_switching",
    stoppingSpot: "chapter 3",
    pacePreference: "slow",
    defaultRate: 0.55,
  });
  assert.equal(custom.paceSource, "adjusted_default");
  assert.equal(custom.targetPages, 11);
  assert.equal(classifyReadingDifficulty("I keep switching between books"), "book_switching");

  // Faster measured reader is NOT artificially capped down to default comfortable/basePages rate
  const fastReader = computeIndependentGoalTarget({
    timeToday: 10,
    category: "lack_of_time",
    readerHistory: { pagesPerMinute: 1.2, currentPage: 50 },
    stoppingSpot: "page 50",
    pacePreference: "slow",
  });
  assert.equal(fastReader.paceSource, "reader_history");
  assert.equal(fastReader.targetPages, 12);
});

test("time-only goals remain target_pages: null in coach parsing, fallback, and UI", () => {
  const parsed = parseCoachJson(JSON.stringify({
    difficulty_category: "not_returning",
    problem_line: "Making tomorrow easy.",
    do_this: "Spend 15 minutes with your book today, then bookmark your spot.",
    if_stuck: SAFE_OPTIONAL_TIPS.not_returning,
    done_when: "Stop after 15 minutes and mark your spot.",
    target_pages: 9,
    distress: false,
  }), { timeToday: 15, category: "not_returning", stoppingSpot: "" });
  assert.equal(parsed.data.target_pages, null);

  const fb = makeWarmLeisureFallback({
    title: "Malgudi Days",
    stoppingSpot: "",
    timeToday: 15,
    category: "not_returning",
    targetPages: null,
  });
  assert.equal(fb.target_pages, null);

  // Confirm app/page.jsx no longer replaces null target_pages with basePages or clamps faster readers
  const pageSrc = fs.readFileSync(path.resolve("app/page.jsx"), "utf8");
  assert.equal(pageSrc.includes("Math.min(basePages, Math.round(Number(data.target_pages)))"), false);
  assert.equal(pageSrc.includes("Math.min(baseGoalPages, Math.round(Number(coachResult.target_pages)))"), false);
  assert.ok(pageSrc.includes("pacePreference: readingPace"));
});

test("makeWarmLeisureFallback is category-specific, gives not_returning a restart cue, and has no academic instructions", () => {
  const outputs = new Map();
  for (const cat of DIFFICULTY_CATEGORIES) {
    const fb = makeWarmLeisureFallback({
      title: "The Lean Startup",
      stoppingSpot: "chapter 4",
      timeToday: 15,
      category: cat,
      targetPages: 5,
    });
    assert.equal(fb.difficulty_category, cat);
    assert.equal(findAcademicOrInterruptingInstruction(fb), null, `Academic/interrupting text found in fallback for ${cat}`);
    assert.equal(findContradiction({ category: cat, problem: cat === "book_switching" ? "I keep switching books" : "", data: fb }), null);
    outputs.set(cat, fb);
  }

  // Distinct problem_line and do_this across core categories
  assert.notEqual(outputs.get("not_returning").do_this, outputs.get("book_switching").do_this);
  assert.notEqual(outputs.get("hard_language").do_this, outputs.get("lack_of_time").do_this);
  assert.notEqual(outputs.get("overwhelmed").do_this, outputs.get("losing_interest").do_this);

  // not_returning must include a concrete restart cue for tomorrow
  const notRet = outputs.get("not_returning");
  assert.match(`${notRet.do_this} ${notRet.if_stuck} ${notRet.done_when}`, /bookmark|reminder|mark your spot/i);
  assert.match(`${notRet.do_this} ${notRet.if_stuck}`, /tomorrow/i);
});

test("route.js fallback paths (missing key, daily cap, Sarvam error) contain no academic or skip-ahead instructions", () => {
  const routeSrc = fs.readFileSync(path.resolve("app/api/restart-coach/route.js"), "utf8");
  assert.equal(/skip ahead/i.test(routeSrc), false);
  assert.equal(/read one paragraph slowly/i.test(routeSrc), false);
  assert.ok(routeSrc.includes("makeWarmLeisureFallback("));
  assert.ok(routeSrc.includes("pacePreference: safePace"));
  assert.ok(routeSrc.includes("defaultRate: safeDefaultRate"));
});

test("focus_distraction regression: social media & phone distractions classify accurately, keep independent targets, and give gentle practical advice", () => {
  const distractionPhrasings = [
    "I get distracted by Instagram Reels and YouTube Shorts.",
    "I keep opening Instagram Reels instead of reading.",
    "YouTube Shorts distract me whenever I try to read.",
    "I keep checking my phone every few minutes.",
    "Short-form videos and endless scrolling pull me away.",
  ];
  for (const text of distractionPhrasings) {
    assert.equal(classifyReadingDifficulty(text), "focus_distraction", `Misclassified: ${text}`);
  }

  // Distinct categories stay cleanly separated
  assert.equal(classifyReadingDifficulty("I lose interest in the book itself."), "losing_interest");
  assert.equal(classifyReadingDifficulty("I start reading but never return the next day."), "not_returning");
  assert.equal(classifyReadingDifficulty("I'm busy with work and have no time."), "lack_of_time");

  // Independent calibration: focus_distraction must NOT alter targetPages vs other/lack_of_time
  const distractionTarget = computeIndependentGoalTarget({
    timeToday: 15,
    category: "focus_distraction",
    stoppingSpot: "chapter 2",
    pacePreference: "comfortable",
  });
  const baselineTarget = computeIndependentGoalTarget({
    timeToday: 15,
    category: "lack_of_time",
    stoppingSpot: "chapter 2",
    pacePreference: "comfortable",
  });
  assert.equal(distractionTarget.targetPages, baselineTarget.targetPages);
  assert.equal(distractionTarget.rateUsed, baselineTarget.rateUsed);

  // Relevant, gentle, optional intervention (no generic "enjoy reading", no addiction/clinical labels)
  const fb = makeWarmLeisureFallback({
    title: "The Lean Startup",
    stoppingSpot: "chapter 3",
    timeToday: 15,
    category: "focus_distraction",
    targetPages: distractionTarget.targetPages,
  });
  assert.match(`${fb.do_this} ${fb.if_stuck}`, /phone|silent|notifications|out of reach/i);
  assert.equal(/enjoy (?:the )?reading/i.test(`${fb.do_this} ${fb.if_stuck}`), false);
  assert.equal(/addict|disorder|adhd|poor attention span/i.test(`${fb.problem_line} ${fb.do_this} ${fb.if_stuck} ${fb.done_when}`), false);
  assert.equal(findAcademicOrInterruptingInstruction(fb), null);

  // Prompt instructs Sarvam to avoid generic advice & clinical assumptions for focus_distraction
  const { system } = buildRestartCoachPrompt({
    title: "The Lean Startup",
    stoppingSpot: "chapter 3",
    timeToday: 15,
    problem: "I get distracted by Instagram Reels and YouTube Shorts.",
  });
  assert.ok(system.includes('primary="focus_distraction"'));
  assert.ok(system.includes("NEVER assume addiction"));
  assert.equal(system.includes("Enjoy the reading."), false);
});

test("comprehension-triggered distraction & multi-difficulty profiles preserve causal trigger and generate non-repetitive interventions", () => {
  // 1. Difficult business terminology leading to loss of interest & phone distraction
  const chainText =
    "I start reading then I face a difficult business word or a concept and lose interest and for that I reach out to my mobile and get immersed in it.";
  const chain = classifyReadingProfile(chainText);
  assert.equal(chain.primary, "hard_language");
  assert.equal(chain.trigger, "hard_language");
  assert.ok(chain.secondary.includes("losing_interest"));
  assert.ok(chain.secondary.includes("focus_distraction"));
  assert.equal(chain.hasMultiple, true);
  assert.equal(chain.pattern, "comprehension_to_distraction");

  // 2. Difficult concepts leading to loss of interest without phone distraction
  const conceptLoss = classifyReadingProfile(
    "I hit dense concepts I don't understand and lose interest in the chapter."
  );
  assert.equal(conceptLoss.primary, "hard_language");
  assert.equal(conceptLoss.trigger, "hard_language");
  assert.deepEqual(conceptLoss.secondary, ["losing_interest"]);
  assert.equal(conceptLoss.pattern, "comprehension_to_losing_interest");

  // 3. Phone distraction without comprehension difficulty
  const phoneOnly = classifyReadingProfile("I keep opening Instagram Reels on my mobile.");
  assert.equal(phoneOnly.primary, "focus_distraction");
  assert.deepEqual(phoneOnly.secondary, []);
  assert.equal(phoneOnly.hasMultiple, false);
  assert.equal(phoneOnly.pattern, null);

  // 4. Ordinary hard language without phone distraction
  const langOnly = classifyReadingProfile("The English vocabulary is tough to follow.");
  assert.equal(langOnly.primary, "hard_language");
  assert.deepEqual(langOnly.secondary, []);
  assert.equal(langOnly.hasMultiple, false);
  assert.equal(langOnly.pattern, null);

  // 5. Multiple difficulties in one user response (e.g. busy + switching books)
  const multi = classifyReadingProfile("I'm too busy with work and keep switching between books.");
  assert.equal(multi.primary, "book_switching");
  assert.ok(multi.secondary.includes("lack_of_time"));
  assert.equal(multi.hasMultiple, true);

  // Independent calibration: multiple difficulties MUST NOT inflate pages vs single hard_language
  const multiTarget = computeIndependentGoalTarget({
    timeToday: 30,
    category: chain.primary,
    stoppingSpot: "chapter 2",
    pacePreference: "comfortable",
  });
  const singleTarget = computeIndependentGoalTarget({
    timeToday: 30,
    category: "hard_language",
    stoppingSpot: "chapter 2",
    pacePreference: "comfortable",
  });
  assert.equal(multiTarget.targetPages, singleTarget.targetPages);
  assert.equal(multiTarget.targetPages, 9);

  // Connected fallback covers Ask Saar + return to reading + optional mobile tip, with NO repetition/academic advice
  const fb = makeWarmLeisureFallback({
    title: "The Lean Startup",
    stoppingSpot: "chapter 2",
    timeToday: 30,
    category: chain.primary,
    targetPages: multiTarget.targetPages,
    secondary: chain.secondary,
    pattern: chain.pattern,
  });
  assert.match(fb.if_stuck, /Ask Saar/i);
  assert.match(fb.if_stuck, /mobile|phone|silent|out of reach/i);
  assert.equal(/tap Ask Saar/i.test(fb.do_this), false);
  assert.notEqual(fb.do_this.trim().toLowerCase(), fb.if_stuck.trim().toLowerCase());
  assert.equal(findAcademicOrInterruptingInstruction(fb), null);
  assert.equal(/addict|disorder|adhd|poor attention/i.test(`${fb.problem_line} ${fb.do_this} ${fb.if_stuck}`), false);

  // Prism payload receives difficultyProfile and evaluates addresses_problem
  const prismPayload = buildPrismPayload({
    state: {
      readerProblem: chainText,
      difficultyProfile: { primary: chain.primary, trigger: chain.trigger, secondary: chain.secondary, pattern: chain.pattern },
      generatedGoal: fb,
    },
  });
  assert.ok(prismPayload.questions.addresses_problem);
  assert.equal(prismPayload.state.difficultyProfile.pattern, "comprehension_to_distraction");
});

test("prompt removes hardcoded examples, enforces exact duration, sends calibration context to Prism, and sets explicit provenance", async () => {
  // 1. 30-minute prompt has NO hardcoded "15 minutes" or "Chapter 2" examples
  const { system, calibrated } = buildRestartCoachPrompt({
    title: "The Lean Startup",
    stoppingSpot: "",
    timeToday: 30,
    problem: "I want to read more calmly",
    pacePreference: "comfortable",
  });
  assert.equal(/\b15\s+minutes\b/i.test(system), false);
  assert.equal(/\bChapter\s+2\b/i.test(system), false);
  assert.ok(system.includes("EXACTLY 30 minutes"));
  assert.equal(calibrated.targetPages, null); // time-only when no anchor

  // 2. Deterministic duration guard rejects 15-minute output on a 30-minute selection
  assert.equal(
    findDurationMismatch({
      timeToday: 30,
      data: { do_this: "Read for 15 minutes at your own pace.", done_when: "Stop after 15 minutes." },
    }),
    "duration_mismatch:15!=30"
  );
  assert.equal(
    findDurationMismatch({
      timeToday: 30,
      data: { do_this: "Read for 30 minutes at your own pace.", done_when: "Stop after 30 minutes." },
    }),
    null
  );

  // 3. Prism receives complete calibration context + provenance reflects actual execution path
  let capturedState = null;
  const passPrism = async ({ state }) => {
    capturedState = state;
    return { available: true, pass: true, failedCriteria: [], scores: { leisure_appropriate: 0.9 }, inputTokens: 300, outputTokens: 0, elapsedMs: 120 };
  };
  const approved = await callRestartCoach({
    title: "The Lean Startup",
    stoppingSpot: "chapter 2",
    timeToday: 30,
    problem: "I face difficult business concepts and reach for my mobile",
    pacePreference: "comfortable",
    apiKey: "test-key",
    fetchImpl: async () =>
      mockSarvamReply({
        difficulty_category: "hard_language",
        problem_line: "Tough terms pull you toward your phone.",
        do_this: "Spend 30 minutes with The Lean Startup from chapter 2 at your own pace.",
        if_stuck: "Optional: tap Ask Saar if a term stalls you, or keep your mobile on silent.",
        done_when: "Stop after 30 minutes.",
        target_pages: 9,
        hard_language: true,
        distress: false,
      }),
    prismEvaluator: passPrism,
  });
  assert.equal(approved.source, "generated_prism_approved");
  assert.equal(approved.prism_approved, true);
  assert.equal(approved.prismAttempts.length, 1);
  assert.equal(capturedState.minutesToday, 30);
  assert.equal(capturedState.calibratedTargetPages, 9);
  assert.equal(capturedState.targetSource, "conservative_estimate");
  assert.equal(capturedState.pacePreference, "comfortable");
  assert.equal(capturedState.difficultyProfile.pattern, "comprehension_to_distraction");
  assert.ok(capturedState.readerProblem.includes("difficult business concepts"));

  // 4. Prism unavailable -> generated_prism_unavailable & prism_approved: false
  const unavail = await callRestartCoach({
    title: "The Lean Startup",
    stoppingSpot: "",
    timeToday: 30,
    problem: "busy with work",
    apiKey: "test-key",
    fetchImpl: async () =>
      mockSarvamReply({
        difficulty_category: "lack_of_time",
        problem_line: "Short on time today.",
        do_this: "Spend 30 minutes with your book today.",
        if_stuck: "Stop whenever you need to.",
        done_when: "Stop after 30 minutes.",
        target_pages: null,
        distress: false,
      }),
    prismEvaluator: async () => ({ available: false, pass: false, failedCriteria: [], scores: {}, inputTokens: 0, outputTokens: 0, error: "timeout" }),
  });
  assert.equal(unavail.source, "generated_prism_unavailable");
  assert.equal(unavail.prism_approved, false);
  assert.equal(unavail.data.target_pages, null);

  // 5. Failed Prism twice -> deterministic_fallback & prism_approved: false (never labelled approved)
  const fbRes = await callRestartCoach({
    title: "The Lean Startup",
    stoppingSpot: "chapter 2",
    timeToday: 30,
    problem: "busy with work",
    apiKey: "test-key",
    fetchImpl: async () =>
      mockSarvamReply({
        difficulty_category: "lack_of_time",
        problem_line: "Short on time today.",
        do_this: "Spend 30 minutes with The Lean Startup from chapter 2.",
        if_stuck: "Even a short session helps.",
        done_when: "Stop after 30 minutes.",
        target_pages: 10,
        distress: false,
      }),
    prismEvaluator: async () => ({ available: true, pass: false, failedCriteria: ["leisure_appropriate"], scores: { leisure_appropriate: 0.4 }, inputTokens: 250, outputTokens: 0, elapsedMs: 90 }),
  });
  assert.equal(fbRes.source, "deterministic_fallback");
  assert.equal(fbRes.prism_approved, false);
  assert.equal(fbRes.fallback, true);
  assert.equal(fbRes.prismAttempts.length, 2);

  // 6. route.js propagates explicit provenance fields
  const routeSrc = fs.readFileSync(path.resolve("app/api/restart-coach/route.js"), "utf8");
  assert.ok(routeSrc.includes('source: "deterministic_fallback"'));
  assert.ok(routeSrc.includes("prism_approved: false"));
  assert.ok(routeSrc.includes("prismAttempts"));
});

test("overwhelmed regression: length anxiety phrases classify cleanly, stay distinct, reassure reader, and keep pace calibration", () => {
  const overwhelmedPhrasings = [
    "I feel the book is too long to read.",
    "I feel overwhelmed by how many pages there are.",
    "I don't think I'll finish this book.",
    "The length intimidates me.",
    "This thick book feels endless.",
  ];
  for (const text of overwhelmedPhrasings) {
    const profile = classifyReadingProfile(text);
    assert.equal(profile.primary, "overwhelmed", `Misclassified: ${text}`);
    assert.deepEqual(profile.secondary, []);
  }

  // Distinct from lack_of_time, losing_interest, and focus_distraction
  assert.equal(classifyReadingDifficulty("I am busy with work and have no time."), "lack_of_time");
  assert.equal(classifyReadingDifficulty("I lost interest in this slow story."), "losing_interest");
  assert.equal(classifyReadingDifficulty("My phone notifications distract me."), "focus_distraction");

  // Coexistence: overwhelmed + lack_of_time preserves both signals
  const withTime = classifyReadingProfile("The book is too long and I'm busy with work.");
  assert.equal(withTime.primary, "overwhelmed");
  assert.ok(withTime.secondary.includes("lack_of_time"));
  assert.equal(withTime.hasMultiple, true);

  // Coexistence: overwhelmed + losing_interest preserves both signals
  const withInterest = classifyReadingProfile("This book is too long and I'm losing interest.");
  assert.equal(withInterest.hasMultiple, true);
  assert.ok(withInterest.matched.includes("overwhelmed"));
  assert.ok(withInterest.matched.includes("losing_interest"));

  // Pace calibration: measured pace is respected; otherwise conservative comfortable default (not arbitrary 11)
  const measured = computeIndependentGoalTarget({
    timeToday: 15,
    category: "overwhelmed",
    stoppingSpot: "chapter 4",
    readerHistory: { pagesPerMinute: 0.4, currentPage: 60 },
  });
  assert.equal(measured.paceSource, "reader_history");
  assert.equal(measured.targetPages, 6);

  const defaultEst = computeIndependentGoalTarget({
    timeToday: 15,
    category: "overwhelmed",
    stoppingSpot: "chapter 4",
    pacePreference: "comfortable",
  });
  assert.equal(defaultEst.paceSource, "conservative_estimate");
  assert.equal(defaultEst.targetPages, 5);

  // Fallback explicitly reassures reader they don't need to finish today; no mind-wandering or skip advice
  const fb = makeWarmLeisureFallback({
    title: "The Godfather",
    stoppingSpot: "chapter 4",
    timeToday: 15,
    category: "overwhelmed",
    targetPages: defaultEst.targetPages,
  });
  assert.match(`${fb.do_this} ${fb.if_stuck}`, /don'?t need to finish|no need to finish/i);
  assert.equal(/mind wanders|skip paragraph/i.test(`${fb.do_this} ${fb.if_stuck} ${fb.done_when}`), false);
  assert.equal(findDurationMismatch({ timeToday: 15, data: fb }), null);
  assert.equal(findAcademicOrInterruptingInstruction(fb), null);

  // Prompt explicitly requires reassurance & forbids generic focus/mind-wandering advice
  const { system } = buildRestartCoachPrompt({
    title: "The Godfather",
    stoppingSpot: "chapter 4",
    timeToday: 15,
    problem: "I feel the book is too long to read.",
  });
  assert.ok(system.includes("do NOT need to finish the entire book today"));
  assert.ok(system.includes("NEVER give generic mind-wandering/focus advice"));
});

test("Phase 1 regression: useSemantic preserves category guardrails and findBarrierMismatchTip blocks generic focus drift", async () => {
  const scenarios = [
    { problem: "This book is too long. I don't think I'll finish it.", expected: "overwhelmed" },
    { problem: "There are too many pages and it feels overwhelming.", expected: "overwhelmed" },
    { problem: "I struggle with difficult business concepts and lose interest.", expected: "hard_language" },
    { problem: "I start reading, then reach for my phone.", expected: "focus_distraction" },
    { problem: "I don't have enough time to read.", expected: "lack_of_time" },
    { problem: "I'm bored with the story.", expected: "losing_interest" },
  ];

  for (const s of scenarios) {
    assert.equal(classifyReadingProfile(s.problem).primary, s.expected, `Failed for: ${s.problem}`);
  }

  // Multi-barrier causal sequence preserved in semantic prompt
  const semanticMulti = {
    is_semantic: true,
    input_kind: "reading_difficulty",
    primary_barrier: "difficult business concepts",
    underlying_trigger: "unfamiliar terminology",
    secondary_barriers: ["losing interest", "reaching for phone"],
    causal_sequence: ["difficult business concepts", "losing interest", "reaching for phone"],
    emotional_context: null,
    suggested_intervention: "offer optional Ask Saar help and keep phone aside",
  };
  const multiPrompt = buildRestartCoachPrompt({
    title: "The Lean Startup",
    stoppingSpot: "Chapter 2",
    timeToday: 30,
    problem: "I struggle with difficult business concepts, lose interest, and reach for my phone.",
    semanticProfile: semanticMulti,
  });
  assert.ok(multiPrompt.system.includes("difficult business concepts"));
  assert.ok(multiPrompt.system.includes("unfamiliar terminology"));
  assert.ok(multiPrompt.system.includes("causal_sequence"));
  assert.ok(multiPrompt.system.includes("GUARDRAIL (hard_language)"));

  // useSemantic MUST preserve overwhelmed guardrail (previously dropped!)
  const semanticOverwhelmed = {
    is_semantic: true,
    input_kind: "reading_difficulty",
    primary_barrier: "the book feels too long to read",
    underlying_trigger: null,
    secondary_barriers: [],
    causal_sequence: [],
    emotional_context: null,
    suggested_intervention: "reduce pressure of finishing the whole book",
  };
  const ovPrompt = buildRestartCoachPrompt({
    title: "The Lean Startup",
    stoppingSpot: "Chapter 2",
    timeToday: 30,
    problem: "The book is too long to read",
    semanticProfile: semanticOverwhelmed,
  });
  assert.ok(ovPrompt.system.includes("GUARDRAIL (overwhelmed)"));
  assert.ok(ovPrompt.system.includes("NEVER give generic mind-wandering/focus advice"));
  assert.ok(ovPrompt.system.includes("Do NOT treat every reading difficulty as a focus or mind-wandering problem"));

  // findBarrierMismatchTip blocks generic focus/mind-wandering drift on non-focus barriers
  assert.equal(
    findBarrierMismatchTip({
      category: "overwhelmed",
      problem: "The book is too long to read",
      data: { if_stuck: "If your mind wanders, simply rest your eyes for a breath before turning the page again." },
      semanticProfile: semanticOverwhelmed,
    }),
    "barrier_tip_mismatch:overwhelmed"
  );
  assert.equal(
    findBarrierMismatchTip({
      category: "hard_language",
      problem: "I struggle with difficult business concepts and lose interest.",
      data: { if_stuck: "If your mind wanders, gently return to the next sentence." },
    }),
    "barrier_tip_mismatch:hard_language"
  );
  // Valid length-pressure tip passes cleanly
  assert.equal(
    findBarrierMismatchTip({
      category: "overwhelmed",
      problem: "The book is too long to read",
      data: { if_stuck: "You don't need to finish the whole book today — the rest can wait." },
      semanticProfile: semanticOverwhelmed,
    }),
    null
  );
  // Focus tip IS allowed when the reader actually reported phone/distraction in a multi-barrier sequence
  assert.equal(
    findBarrierMismatchTip({
      category: "overwhelmed",
      problem: "The book is too long and I get distracted by my phone.",
      data: { if_stuck: "If your mind wanders, gently return to the next sentence." },
      semanticProfile: { ...semanticOverwhelmed, secondary_barriers: ["phone distraction"] },
    }),
    null
  );

  // End-to-end: callRestartCoach retries when Attempt 1 gives generic mind-wandering tip on overwhelmed
  let calls = 0;
  const mockFetch = async () => {
    calls += 1;
    if (calls === 1) {
      return mockSarvamReply({
        difficulty_category: "overwhelmed",
        problem_line: "The book feels big right now.",
        do_this: "Read Chapter 2 of The Lean Startup for 30 minutes today.",
        if_stuck: "If your mind wanders, simply rest your eyes for a breath.",
        done_when: "Stop after 30 minutes.",
        target_pages: 9,
        hard_language: false,
        distress: false,
      });
    }
    return mockSarvamReply({
      difficulty_category: "overwhelmed",
      problem_line: "The book feels big right now.",
      do_this: "Read Chapter 2 of The Lean Startup for 30 minutes today.",
      if_stuck: "You don't need to finish the whole book today — let the rest wait.",
      done_when: "Stop after 30 minutes.",
      target_pages: 9,
      hard_language: false,
      distress: false,
    });
  };
  const res = await callRestartCoach({
    title: "The Lean Startup",
    stoppingSpot: "Chapter 2",
    timeToday: 30,
    problem: "The book is too long to read",
    semanticProfile: semanticOverwhelmed,
    apiKey: "test-key",
    fetchImpl: mockFetch,
    prismEvaluator: async () => ({ available: true, pass: true, failedCriteria: [], scores: {}, inputTokens: 10, elapsedMs: 5 }),
  });
  assert.equal(calls, 2);
  assert.equal(res.retried, true);
  assert.equal(res.source, "generated_prism_approved");
  assert.match(res.data.if_stuck, /don't need to finish/i);
});

test("The English Patient regression: historical context + difficult vocabulary preserves both barriers separately", async () => {
  const problem =
    "I don't know the historical background or context behind this book. The English is very advanced, and I struggle with difficult vocabulary.";
  const signals = detectContextAndVocabSignals({ problem });
  assert.equal(signals.hasContextGap, true);
  assert.equal(signals.hasVocabGap, true);

  const semantic = {
    is_semantic: true,
    input_kind: "reading_difficulty",
    primary_barrier: "Difficult vocabulary and advanced English",
    underlying_trigger: "Lack of historical background and context",
    secondary_barriers: ["Unfamiliar historical context"],
    causal_sequence: ["Unfamiliar historical context", "Difficult vocabulary", "Hard to follow text"],
    emotional_context: null,
    suggested_intervention: "Offer optional Ask Saar explanations for both context and vocabulary separately",
  };

  // Prompt MUST instruct addressing BOTH barriers separately, offering Ask Saar, without homework
  const { system } = buildRestartCoachPrompt({
    title: "The English Patient",
    stoppingSpot: "Chapter 1",
    timeToday: 15,
    problem,
    semanticProfile: semantic,
  });
  assert.ok(system.includes("MULTI-BARRIER (CONTEXT + VOCABULARY)"));
  assert.ok(system.includes("Keep vocabulary separate from historical-context explanations"));
  assert.ok(system.includes("Do NOT invent historical facts"));
  assert.ok(system.includes("do NOT turn reading into homework"));

  // Rejects generic encouragement filler ("No need to rush. Enjoy the reading at your own pace.")
  assert.equal(
    findBarrierMismatchTip({
      category: "hard_language",
      problem,
      data: { if_stuck: "No need to rush. Enjoy the reading at your own pace." },
      semanticProfile: semantic,
    }),
    "barrier_tip_mismatch:context_and_vocab"
  );

  // Rejects vocab-only tip that ignores historical context gap
  assert.equal(
    findBarrierMismatchTip({
      category: "hard_language",
      problem,
      data: { if_stuck: "Ask Saar anytime a word or line feels unclear." },
      semanticProfile: semantic,
    }),
    "barrier_tip_mismatch:context_and_vocab"
  );

  // Accepts tailored dual-barrier suggestion
  assert.equal(
    findBarrierMismatchTip({
      category: "hard_language",
      problem,
      data: { if_stuck: CONTEXT_AND_VOCAB_TIP },
      semanticProfile: semantic,
    }),
    null
  );

  // Context-only fallback addresses background gap instead of generic encouragement
  const contextOnlyFb = makeWarmLeisureFallback({
    title: "The English Patient",
    stoppingSpot: "Chapter 1",
    timeToday: 15,
    category: "other",
    problem: "I don't know the historical background behind this book.",
  });
  assert.equal(contextOnlyFb.if_stuck, CONTEXT_GAP_TIP);

  // Dual-barrier fallback preserves BOTH barriers distinctly
  const dualFb = makeWarmLeisureFallback({
    title: "The English Patient",
    stoppingSpot: "Chapter 1",
    timeToday: 15,
    category: "hard_language",
    problem,
  });
  assert.equal(dualFb.if_stuck, CONTEXT_AND_VOCAB_TIP);
  assert.match(dualFb.if_stuck, /historical/i);
  assert.match(dualFb.if_stuck, /English words/i);
  assert.match(dualFb.if_stuck, /Ask Saar/i);
  assert.doesNotMatch(dualFb.if_stuck, /\bMBA\b|business/i);
  assert.equal(findAcademicOrInterruptingInstruction(dualFb), null);
});

test("Intervention isolation: business/science concepts and vocab-only never leak historical-context advice", () => {
  // 1. The Lean Startup: business concepts + "do not have an MBA or business background"
  const leanProblem =
    "Business concepts and terminology feel complex because I do not have an MBA or business background.";
  const leanSemantic = {
    is_semantic: true,
    input_kind: "reading_difficulty",
    primary_barrier: "Complex business concepts and terminology in the book",
    underlying_trigger: "Lack of MBA or business background, making the subject matter feel inaccessible",
    secondary_barriers: [],
    causal_sequence: [
      "Reader does not have an MBA or business background",
      "Business concepts and terminology feel complex as a result",
    ],
  };
  const leanSignals = detectContextAndVocabSignals({ problem: leanProblem, semanticProfile: leanSemantic });
  assert.equal(leanSignals.hasContextGap, false, "business background must NOT trigger historical context");
  assert.equal(leanSignals.hasConceptGap, true);
  assert.equal(leanSignals.hasVocabGap, true);
  assert.equal(leanSignals.conceptDomain, "business");

  const leanPrompt = buildRestartCoachPrompt({
    title: "The Lean Startup",
    stoppingSpot: "chapter 2",
    timeToday: 20,
    problem: leanProblem,
    semanticProfile: leanSemantic,
  });
  assert.ok(leanPrompt.system.includes("CONCEPTUAL COMPLEXITY (business)"));
  assert.ok(leanPrompt.system.includes("NOT a historical-context problem"));
  assert.ok(leanPrompt.system.includes("NEVER mention historical references"));
  assert.ok(!leanPrompt.system.includes("MULTI-BARRIER (CONTEXT + VOCABULARY)"));

  // Deterministic guard MUST catch leaked historical-reference advice
  assert.equal(
    findBarrierMismatchTip({
      category: "hard_language",
      problem: leanProblem,
      data: { if_stuck: CONTEXT_AND_VOCAB_TIP },
      semanticProfile: leanSemantic,
    }),
    "barrier_tip_mismatch:leaked_historical_context"
  );

  // Fallback for The Lean Startup addresses business concepts in plain language with zero historical leak
  const leanFb = makeWarmLeisureFallback({
    title: "The Lean Startup",
    stoppingSpot: "chapter 2",
    timeToday: 20,
    category: "hard_language",
    problem: leanProblem,
    semanticProfile: leanSemantic,
  });
  assert.equal(leanFb.if_stuck, BUSINESS_CONCEPT_TIP);
  assert.match(leanFb.if_stuck, /MBA|business/i);
  assert.match(leanFb.if_stuck, /plain-language|everyday|relatable/i);
  assert.doesNotMatch(leanFb.if_stuck, /historical/i);
  assert.equal(findAcademicOrInterruptingInstruction(leanFb), null);

  // 2. Science book: unfamiliar scientific concepts
  const sciProblem = "The scientific concepts feel dense because I do not have a science background.";
  const sciSignals = detectContextAndVocabSignals({ problem: sciProblem });
  assert.equal(sciSignals.hasContextGap, false, "science background must NOT trigger historical context");
  assert.equal(sciSignals.hasConceptGap, true);
  assert.equal(sciSignals.conceptDomain, "science");

  const sciFb = makeWarmLeisureFallback({
    title: "A Brief History of Time",
    stoppingSpot: "chapter 1",
    timeToday: 15,
    category: "hard_language",
    problem: sciProblem,
  });
  // Note: book title is NOT passed into detectContextAndVocabSignals, only problem + semanticProfile
  assert.equal(sciFb.if_stuck, SCIENCE_CONCEPT_TIP);
  assert.doesNotMatch(sciFb.if_stuck, /historical|MBA|business/i);

  // 3. Novel with advanced English vocabulary only (no historical-context problem)
  const novelProblem = "The novel uses very advanced English vocabulary and I struggle with hard words.";
  const novelSignals = detectContextAndVocabSignals({ problem: novelProblem });
  assert.equal(novelSignals.hasContextGap, false);
  assert.equal(novelSignals.hasConceptGap, false);
  assert.equal(novelSignals.hasVocabGap, true);

  const novelFb = makeWarmLeisureFallback({
    title: "The God of Small Things",
    stoppingSpot: "chapter 2",
    timeToday: 15,
    category: "hard_language",
    problem: novelProblem,
  });
  assert.equal(novelFb.if_stuck, SAFE_OPTIONAL_TIPS.hard_language);
  assert.doesNotMatch(novelFb.if_stuck, /historical|MBA|business|science/i);

  // 4. Multiple barriers: business concepts + phone distraction
  const multiProblem = "Complex business concepts confuse me and I reach for my phone.";
  const multiSignals = detectContextAndVocabSignals({ problem: multiProblem });
  assert.equal(multiSignals.hasContextGap, false);
  assert.equal(multiSignals.hasConceptGap, true);
  assert.equal(multiSignals.conceptDomain, "business");

  const multiFb = makeWarmLeisureFallback({
    title: "Zero to One",
    stoppingSpot: "chapter 1",
    timeToday: 20,
    category: "hard_language",
    secondary: ["focus_distraction"],
    pattern: "comprehension_to_distraction",
    problem: multiProblem,
  });
  assert.match(multiFb.if_stuck, /Ask Saar/i);
  assert.match(multiFb.if_stuck, /mobile|phone/i);
  assert.doesNotMatch(multiFb.if_stuck, /historical/i);

  // 5. Generic conceptual tip (non-business/science/tech domain) still stays non-historical
  const genericConceptFb = makeWarmLeisureFallback({
    title: "Thinking, Fast and Slow",
    stoppingSpot: "chapter 1",
    timeToday: 20,
    category: "hard_language",
    problem: "The abstract concepts and theory feel hard to follow.",
  });
  assert.equal(genericConceptFb.if_stuck, CONCEPT_GAP_TIP);
  assert.doesNotMatch(genericConceptFb.if_stuck, /historical/i);
});
