/**
 * Phase 2: Lightweight natural-language intent router for Ask Saar.
 * Uses sarvam-105b-conversations to classify free-text reader messages into:
 *   - explain          (explain a word, sentence, passage, or concept)
 *   - goal_help        (help with a reading difficulty, habit, or daily goal)
 *   - recommend        (find a different book or suggest what to read next)
 *   - general_reading  (answer a general reading-related question)
 *   - clarify          (genuinely ambiguous request that needs one follow-up)
 *
 * Pure routing layer — never invents book facts, never claims web searches,
 * and never exposes internal routing rationale to the reader.
 */

const SARVAM_ENDPOINT = "https://api.sarvam.ai/v1/chat/completions";
export const DEFAULT_ROUTER_MODEL = "sarvam-105b-conversations";

export const VALID_ASK_INTENTS = [
  "explain",
  "goal_help",
  "recommend",
  "general_reading",
  "clarify",
];

const SAFE_CLARIFY_QUESTION =
  "What would you like help with right now — explaining a word or passage, adjusting today's reading goal, or finding a book to read next?";

export function buildAskSaarRouterPrompt({ message, bookContext = null, previousTurn = null }) {
  const system = [
    "You are Saar's intent router. Classify what the reader is asking into EXACTLY one intent:",
    '- "explain": asking to explain a word, sentence, passage, or concept (including "explain with a simple example" or "what does this term mean?"). NEVER route explanation requests to goal_help.',
    '- "goal_help": asking for help sticking with a book, overcoming a reading difficulty (too long, busy, distracted, hard to return), or setting/adjusting a daily reading goal.',
    '- "recommend": asking for a book recommendation, something similar to a film/book they loved, or asking to suggest another book (including when bored with their current book and asking for another).',
    '- "general_reading": asking a general reading-related question (e.g., "why do I keep forgetting what I read?", reading tips, how to enjoy reading) that does not ask to set a restart goal or recommend a specific book.',
    '- "clarify": the message is genuinely ambiguous or empty of intent (e.g., "Can you help me?", "I\'m stuck") so a single short follow-up materially changes the next action.',
    "Rules:",
    "- Use meaning and context, not isolated keywords.",
    "- If `previousTurn` is provided, interpret `message` as a direct reply to `previousTurn.assistantQuestion` regarding `previousTurn.userMessage` (e.g. 'I'm losing interest' after being asked whether to continue or switch -> route clearly to `goal_help` or `recommend`).",
    "- Do NOT ask for clarification when the intent is already clear.",
    "- When the user says they are bored with their current book AND asks you to suggest another, pick \"recommend\".",
    "- When the user asks whether to continue their current book or switch and context does not resolve it, pick \"clarify\" with one short helpful question.",
    "- extracted_target: copy the specific word, concept, or movie/book title mentioned, or null if none.",
    "- clarification_question: provide ONE short warm question ONLY when intent is \"clarify\"; otherwise null.",
    "- reason: short internal routing note (never shown to the reader).",
    'Respond with ONLY valid JSON: {"intent":"explain|goal_help|recommend|general_reading|clarify","confidence":0.9,"needs_clarification":false,"clarification_question":null,"extracted_target":null,"reason":"..."}',
  ].join(" ");

  const safePrev =
    previousTurn && typeof previousTurn === "object" && previousTurn.intent === "clarify" && previousTurn.userMessage
      ? {
          userMessage: String(previousTurn.userMessage).trim().slice(0, 240),
          assistantQuestion: String(previousTurn.assistantQuestion || "").trim().slice(0, 200),
        }
      : null;

  const payload = {
    message: String(message ?? "").trim(),
    ...(safePrev ? { previousTurn: safePrev } : {}),
    ...(bookContext && typeof bookContext === "object"
      ? {
          bookContext: {
            title: bookContext.title || null,
            stoppingSpot: bookContext.stoppingSpot || null,
            timeToday: Number.isFinite(Number(bookContext.timeToday)) ? Number(bookContext.timeToday) : null,
          },
        }
      : {}),
  };

  return { system, user: JSON.stringify(payload) };
}

export function parseAskSaarRouteJson(rawText, originalMessage = "") {
  const cleaned = String(rawText ?? "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return {
      valid: false,
      error: "invalid_json",
      data: {
        intent: "clarify",
        confidence: 0,
        needs_clarification: true,
        clarification_question: SAFE_CLARIFY_QUESTION,
        extracted_target: null,
        reason: "invalid_json_fallback",
      },
      originalMessage: String(originalMessage ?? "").trim(),
    };
  }

  const rawIntent = String(parsed?.intent ?? "").trim().toLowerCase();
  if (!VALID_ASK_INTENTS.includes(rawIntent)) {
    return {
      valid: false,
      error: "invalid_intent",
      data: {
        intent: "clarify",
        confidence: 0,
        needs_clarification: true,
        clarification_question: SAFE_CLARIFY_QUESTION,
        extracted_target: null,
        reason: "invalid_intent_fallback",
      },
      originalMessage: String(originalMessage ?? "").trim(),
    };
  }

  const rawConf = Number(parsed?.confidence);
  const confidence = Number.isFinite(rawConf)
    ? Number(Math.max(0, Math.min(1, rawConf)).toFixed(2))
    : 0.5;

  const needsClarification = rawIntent === "clarify" ? true : Boolean(parsed?.needs_clarification);
  const clarificationQuestion = needsClarification
    ? String(parsed?.clarification_question ?? "").trim().slice(0, 180) || SAFE_CLARIFY_QUESTION
    : null;
  const extractedTarget =
    typeof parsed?.extracted_target === "string" && parsed.extracted_target.trim()
      ? parsed.extracted_target.trim().slice(0, 120)
      : null;
  const reason = String(parsed?.reason ?? "").trim().slice(0, 180) || "classified";

  return {
    valid: true,
    error: null,
    data: {
      intent: rawIntent,
      confidence,
      needs_clarification: needsClarification,
      clarification_question: clarificationQuestion,
      extracted_target: extractedTarget,
      reason,
    },
    originalMessage: String(originalMessage ?? "").trim(),
  };
}

export async function routeAskSaarIntent({
  message,
  bookContext = null,
  previousTurn = null,
  model = DEFAULT_ROUTER_MODEL,
  apiKey = process.env.SARVAM_API_KEY,
  timeoutMs = 5000,
  fetchImpl = fetch,
}) {
  const originalMessage = String(message ?? "").trim();
  if (!originalMessage) {
    return {
      valid: true,
      fallback: false,
      error: null,
      data: {
        intent: "clarify",
        confidence: 1,
        needs_clarification: true,
        clarification_question: SAFE_CLARIFY_QUESTION,
        extracted_target: null,
        reason: "empty_message",
      },
      originalMessage: "",
      promptTokens: 0,
      completionTokens: 0,
      elapsedMs: 0,
    };
  }

  if (!apiKey) {
    return {
      valid: false,
      fallback: true,
      error: "missing_api_key",
      data: {
        intent: "clarify",
        confidence: 0,
        needs_clarification: true,
        clarification_question: SAFE_CLARIFY_QUESTION,
        extracted_target: null,
        reason: "missing_api_key_fallback",
      },
      originalMessage,
      promptTokens: 0,
      completionTokens: 0,
      elapsedMs: 0,
    };
  }

  const { system, user } = buildAskSaarRouterPrompt({ message: originalMessage, bookContext, previousTurn });
  const startMs = Date.now();
  try {
    const res = await fetchImpl(SARVAM_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": apiKey,
      },
      body: JSON.stringify({
        model,
        max_tokens: 180,
        temperature: 0.1,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const elapsedMs = Date.now() - startMs;

    if (!res.ok) {
      return {
        valid: false,
        fallback: true,
        error: `http_${res.status}`,
        data: {
          intent: "clarify",
          confidence: 0,
          needs_clarification: true,
          clarification_question: SAFE_CLARIFY_QUESTION,
          extracted_target: null,
          reason: "http_error_fallback",
        },
        originalMessage,
        promptTokens: 0,
        completionTokens: 0,
        elapsedMs,
      };
    }

    const body = await res.json();
    const rawContent = body?.choices?.[0]?.message?.content ?? "";
    const usage = body?.usage ?? { prompt_tokens: 0, completion_tokens: 0 };
    const parsed = parseAskSaarRouteJson(rawContent, originalMessage);

    return {
      ...parsed,
      fallback: !parsed.valid,
      promptTokens: Number(usage.prompt_tokens ?? 0),
      completionTokens: Number(usage.completion_tokens ?? 0),
      elapsedMs,
    };
  } catch (err) {
    const elapsedMs = Date.now() - startMs;
    const isTimeout = err?.name === "TimeoutError" || err?.name === "AbortError";
    return {
      valid: false,
      fallback: true,
      error: isTimeout ? "timeout" : "network_error",
      data: {
        intent: "clarify",
        confidence: 0,
        needs_clarification: true,
        clarification_question: SAFE_CLARIFY_QUESTION,
        extracted_target: null,
        reason: isTimeout ? "timeout_fallback" : "network_error_fallback",
      },
      originalMessage,
      promptTokens: 0,
      completionTokens: 0,
      elapsedMs,
    };
  }
}
