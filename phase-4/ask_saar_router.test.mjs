import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildAskSaarRouterPrompt,
  parseAskSaarRouteJson,
  routeAskSaarIntent,
  VALID_ASK_INTENTS,
} from "../phase-3/ask_saar_router.mjs";

function mockReply(obj, usage = { prompt_tokens: 180, completion_tokens: 45 }) {
  return {
    ok: true,
    status: 200,
    async json() {
      return {
        choices: [{ message: { content: typeof obj === "string" ? obj : JSON.stringify(obj) } }],
        usage,
      };
    },
  };
}

test("parseAskSaarRouteJson validates all 5 intents and preserves originalMessage", () => {
  for (const intent of VALID_ASK_INTENTS) {
    const res = parseAskSaarRouteJson(
      JSON.stringify({
        intent,
        confidence: 0.91,
        needs_clarification: intent === "clarify",
        clarification_question: intent === "clarify" ? "What would you like help with?" : null,
        extracted_target: intent === "recommend" ? "English Vinglish" : null,
        reason: "internal note",
      }),
      "Original user message"
    );
    assert.equal(res.valid, true);
    assert.equal(res.data.intent, intent);
    assert.equal(res.originalMessage, "Original user message");
    assert.equal(res.data.needs_clarification, intent === "clarify");
  }
});

test("parseAskSaarRouteJson strips markdown fences and rejects malformed JSON or unknown intents", () => {
  const fenced = parseAskSaarRouteJson(
    "```json\n{\"intent\":\"explain\",\"confidence\":0.94,\"needs_clarification\":false,\"clarification_question\":null,\"extracted_target\":\"MVP\",\"reason\":\"term explanation\"}\n```",
    "What does MVP mean?"
  );
  assert.equal(fenced.valid, true);
  assert.equal(fenced.data.intent, "explain");
  assert.equal(fenced.data.extracted_target, "MVP");

  const badJson = parseAskSaarRouteJson("not json at all", "hello");
  assert.equal(badJson.valid, false);
  assert.equal(badJson.error, "invalid_json");
  assert.equal(badJson.data.intent, "clarify");
  assert.equal(badJson.data.needs_clarification, true);

  const badIntent = parseAskSaarRouteJson(JSON.stringify({ intent: "browse_web", confidence: 0.9 }), "search google");
  assert.equal(badIntent.valid, false);
  assert.equal(badIntent.error, "invalid_intent");
  assert.equal(badIntent.data.intent, "clarify");
});

test("buildAskSaarRouterPrompt preserves original message, bookContext, and enforces non-keyword routing rules", () => {
  const { system, user } = buildAskSaarRouterPrompt({
    message: "I'm bored with this book. Can you suggest another?",
    bookContext: { title: "The Lean Startup", stoppingSpot: "Chapter 2", timeToday: 15 },
  });
  assert.match(system, /explain/);
  assert.match(system, /goal_help/);
  assert.match(system, /recommend/);
  assert.match(system, /general_reading/);
  assert.match(system, /clarify/);
  assert.match(system, /NEVER route explanation requests to goal_help/);
  const parsedUser = JSON.parse(user);
  assert.equal(parsedUser.message, "I'm bored with this book. Can you suggest another?");
  assert.equal(parsedUser.bookContext.title, "The Lean Startup");
  assert.equal(parsedUser.bookContext.stoppingSpot, "Chapter 2");
  assert.equal(parsedUser.bookContext.timeToday, 15);
});

test("routeAskSaarIntent handles empty message, missing key, HTTP error, and timeout gracefully", async () => {
  const empty = await routeAskSaarIntent({ message: "   ", apiKey: "k" });
  assert.equal(empty.valid, true);
  assert.equal(empty.data.intent, "clarify");

  const noKey = await routeAskSaarIntent({ message: "Explain agile", apiKey: "" });
  assert.equal(noKey.valid, false);
  assert.equal(noKey.fallback, true);
  assert.equal(noKey.error, "missing_api_key");
  assert.equal(noKey.data.intent, "clarify");
  assert.equal(noKey.originalMessage, "Explain agile");

  const httpErr = await routeAskSaarIntent({
    message: "Explain agile",
    apiKey: "k",
    fetchImpl: async () => ({ ok: false, status: 503 }),
  });
  assert.equal(httpErr.valid, false);
  assert.equal(httpErr.fallback, true);
  assert.equal(httpErr.error, "http_503");

  const timeoutErr = await routeAskSaarIntent({
    message: "Explain agile",
    apiKey: "k",
    fetchImpl: async () => {
      const err = new Error("aborted");
      err.name = "TimeoutError";
      throw err;
    },
  });
  assert.equal(timeoutErr.valid, false);
  assert.equal(timeoutErr.fallback, true);
  assert.equal(timeoutErr.error, "timeout");
});

test("routeAskSaarIntent preserves original message and metrics for all 8 conversational cases", async () => {
  const cases = [
    { msg: "What does this business term mean?", intent: "explain", target: "this business term" },
    { msg: "I keep abandoning books because they feel too long.", intent: "goal_help", target: null },
    { msg: "I loved English Vinglish. Suggest something similar.", intent: "recommend", target: "English Vinglish" },
    { msg: "Should I continue this book or pick another one?", intent: "clarify", target: null },
    { msg: "Why do I keep forgetting what I read?", intent: "general_reading", target: null },
    { msg: "Can you help me?", intent: "clarify", target: null },
    { msg: "Explain this concept using a simple example.", intent: "explain", target: "this concept" },
    { msg: "I'm bored with this book. Can you suggest another?", intent: "recommend", target: "The Lean Startup" },
  ];

  for (const c of cases) {
    const out = await routeAskSaarIntent({
      message: c.msg,
      bookContext: { title: "The Lean Startup", stoppingSpot: "Chapter 2", timeToday: 15 },
      apiKey: "test-key",
      fetchImpl: async () =>
        mockReply({
          intent: c.intent,
          confidence: 0.9,
          needs_clarification: c.intent === "clarify",
          clarification_question: c.intent === "clarify" ? "Do you want to adjust this book's goal or explore something new?" : null,
          extracted_target: c.target,
          reason: "internal rationale",
        }),
    });
    assert.equal(out.valid, true);
    assert.equal(out.data.intent, c.intent);
    assert.equal(out.originalMessage, c.msg);
    assert.equal(out.promptTokens, 180);
    assert.equal(out.completionTokens, 45);
    assert.ok(out.elapsedMs >= 0);
  }
});

test("app/api/ask-saar/route.js enforces safety, in-process reuse, usage logging, and hides internal rationale", () => {
  const src = fs.readFileSync(path.resolve("app/api/ask-saar/route.js"), "utf8");
  assert.ok(src.includes("filterPii("));
  assert.ok(src.includes("detectDistress("));
  assert.ok(src.includes('"ask_saar_route"'));
  assert.ok(src.includes("explainSentence("));
  assert.ok(src.includes("interpretReadingDifficulty("));
  assert.ok(src.includes("callRestartCoach("));
  assert.ok(src.includes("recommendationsPost("));
  assert.ok(src.includes('"general_reading"'));
  // Must NOT make HTTP self-calls back to localhost
  assert.equal(/fetch\([^)]*\/api\/(recommendations|restart-coach|explain-sentence)/.test(src), false);
  // Public routingMeta must omit internal `reason` rationale
  assert.equal(/routingMeta\s*=\s*\{[^}]*\breason\b/.test(src), false);
});

test("Phase A & C: route enriches recommend via tasteExtractPost and forwards clarify previousTurn only", () => {
  const src = fs.readFileSync(path.resolve("app/api/ask-saar/route.js"), "utf8");
  assert.ok(src.includes("tasteExtractPost("));
  assert.ok(src.includes("previousTurn"));
  assert.ok(src.includes('body.previousTurn.intent === "clarify"'));

  // previousTurn is included ONLY when intent === "clarify"
  const withClarify = buildAskSaarRouterPrompt({
    message: "I'm losing interest.",
    previousTurn: {
      intent: "clarify",
      userMessage: "Should I continue this book or pick another one?",
      assistantQuestion: "Are you struggling to understand it or losing interest?",
    },
  });
  assert.ok(JSON.parse(withClarify.user).previousTurn);

  const nonClarify = buildAskSaarRouterPrompt({
    message: "What does pivot mean?",
    previousTurn: {
      intent: "explain",
      userMessage: "What does MVP mean?",
      assistantQuestion: "MVP means minimum viable product.",
    },
  });
  assert.equal(JSON.parse(nonClarify.user).previousTurn, undefined);
});
