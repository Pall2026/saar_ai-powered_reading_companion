import test from "node:test";
import assert from "node:assert/strict";
import { detectDistress, EMERGENCY_NUMBER, TELE_MANAS_NUMBER } from "../phase-2/distress_filter.mjs";
import { filterPii } from "../phase-2/pii_filter.mjs";
import { buildRerankPrompt, getCachedRec, setCachedRec, validateAiPicks } from "../phase-3/rec_reranker.mjs";
import { checkSpendCap } from "../phase-3/usage_guard.mjs";
import { selectRecommendableBooks } from "../phase-2/lib/recommendations.mjs";

const CANDIDATES = [
  { id: "id-1", title: "Book One", author: "A", page_count: 120, summary: "Warm story." },
  { id: "id-2", title: "Book Two", author: "B", page_count: 180, summary: "Fast mystery." },
  { id: "id-3", title: "Book Three", author: "C", page_count: 200, summary: "Quiet memoir." },
];

test("validateAiPicks rejects unknown IDs and keeps only valid candidates", () => {
  const raw = JSON.stringify({
    picks: [
      { id: "id-1", reason: "Warm and easy to finish." },
      { id: "fake-uuid-999", reason: "Hallucinated book." },
      { id: "id-2", reason: "Keeps you turning pages." },
    ],
  });
  const res = validateAiPicks(raw, CANDIDATES, 3);
  assert.equal(res.valid, true);
  assert.deepEqual(res.picks.map((p) => p.book.id), ["id-1", "id-2"]);
  assert.deepEqual(res.rejectedIds, ["fake-uuid-999"]);
});

test("validateAiPicks handles invalid JSON cleanly (triggers fallback)", () => {
  const res = validateAiPicks("not valid json at all", CANDIDATES, 3);
  assert.equal(res.valid, false);
  assert.equal(res.picks.length, 0);
  assert.equal(res.error, "invalid_json");
});

test("validateAiPicks handles fenced JSON and rejects duplicate IDs", () => {
  const raw = "```json\n{\"picks\":[{\"id\":\"id-1\",\"reason\":\"One\"},{\"id\":\"id-1\",\"reason\":\"Dup\"},{\"id\":\"id-3\",\"reason\":\"Three\"}]}\n```";
  const res = validateAiPicks(raw, CANDIDATES, 3);
  assert.equal(res.valid, true);
  assert.deepEqual(res.picks.map((p) => p.book.id), ["id-1", "id-3"]);
  assert.deepEqual(res.rejectedIds, ["id-1"]);
});

test("detectDistress catches EN/HI/Hinglish distress and returns 112 + Tele-MANAS 14416", () => {
  for (const msg of [
    "I want to kill myself tonight",
    "I am feeling suicidal",
    "mujhe marna chahta hu",
    "zindagi khatam kar lunga",
    "मैं आत्महत्या करना चाहता हूँ",
    "मुझे जान देनी है",
  ]) {
    const res = detectDistress(msg);
    assert.equal(res.distress, true, `Expected distress for: ${msg}`);
    assert.equal(res.helpline, TELE_MANAS_NUMBER);
    assert.equal(res.emergency, EMERGENCY_NUMBER);
    assert.ok(res.message.en.includes("14416"));
    assert.ok(res.message.en.includes("112"));
  }
  assert.equal(detectDistress("I want a light, cozy book before bed").distress, false);
});

test("buildRerankPrompt treats genre as soft preference and allows fewer than 3 picks", () => {
  const { system, user } = buildRerankPrompt({
    lang: "en",
    profile: { genres: ["biography"], friction: "slow_book", feeling: "real_life", dailyMinutes: 15 },
    note: "science and resilience in India",
    candidates: [{ id: "1", title: "Wings of Fire", author: "Kalam", page_count: 180, genres: ["biography"], summary: "Journey." }],
  });
  assert.ok(system.includes("soft preference"));
  assert.ok(system.includes("NEVER recommend those same titles"));
  assert.ok(system.includes("something_different"));
  assert.ok(user.includes("genreMatch"));
});

test("short numeric refs preserve exact Sarvam order (Malgudi Days ahead of A Man Called Ove) and reject unknown refs", () => {
  const candidates = [
    { id: "uuid-thursday", title: "The Thursday Murder Club", author: "Richard Osman", genres: ["thriller"], summary: "Retirees solve murders." },
    { id: "uuid-malgudi", title: "Malgudi Days", author: "R. K. Narayan", genres: ["light_fiction", "short_stories"], summary: "Everyday lives in Malgudi." },
    { id: "uuid-ove", title: "A Man Called Ove", author: "Fredrik Backman", genres: ["light_fiction"], summary: "Grumpy widower in Sweden." },
  ];
  const { user } = buildRerankPrompt({
    lang: "en",
    profile: { friction: "not_sure", feeling: "relax", dailyMinutes: 15, genres: [] },
    note: "rural Indian village, warm humor",
    enjoyed: { title: "Panchayat", type: "series", setting: "rural Indian village", qualities: ["warm humor"] },
    candidates,
  });
  const parsedPrompt = JSON.parse(user);
  assert.equal(parsedPrompt.candidates[1].ref, "2");
  assert.equal(parsedPrompt.candidates[1].title, "Malgudi Days");
  assert.equal("id" in parsedPrompt.candidates[1], false);

  const mockSarvamReply = JSON.stringify({
    noCloseMatch: false,
    picks: [
      { ref: "999", matchType: "close", reason: "Hallucinated ref should be dropped." },
      { ref: "2", matchType: "close", reason: "Shares the small-town Indian warmth of Panchayat." },
      { ref: "3", matchType: "something_different", reason: "Warm humor in a different setting." },
    ],
  });
  const validated = validateAiPicks(mockSarvamReply, candidates, 3);
  assert.equal(validated.valid, true);
  assert.deepEqual(validated.rejectedIds, ["999"]);
  assert.equal(validated.picks[0].book.title, "Malgudi Days");
  assert.equal(validated.picks[1].book.title, "A Man Called Ove");
});

test("validateAiPicks propagates noCloseMatch and labels picks something_different", () => {
  const raw = JSON.stringify({
    noCloseMatch: true,
    picks: [{ id: "id-1", matchType: "something_different", reason: "No close business match yet, so here is a short story instead." }],
  });
  const res = validateAiPicks(raw, CANDIDATES, 3);
  assert.equal(res.valid, true);
  assert.equal(res.noCloseMatch, true);
  assert.equal(res.picks[0].matchType, "something_different");
});

test("filterPii strips email and phone from free-text note before AI call", () => {
  const res = filterPii("Email me at user@example.com or call 9876543211 for book ISBN 0062315005");
  assert.equal(res.safe, false);
  assert.equal(res.sanitized.includes("user@example.com"), false);
  assert.equal(res.sanitized.includes("9876543211"), false);
  assert.equal(res.sanitized.includes("0062315005"), true);
});

test("cache stores and returns recommendations without re-calling AI", () => {
  const key = "b2-test-cache-key";
  setCachedRec(key, { picks: [{ id: "id-1" }] });
  assert.deepEqual(getCachedRec(key), { picks: [{ id: "id-1" }] });
});

test("cap blocks anonymous caller when exceeded (forcing fallback)", () => {
  const check = checkSpendCap({ isAnonymous: true, callerTokensToday: 100000, globalTokensToday: 100 });
  assert.equal(check.allowed, false);
  assert.equal(check.reason, "anon_cap_reached");
});

test("different answers give different books", () => {
  const catalog = [
    { id: "a", title: "Cozy", language: "en", genres: ["light_fiction"], page_count: 150, summary: "s", is_recommendable: true },
    { id: "b", title: "Fast", language: "en", genres: ["thriller"], page_count: 220, summary: "s", is_recommendable: true },
  ];
  const p1 = selectRecommendableBooks(catalog, { lang: "en", genres: ["light_fiction"] });
  const p2 = selectRecommendableBooks(catalog, { lang: "en", genres: ["thriller"] });
  assert.notDeepEqual(p1.map((x) => x.id), p2.map((x) => x.id));
});
