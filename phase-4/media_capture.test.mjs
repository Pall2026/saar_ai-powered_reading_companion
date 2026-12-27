import test from "node:test";
import assert from "node:assert/strict";
import {
  checkDailyFeatureLimit,
  countWords,
  DAILY_PHOTO_LIMIT,
  DAILY_VOICE_LIMIT,
  enforceMaxWords,
  extractTextFromDocAiResults,
  getMediaLimits,
  MAX_QUOTE_WORDS,
  normalizeAudioMimeType,
  splitExtractedLines,
} from "../phase-3/media_capture.mjs";

test("daily feature limits enforce 5 photos and 10 voice notes per IST day", () => {
  assert.equal(DAILY_PHOTO_LIMIT, 5);
  assert.equal(DAILY_VOICE_LIMIT, 10);

  assert.deepEqual(checkDailyFeatureLimit({ usedToday: 0, limit: DAILY_PHOTO_LIMIT }), {
    allowed: true,
    used: 0,
    limit: 5,
    remaining: 5,
  });
  assert.deepEqual(checkDailyFeatureLimit({ usedToday: 5, limit: DAILY_PHOTO_LIMIT }), {
    allowed: false,
    used: 5,
    limit: 5,
    remaining: 0,
  });
  assert.equal(checkDailyFeatureLimit({ usedToday: 9, limit: DAILY_VOICE_LIMIT }).allowed, true);
  assert.equal(checkDailyFeatureLimit({ usedToday: 10, limit: DAILY_VOICE_LIMIT }).allowed, false);
});

test("splitExtractedLines cleans markdown formatting and returns selectable lines", () => {
  const raw = "# Chapter 1\n\n**It is a truth** universally acknowledged.\n---\nThat a single man must be in want of a wife.\n";
  const lines = splitExtractedLines(raw);
  assert.deepEqual(lines, [
    "Chapter 1",
    "It is a truth universally acknowledged.",
    "That a single man must be in want of a wife.",
  ]);
});

test("enforceMaxWords caps quotes at 100 words", () => {
  assert.equal(MAX_QUOTE_WORDS, 100);
  const short = "Reading is a quiet conversation with another mind.";
  assert.equal(countWords(short), 8);
  assert.equal(enforceMaxWords(short).exceeds, false);

  const long = Array.from({ length: 120 }, (_, i) => `word${i + 1}`).join(" ");
  const res = enforceMaxWords(long, 100);
  assert.equal(res.exceeds, true);
  assert.equal(res.truncated, true);
  assert.equal(countWords(res.text), 100);
});

test("extractTextFromDocAiResults reads markdown/text from nested page blocks and real documents[] shape", () => {
  const sample = {
    pages: [
      { markdown: "Books are a uniquely portable magic." },
      { blocks: [{ text: "किताबें सबसे अच्छी दोस्त होती हैं।" }] },
    ],
  };
  const text = extractTextFromDocAiResults(sample);
  assert.match(text, /portable magic/);
  assert.match(text, /किताबें/);

  const realShape = {
    documents: [
      {
        filename: "english_page.png",
        pages: [
          {
            page_num: 1,
            blocks: [
              { text: "Small steps every day build a lasting reading habit.", reading_order: 2 },
              { text: "Chapter 1", reading_order: 1 },
            ],
          },
        ],
      },
    ],
  };
  const lines = splitExtractedLines(extractTextFromDocAiResults(realShape));
  assert.deepEqual(lines, [
    "Chapter 1",
    "Small steps every day build a lasting reading habit.",
  ]);
});

test("normalizeAudioMimeType strips codec suffixes for browser MediaRecorder blobs", () => {
  assert.deepEqual(normalizeAudioMimeType("audio/webm;codecs=opus", "voice.webm"), {
    mimeType: "audio/webm",
    fileName: "voice.webm",
  });
  assert.deepEqual(normalizeAudioMimeType("audio/ogg; codecs=opus", "clip.ogg"), {
    mimeType: "audio/ogg",
    fileName: "clip.ogg",
  });
  assert.deepEqual(normalizeAudioMimeType("audio/mp4;codecs=mp4a.40.2", "note.webm"), {
    mimeType: "audio/mp4",
    fileName: "note.mp4",
  });
});

test("getMediaLimits provides app-wide daily caps and supports env overrides", () => {
  assert.deepEqual(getMediaLimits({}), {
    photoPerCaller: 5,
    voicePerCaller: 10,
    photoGlobal: 30,
    voiceGlobal: 60,
  });
  assert.deepEqual(
    getMediaLimits({
      DAILY_GLOBAL_PHOTO_LIMIT: "12",
      DAILY_GLOBAL_VOICE_LIMIT: "25",
    }),
    {
      photoPerCaller: 5,
      voicePerCaller: 10,
      photoGlobal: 12,
      voiceGlobal: 25,
    }
  );
});
