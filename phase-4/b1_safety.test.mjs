import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { filterEligibleBooks, parseCsv } from "../phase-1/seed_curated_csv.mjs";
import {
  checkSpendCap,
  DEFAULT_DAILY_ANON_TOKEN_CAP,
  DEFAULT_DAILY_GLOBAL_TOKEN_CAP,
  DEFAULT_DAILY_USER_TOKEN_CAP,
  getSpendCaps,
  hashAnonIdentifier,
} from "../phase-3/usage_guard.mjs";
import { selectRecommendableBooks } from "../phase-2/lib/recommendations.mjs";

const SAMPLE_BOOKS = [
  { id: "1", title: "Verified EN 1", language: "en", genres: ["light_fiction"], page_count: 150, summary: "Good book.", is_recommendable: true },
  { id: "2", title: "Unverified EN", language: "en", genres: ["light_fiction"], page_count: 120, summary: "Should never appear.", is_recommendable: false },
  { id: "3", title: "Missing Summary EN", language: "en", genres: ["light_fiction"], page_count: 110, summary: "", is_recommendable: true },
  { id: "4", title: "Missing Pages EN", language: "en", genres: ["light_fiction"], page_count: null, summary: "No pages.", is_recommendable: true },
  { id: "5", title: "Missing Genres EN", language: "en", genres: [], page_count: 130, summary: "No genre.", is_recommendable: true },
  { id: "6", title: "Verified HI 1", language: "hi", genres: ["hindi_classics"], page_count: 180, summary: "अच्छी किताब।", is_recommendable: true },
  { id: "7", title: "Verified EN 2", language: "en", genres: ["thriller"], page_count: 220, summary: "Fast read.", is_recommendable: true },
];

test("never returns unverified or incomplete books", () => {
  const picks = selectRecommendableBooks(SAMPLE_BOOKS, { lang: "en", genres: ["light_fiction"] });
  assert.deepEqual(picks.map((b) => b.id), ["1"]);
});

test("enforces strict language match and returns fewer than 3 without padding", () => {
  const hiPicks = selectRecommendableBooks(SAMPLE_BOOKS, { lang: "hi", genres: ["hindi_classics"] });
  assert.equal(hiPicks.length, 1);
  assert.equal(hiPicks[0].language, "hi");

  const hiThriller = selectRecommendableBooks(SAMPLE_BOOKS, { lang: "hi", genres: ["thriller"] });
  assert.equal(hiThriller.length, 0);
});

test("seed CSV validator rejects incomplete/unverified rows and accepts complete verified ones", () => {
  const { eligible, skipped } = filterEligibleBooks([
    { title: "A", author: "B", language: "en", genres: "light_fiction", page_count: "160", summary: "Real summary.", source: "open_library_single_lookup", verified_by: "owner" },
    { title: "C", author: "D", language: "en", genres: "light_fiction", page_count: "160", summary: "Real summary.", source: "curated_candidate", verified_by: "" },
    { title: "E", author: "F", language: "hi", genres: "hindi_classics", page_count: "", summary: "", source: "curated_candidate", verified_by: "owner" },
  ]);
  assert.equal(eligible.length, 1);
  assert.equal(eligible[0].title, "A");
  assert.equal(skipped.length, 2);
});

test("data/curated_books.csv has 150 candidates and never verifies any row with a missing field", () => {
  const csv = fs.readFileSync(path.resolve("data/curated_books.csv"), "utf8");
  const rows = parseCsv(csv);
  assert.equal(rows.length, 150);
  const enCount = rows.filter((r) => r.language === "en").length;
  const hiCount = rows.filter((r) => r.language === "hi").length;
  assert.equal(enCount, 100);
  assert.equal(hiCount, 50);
  for (const r of rows) {
    if (r.verified_by.trim()) {
      assert.ok(r.title.trim(), `Missing title for verified row`);
      assert.ok(r.author.trim(), `Missing author for ${r.title}`);
      assert.ok(r.genres.trim(), `Missing genres for ${r.title}`);
      assert.ok(Number.isInteger(Number(r.page_count)) && Number(r.page_count) > 0, `Invalid page_count for ${r.title}`);
      assert.ok(r.summary.trim(), `Missing summary for ${r.title}`);
      assert.ok(r.source.trim(), `Missing source for ${r.title}`);
    }
  }
});

test("spend cap uses env defaults (100000/200000/2000000) and supports env overrides", () => {
  assert.deepEqual(getSpendCaps({}), {
    anonCap: 100000,
    userCap: 200000,
    globalCap: 2000000,
  });
  assert.deepEqual(
    getSpendCaps({
      DAILY_ANON_TOKEN_CAP: "4000",
      DAILY_USER_TOKEN_CAP: "9000",
      DAILY_GLOBAL_TOKEN_CAP: "250000",
    }),
    { anonCap: 4000, userCap: 9000, globalCap: 250000 }
  );
  assert.equal(DEFAULT_DAILY_ANON_TOKEN_CAP, 100000);
  assert.equal(DEFAULT_DAILY_USER_TOKEN_CAP, 200000);
  assert.equal(DEFAULT_DAILY_GLOBAL_TOKEN_CAP, 2000000);
});

test("hashAnonIdentifier throws when SESSION_SECRET is missing (no hard-coded fallback)", () => {
  assert.throws(() => hashAnonIdentifier("1.2.3.4::ua", ""), /SESSION_SECRET/);
  assert.throws(() => hashAnonIdentifier("1.2.3.4::ua", undefined), /SESSION_SECRET/);
  const h = hashAnonIdentifier("1.2.3.4::ua", "test-secret-key-32-chars-minimum");
  assert.equal(h.length, 32);
});

test("filterEligibleBooks flags unrecognised genre names", () => {
  const res = filterEligibleBooks([
    {
      title: "X",
      author: "Y",
      language: "en",
      genres: "light_fiction|sci_fi",
      page_count: "180",
      summary: "Real summary.",
      source: "open_library_single_lookup",
      verified_by: "owner",
    },
  ]);
  assert.deepEqual(res.unknownGenres, ["sci_fi"]);
  assert.deepEqual(res.genreCounts, { light_fiction: 1, sci_fi: 1 });
});

test("spend cap blocks anonymous callers when anon cap or global cap is exceeded", () => {
  assert.deepEqual(
    checkSpendCap({ isAnonymous: true, callerTokensToday: DEFAULT_DAILY_ANON_TOKEN_CAP - 1, globalTokensToday: 0 }),
    { allowed: true, reason: null }
  );
  assert.deepEqual(
    checkSpendCap({ isAnonymous: true, callerTokensToday: DEFAULT_DAILY_ANON_TOKEN_CAP, globalTokensToday: 100 }),
    { allowed: false, reason: "anon_cap_reached" }
  );
  assert.deepEqual(
    checkSpendCap({ isAnonymous: true, callerTokensToday: 10, globalTokensToday: DEFAULT_DAILY_GLOBAL_TOKEN_CAP }),
    { allowed: false, reason: "global_cap_reached" }
  );
});
