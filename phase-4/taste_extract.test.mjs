import test from "node:test";
import assert from "node:assert/strict";
import { buildTasteExtractPrompt, parseTasteJson } from "../phase-3/taste_extractor.mjs";
import { buildRerankPrompt } from "../phase-3/rec_reranker.mjs";

test("parseTasteJson accepts valid JSON, preserves setting, and caps qualities at 4", () => {
  const raw = JSON.stringify({
    title: "Panchayat",
    type: "series",
    confidence: "high",
    setting: "rural Indian village",
    qualities: ["warm humor", "small-town life", "gentle pacing", "everyday people", "extra fifth"],
  });
  const res = parseTasteJson(raw, "panchayat");
  assert.equal(res.valid, true);
  assert.equal(res.data.title, "Panchayat");
  assert.equal(res.data.type, "series");
  assert.equal(res.data.confidence, "high");
  assert.equal(res.data.setting, "rural Indian village");
  assert.equal(res.data.qualities.length, 4);
  assert.ok(!res.data.qualities.includes("extra fifth"));
});

test("parseTasteJson strips markdown fences and clears qualities when type is unknown", () => {
  const raw = "```json\n{\"title\":\"Zorblax 99\",\"type\":\"unknown\",\"confidence\":\"low\",\"qualities\":[\"made up\"]}\n```";
  const res = parseTasteJson(raw, "Zorblax 99");
  assert.equal(res.valid, true);
  assert.equal(res.data.type, "unknown");
  assert.equal(res.data.confidence, "low");
  assert.deepEqual(res.data.qualities, []);
});

test("parseTasteJson falls back cleanly on invalid JSON", () => {
  const res = parseTasteJson("not json at all", "Atomic Habits");
  assert.equal(res.valid, false);
  assert.equal(res.error, "invalid_json");
  assert.equal(res.data.title, "Atomic Habits");
  assert.equal(res.data.type, "unknown");
  assert.deepEqual(res.data.qualities, []);
});

test("buildTasteExtractPrompt forbids inventing details for unknown titles", () => {
  const { system, user } = buildTasteExtractPrompt("Panchayat");
  assert.match(system, /NEVER invent/i);
  assert.match(system, /unknown/);
  assert.match(user, /Panchayat/);
});

test("buildRerankPrompt passes enjoyed qualities and asks reason to name what they enjoyed", () => {
  const { system, user } = buildRerankPrompt({
    lang: "en",
    profile: { friction: "halfway", feeling: "relax", dailyMinutes: 15, genres: [] },
    note: "warm humor, small-town life",
    enjoyed: {
      title: "Panchayat",
      type: "series",
      qualities: ["warm humor", "small-town life"],
      whatLiked: "",
    },
    candidates: [
      { id: "1", title: "Malgudi Days", author: "R. K. Narayan", page_count: 256, genres: ["short_stories"], summary: "Short stories of everyday lives in Malgudi." },
    ],
  });
  assert.match(system, /ONLY if the link to the book's supplied summary is real and clear/i);
  assert.match(system, /something_different/);
  const parsed = JSON.parse(user);
  assert.equal(parsed.reader.enjoyed.title, "Panchayat");
  assert.deepEqual(parsed.reader.enjoyed.qualities, ["warm humor", "small-town life"]);
});
