import test from "node:test";
import assert from "node:assert/strict";
import {
  alignDoThisPageCount,
  buildRestartCoachPrompt,
  clampTargetPages,
  classifyReadingDifficulty,
  computeMaxRealisticPages,
  findContradiction,
  parseCoachJson,
} from "../phase-3/restart_coach.mjs";

test("classifyReadingDifficulty separates distinct reader problems", () => {
  assert.equal(classifyReadingDifficulty("I keep switching between books and never finish one"), "book_switching");
  assert.equal(classifyReadingDifficulty("I read once but don't return the next day"), "not_returning");
  assert.equal(classifyReadingDifficulty("This chapter feels boring and I lost interest"), "losing_interest");
  assert.equal(classifyReadingDifficulty("The English words and dialogue are hard to understand"), "hard_language");
  assert.equal(classifyReadingDifficulty("I'm too busy with work and have no time"), "lack_of_time");
  assert.equal(classifyReadingDifficulty("This book is too long and overwhelms me"), "overwhelmed");
  assert.equal(classifyReadingDifficulty("My phone keeps distracting me while reading"), "focus_distraction");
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
  // Allowed if user explicitly asks to reconsider their book
  assert.equal(
    findContradiction({ category: "book_switching", problem: "Should I switch to another book?", data: bad }),
    null
  );
  // Good advice stays allowed
  const good = {
    do_this: "Open THIS book to page 12 and read 1 page.",
    if_stuck: "Mark your stopping line with a sticky note before closing.",
    done_when: "5 minutes pass.",
  };
  assert.equal(
    findContradiction({ category: "book_switching", problem: "I keep switching books", data: good }),
    null
  );
});

test("computeMaxRealisticPages adapts to difficulty and reader history", () => {
  assert.ok(computeMaxRealisticPages({ timeToday: 15, category: "hard_language" }) < computeMaxRealisticPages({ timeToday: 15, category: "lack_of_time" }));
  assert.equal(clampTargetPages(50, 5, { category: "hard_language" }), 2);
  assert.equal(clampTargetPages(50, 15, { category: "lack_of_time" }), 9);
  assert.equal(clampTargetPages(0, 5), null);
});

test("alignDoThisPageCount keeps displayed target_pages and do_this consistent", () => {
  assert.equal(
    alignDoThisPageCount("Read just 4 pages in chapter 2.", 2),
    "Read just 2 pages in chapter 2."
  );
  assert.equal(
    alignDoThisPageCount("Read 3 pages slowly.", 1),
    "Read 1 page slowly."
  );
});

test("parseCoachJson requires all 4 fields and returns category & realistic target_pages", () => {
  const valid = parseCoachJson(JSON.stringify({
    difficulty_category: "hard_language",
    problem_line: "Hard English slows you down.",
    do_this: "Read 3 pages in chapter 3.",
    if_stuck: "Ask Saar about one tricky word.",
    done_when: "5 minutes pass.",
    target_pages: 2,
    hard_language: true,
    distress: false,
  }), { timeToday: 5, category: "hard_language" });
  assert.equal(valid.valid, true);
  assert.equal(valid.data.difficulty_category, "hard_language");
  assert.equal(valid.data.hard_language, true);
  assert.equal(valid.data.target_pages, 2);
  assert.equal(valid.data.do_this, "Read 2 pages in chapter 3.");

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

test("buildRestartCoachPrompt includes category rule, readerHistory, and forbids citations", () => {
  const { system, user, category } = buildRestartCoachPrompt({
    title: "The Lean Startup",
    stoppingSpot: "chapter 4",
    timeToday: 15,
    problem: "I keep switching between books and abandoning them",
    readerHistory: { daysReadThisWeek: 1, abandonedBooks: 2, pausedBooks: 1, usualMinutes: 5 },
    isRetry: true,
    retryReason: "contradiction:advised_switching_books",
  });
  assert.equal(category, "book_switching");
  assert.ok(system.includes("NEVER advise switching"));
  assert.ok(system.includes("NEVER cite studies"));
  assert.ok(system.includes("readerHistory"));
  assert.ok(user.includes("\"abandonedBooks\":2"));
});
